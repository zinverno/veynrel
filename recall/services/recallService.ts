import { copyPolicy, type StudyPolicy } from "../scheduler/policy";
import { planReschedule } from "../scheduler/workload";
import { stableHash } from "../../utils/stableHash";
import { type Adjustment, type Memory } from "../store/memory";
import { inspectEvidence } from "../quality";
import { createRecallCandidate } from "../domain/identity";
import { matchesRecallScope } from "../domain/topics";
import type { RecallScope } from "../domain/topics";
import { compareStrings, isTimestamp } from "../../health/domain/validation";
import { throwIfAborted } from "../cancellation";
import { RecallDiagnostics } from "../diagnostics";
import type { RecallCardCandidate, RecallDiagnostic } from "../domain/card";
import { copyRecallCard, MAX_RECALL_CARDS } from "../domain/card";
import { isRecallCandidate } from "../domain/validation";
import { getRetrievability, previewRatings } from "../scheduler/fsrs6";
import type { RecallRating } from "../scheduler/types";
import type { RecallCoverage, RecallSource } from "../source/types";
import { RecallStore } from "../store/recallStore";
import { RecallStorageBlockedError } from "../store/types";
import type { RecallCardFilter, RecallLoadResult, RecallStoragePort } from "../store/types";

export interface RecallInventoryResult {
  observedAt: number;
  cardsSeen: number;
  created: number;
  updated: number;
  retired: number;
  complete: boolean;
  committed: boolean;
  freshness: "verified" | "stale" | "unavailable";
  coverage: RecallCoverage;
  diagnostics: readonly RecallDiagnostic[];
  diagnosticsTruncated: number;
}
export class RecallScanAlreadyRunningError extends Error {
  constructor() { super("A Recall inventory is already running."); }
}
class RecallFreshnessError extends Error {
  constructor(readonly code: "stale-inventory" | "inventory-unavailable") { super(code); }
}

/** Explicit metadata initialization and inventory only. Exactly one private store. */
export class RecallService {
  private readonly store: RecallStore;
  private running = false;
  private cachedRevision = -1;
  private active: ReturnType<RecallStore["listCards"]> = [];
  private facets = { tags: [] as string[], languages: [] as string[], paths: [] as string[] };

  private activeCards() {
    if (this.cachedRevision !== this.store.getRevision()) {
      this.active = this.store.listCards({ state: "active" }); this.cachedRevision = this.store.getRevision();
      const tags = new Map<string, string>();
      for (const card of this.active) for (const tag of card.studyTags) {
        const parts = tag.split("/");
        for (let i = 1; i <= parts.length; i++) { const parent = parts.slice(0, i).join("/"); tags.set(parent.toLowerCase(), parent); }
      }
      this.facets = { tags: [...tags.values()].sort(),
        languages: [...new Set(this.active.flatMap(card => card.vocabulary ? [card.vocabulary.language] : []))].sort(),
        paths: [...new Set(this.active.filter(card => card.kind === "vocabulary").map(card => card.path))].sort() };
    }
    return this.active;
  }
  library(scope: RecallScope) { return this.activeCards().filter(card => matchesRecallScope(card, scope)).map(copyRecallCard); }

  async inspect(path: string, idea: string, scope: RecallScope, signal: AbortSignal) {
    const capture = await this.source.captureNote(path, signal);
    const cards = this.library(scope).filter(card => card.path === path);
    if (!capture.complete || !capture.isCurrent() || capture.content === undefined) throw new RecallFreshnessError("stale-inventory");
    const fresh = new Set(capture.cards.filter(c => matchesRecallScope(c, scope)).map(c => JSON.stringify([c.question, c.answer])));
    if (cards.length !== fresh.size || cards.some(c => !fresh.has(JSON.stringify([c.question, c.answer])))) throw new RecallFreshnessError("stale-inventory");
    return inspectEvidence(capture.content, cards, idea);
  }

  getFacets() { this.activeCards(); return { tags: [...this.facets.tags], languages: [...this.facets.languages], paths: [...this.facets.paths] }; }
  getActiveCount() { return this.activeCards().length; }

  constructor(storage: RecallStoragePort, private readonly source: RecallSource, private readonly clock: () => number = () => Date.now()) {
    this.store = new RecallStore(storage);
  }

  initialize(): Promise<RecallLoadResult> { return this.store.load(); }
  getLoadResult(): RecallLoadResult { return this.store.getLoadResult(); }
  listCards(filter?: RecallCardFilter) { return this.store.listCards(filter); }
  getCard(id: string) { return this.store.getCard(id); }
  importInventory() {return {revision:this.store.getRevision(), cards:this.store.listCards(),units:this.store.storageUnits()};}
  hasFullInventory(): boolean { return this.store.hasFullInventory(); }

  /** Reconcile this note only; retirement requires a complete, fresh snapshot. */
  async refreshNote(path: string, signal: AbortSignal = new AbortController().signal) {
    throwIfAborted(signal);
    const load = this.store.getLoadResult();
    if (!load.writable) throw new RecallStorageBlockedError(load.status);
    const note = await this.source.captureNote(path, signal);
    await this.store.reconcileNote(path, note.cards, note.complete !== false, this.clock(), { signal, beforeCommit: async () => {
      if (!note.isCurrent()) throw new RecallFreshnessError("stale-inventory");
    } });
    return note.diagnostics;
  }

  renameNote(oldPath: string, path: string) { return this.store.renameNote(oldPath, path); }

  /** Capture again before presentation/review; a dirty or divergent editor blocks disk-based grading. */
  async verifyCard(id: string, signal: AbortSignal = new AbortController().signal, scope: RecallScope = {}): Promise<() => Promise<void>> {
    const card = this.requireCard(id);
    const note = await this.source.captureNote(card.path, signal);
    if (card.state !== "active" || !note.isCurrent() || !note.cards.some(candidate =>
      candidate.question === card.question && candidate.answer === card.answer &&
      createRecallCandidate({ ...candidate, sourceKey: card.sourceKey }).fingerprint === card.fingerprint && matchesRecallScope(candidate, scope))) throw new RecallFreshnessError("stale-inventory");
    return async () => { if (!note.isCurrent()) throw new RecallFreshnessError("stale-inventory"); };
  }

  getNextDueAt(scope: RecallScope = {}): number | undefined {
    return this.overview(0,scope).nextDueAt;
  }

  policy() { return this.store.policy(); }
  undoId() { return this.store.undoId(); }
  history() { return { memory: this.store.memory(), revision: this.store.getRevision(),journal:this.store.journalInfo() }; }
  journalInfo(){return this.store.journalInfo();}
  restoreConfirmed(){return this.store.restoreConfirmed();}
  enableJournal(revision:number){return this.store.enableJournal(revision);}
  fullHistory(){return this.store.fullHistory();}

  private pendingPlan?: {id:string; change:Adjustment; revision:number; sources:()=>Promise<void>};
  async previewDates(target:StudyPolicy, revision:number, signal:AbortSignal, rollback=false) {
    this.pendingPlan=undefined;
    if (revision!==this.store.getRevision() || !this.store.journalInfo().segmented) throw Error("History changed");
    const at=this.clock(), policy=copyPolicy(target);
    const previous=this.store.previousAdjustment();
    const before=this.policy();
    const inventory=this.listCards();
    const plan=planReschedule(inventory,this.store.memory().suspended,policy,at);
    if (rollback) {
      if (!previous) throw Error("Missing rollback");
      plan.changes=previous.changes.map(c=>({id:c.id,before:c.after,after:c.before}));
      plan.earlier=plan.changes.filter(c=>c.after.dueAt<c.before.dueAt).length;
      plan.later=plan.changes.length-plan.earlier;
    }
    const change:Adjustment={id:crypto.randomUUID(),before,after:rollback?previous!.before:policy,
      position:this.store.journalInfo().events,changes:plan.changes,...(rollback?{reverses:previous!.id}:{})};
    const byPath=new Map<string,typeof inventory>();
    for (const c of change.changes) {
      const current=this.requireCard(c.id);
      if (current.state!=="active") throw Error("Inactive source");
      const list=byPath.get(current.path)??[]; list.push(current);byPath.set(current.path,list);
    }
    const currentChecks:(()=>boolean)[]=[], hashes:string[]=[];
    for(const [path,cards] of byPath) {
      throwIfAborted(signal);
      const note=await this.source.captureNote(path,signal);
      if (note.complete===false || !note.isCurrent() || note.content===undefined) throw new RecallFreshnessError("stale-inventory");
      const signature=(c:RecallCardCandidate)=>JSON.stringify([c.question,c.answer,c.kind,
        c.vocabulary?.language,c.vocabulary?.translationLanguage,c.vocabulary?.direction,c.studyTags]);
      const matches=new Set(note.cards.map(signature));
      for (const c of cards) if (!matches.has(signature(c))) throw new RecallFreshnessError("stale-inventory");
      currentChecks.push(()=>note.isCurrent()); hashes.push(stableHash(note.content));
    }
    const sources=async()=>{
      throwIfAborted(signal);
      if (revision!==this.store.getRevision() || currentChecks.some(fn=>!fn())) throw new RecallFreshnessError("stale-inventory");
    };
    await sources();
    const id=stableHash(JSON.stringify([at,change,revision,hashes]));
    if (change.changes.length) this.pendingPlan={id,change,revision,sources};
    return {id,...structuredClone(plan),before:copyPolicy(before),after:copyPolicy(change.after)};
  }

  async confirmDates(id:string,signal:AbortSignal) {
    const plan=this.pendingPlan;
    this.pendingPlan=undefined;
    if (!plan || plan.id!==id) throw Error("Invalid preview");
    await plan.sources();
    await this.store.applyAdjustment(plan.change,plan.revision,{signal,beforeCommit:plan.sources});
  }
  configure(memory: Memory, revision: number) { return this.store.configure(memory.policy, memory.suspended, revision); }
  async undo(eventId: string, signal: AbortSignal) {
    const last=this.store.lastEvent();
    if (!last || last.id !== eventId || last.mode !== "review") throw Error("No current grade");
    const beforeCommit = await this.verifyCard(last.card, signal);
    await this.store.undo(last.id, this.clock(), { beforeCommit, signal });
  }

  private plan?: { revision: number; scope: string; at: number; until: number; available: number;
    topics: readonly { tag: string; available: number }[] };

  /** Count independent starts from the active cache. Topics can overlap and never form a second queue. */
  studyPlan(at: number, scope: RecallScope) {
    this.validateQueryTime(at);
    const revision = this.store.getRevision(), key = JSON.stringify(scope), cached = this.plan;
    if (cached && cached.revision === revision && cached.scope === key && at >= cached.at && at < cached.until) return cached;
    const quota = this.store.availability(at);
    const total = { fresh: 0, reviews: 0 };
    const topics = new Map<string, typeof total>();
    let until = (Math.floor(at / 86400000) + 1) * 86400000;
    for (const card of this.activeCards()) {
      if (card.schedule.dueAt > at) { until = Math.min(until, card.schedule.dueAt); continue; }
      if (!matchesRecallScope(card, scope) || quota.suspended.has(card.id)) continue;
      const bucket = card.schedule.reviewCount ? "reviews" : "fresh";
      total[bucket]++;
      if (scope.tag !== undefined) continue;
      const seen = card.studyTags.length > 1 ? new Set<string>() : undefined;
      for (const tag of card.studyTags) {
        const parts = tag.toLowerCase().split("/");
        for (let i = parts.length; i >= 1; i--) {
          const id = parts.slice(0, i).join("/");
          if (seen?.has(id)) continue;
          seen?.add(id);
          const counts = topics.get(id) ?? { fresh: 0, reviews: 0 };
          counts[bucket]++;
          topics.set(id, counts);
        }
      }
    }
    const count = (c: typeof total) => quota.timeMs === 0 ? 0 : Math.min(quota.fresh, c.fresh) + Math.min(quota.reviews, c.reviews);
    const rows = this.facets.tags.flatMap(tag => {
      if (tag.toLowerCase() === "flashcards" && topics.size > 1) return [];
      const counts = topics.get(tag.toLowerCase());
      return counts && count(counts) ? [{ tag, available: count(counts) }] : [];
    });
    this.plan = { revision, scope: key, at, until, available: count(total), topics: rows };
    return this.plan;
  }

  /** Quotas govern presentation only. Summary and Health still count every due date. */
  listDue(at: number, limit = MAX_RECALL_CARDS, scope: RecallScope = {}) {
    this.validateQueryTime(at);
    if (!Number.isSafeInteger(limit) || limit < 0 || limit > MAX_RECALL_CARDS) throw new Error("Invalid Recall queue limit.");
    if (!limit) return [];
    const quota = this.store.availability(at);
    if (quota.timeMs===0) return [];
    const candidates = this.activeCards();
    const eligible = (card: typeof candidates[number]) => card.schedule.dueAt <= at && matchesRecallScope(card,scope) &&
      !quota.suspended.has(card.id) && (card.schedule.reviewCount ? quota.reviews : quota.fresh) > 0;
    // The active cache is already in ID order, the tie-break for identical due dates.
    if (limit === 1) {
      let next: typeof candidates[number] | undefined;
      for (const card of candidates) if ((!next || card.schedule.dueAt < next.schedule.dueAt) && eligible(card)) next = card;
      return next ? [copyRecallCard(next)] : [];
    }
    return candidates.filter(eligible).sort((a,b) => a.schedule.dueAt-b.schedule.dueAt || compareStrings(a.id,b.id))
      .filter(card => (card.schedule.reviewCount ? quota.reviews-- : quota.fresh--) > 0).slice(0,limit).map(copyRecallCard);
  }

  previewCard(id: string, at: number) {
    const card = this.requireCard(id);
    if (card.state !== "active") throw new Error("Retired Recall cards cannot be reviewed.");
    return previewRatings(card.schedule, at, this.store.policy());
  }

  async reviewCard(id: string, rating: RecallRating, reviewedAt: number, beforeCommit?: () => Promise<void>, activeMs?:number) {
    const revision = this.cachedRevision;
    const outcome = await this.store.reviewCard(id, rating, reviewedAt, { beforeCommit, activeMs });
    // Only a sole schedule change can reuse topic facets and cached identity order.
    if (revision === this.cachedRevision && this.store.getRevision() === revision + 1) {
      const index = this.active.findIndex(c=>c.id===id);
      if (index >= 0) {
        this.active[index] = this.store.getCard(id)!;
        this.cachedRevision++;
      }
    }
    return outcome;
  }

  getRetrievability(id: string, at: number) { return getRetrievability(this.requireCard(id).schedule, at, this.store.policy()); }

  /** New is a subset of Learning; phase counts include all active cards in that phase. */
  getSummary(at: number, scope: RecallScope = {}) {
    return this.overview(at,scope).summary;
  }

  private cachedGlobal?: { key?: string; revision: number; at: number; until: number; nextDueAt?: number;
    summary: { active: number; due: number; new: number; learning: number; review: number; relearning: number } };
  // Health, Recall and authoring share one filtered count without evicting the vault total.
  private cachedSelection?: RecallService["cachedGlobal"];

  overview(at: number, scope: RecallScope = {}) {
    this.validateQueryTime(at);
    const summary = { active: 0, due: 0, new: 0, learning: 0, review: 0, relearning: 0 };
    let nextDueAt: number | undefined;
    const scoped = scope.kind !== undefined || scope.tag !== undefined || scope.path !== undefined ||
      scope.language !== undefined || scope.direction !== undefined;
    const key = scoped ? JSON.stringify(scope) : undefined;
    const previous = scoped ? this.cachedSelection : this.cachedGlobal;
    if (previous && previous.key === key && previous.revision === this.store.getRevision() && at >= previous.at && at < previous.until) {
      return { summary: { ...previous.summary }, nextDueAt: previous.nextDueAt };
    }
    let until = Infinity;
    for (const card of this.activeCards()) {
      if (scoped && !matchesRecallScope(card,scope)) continue;
      summary.active++;
      const schedule = card.schedule;
      summary[schedule.phase]++;
      if (schedule.reviewCount === 0) summary.new++;
      if (schedule.dueAt <= at) summary.due++;
      else if (schedule.dueAt < until) until = schedule.dueAt;
      if (nextDueAt === undefined || schedule.dueAt < nextDueAt) nextDueAt = schedule.dueAt;
    }
    const entry = { key, revision: this.cachedRevision, at, until, summary: { ...summary }, nextDueAt };
    if (scoped) this.cachedSelection = entry;
    else this.cachedGlobal = entry;
    return {summary,nextDueAt};
  }

  private requireCard(id: string) {
    const card = this.store.getCard(id);
    if (!card) throw new Error("Recall card does not exist.");
    return card;
  }

  private validateQueryTime(at: number): void {
    if (!isTimestamp(at)) throw new Error("Invalid Recall query time.");
  }

  async scan(signal: AbortSignal): Promise<RecallInventoryResult> {
    if (this.running) throw new RecallScanAlreadyRunningError();
    throwIfAborted(signal);
    const load = this.store.getLoadResult();
    if (!load.writable) throw new RecallStorageBlockedError(load.status);
    const now = this.clock();
    if (!isTimestamp(now)) throw new Error("Invalid Recall observation time.");
    // One observation for the entire run; preserve timestamp ordering across backward clocks/restarts.
    const observedAt = Math.max(now, this.store.getUpdatedAt());
    this.running = true;
    try {
      const inventory = await this.source.capture(signal);
      throwIfAborted(signal);
      const diagnostics = new RecallDiagnostics();
      diagnostics.merge(inventory);
      const candidates = new Map<string, RecallCardCandidate>();
      for (const card of inventory.cards) {
        if (!isRecallCandidate(card)) throw new Error("Invalid Recall inventory candidate.");
        if (candidates.has(card.fingerprint)) diagnostics.add("duplicate-card", card.path);
        else candidates.set(card.fingerprint, card);
      }
      const outcome: RecallInventoryResult = { observedAt, cardsSeen: candidates.size, created: 0, updated: 0, retired: 0,
        complete: inventory.complete, committed: false, freshness: "verified", coverage: { ...inventory.coverage }, ...diagnostics.result() };
      try {
        const counts = await this.store.reconcile({ candidates: [...candidates.values()], complete: inventory.complete, observedAt }, {
          signal, beforeCommit: async () => {
            let revision: string;
            try { revision = await this.source.captureRevision(signal); }
            catch { throwIfAborted(signal); throw new RecallFreshnessError("inventory-unavailable"); }
            throwIfAborted(signal);
            if (revision !== inventory.revision) throw new RecallFreshnessError("stale-inventory");
          },
        });
        return { ...outcome, ...counts, committed: true };
      } catch (error) {
        if (!(error instanceof RecallFreshnessError)) throw error;
        diagnostics.add(error.code);
        return { ...outcome, complete: false, freshness: error.code === "stale-inventory" ? "stale" : "unavailable", ...diagnostics.result() };
      }
    } finally { this.running = false; }
  }
}
