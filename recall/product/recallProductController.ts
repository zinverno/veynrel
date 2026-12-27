import { AnswerTime } from "./answerTime";
import { RecallCapacityError } from "../store/types";
import { matchesAnswer, exerciseOf, orderedChoices } from "../domain/exercise";
import type { RecallScope } from "../domain/topics";
import { isStudyTag } from "../domain/topics";
import { createRecallCandidate, isRecallPath } from "../domain/identity";
import type { RecallCard } from "../domain/card";
import type { RecallService } from "../services/recallService";
import { RECALL_RATINGS } from "../scheduler/types";
import type { RecallRating } from "../scheduler/types";
import type { RecallProductPort, RecallProductSnapshot, RecallRecoveryPort, RecallSessionSnapshot } from "./types";

interface Session {
  seed: string;
  planned?: number;
  previous?: { id: string; card: RecallCard; elapsed: number };
  timer?: AnswerTime;
  elapsed?:number;
  activeMs?: number;
  response?: string;
  reviewed: number;
  card?: RecallCard;
  decisionAt?: number;
  previews?: RecallSessionSnapshot["previews"];
}

/** One plugin-lifetime service owner. View/session state is disposable; issued durable writes are not. */
export class RecallProductController implements RecallProductPort {
  private scope: RecallScope = {};
  private service?: RecallService;
  private initializing?: Promise<void>;
  private loadState: RecallProductSnapshot["loadState"] = "uninitialized";
  private firstRun = false;
  private refreshing = false;
  private ingestions = 0;
  private readonly pendingNotes = new Map<string, {
    abort: AbortController;
    result: Promise<"updated" | "blocked" | "failed">;
  }>();
  private resumeInventory?: () => void;
  private readonly admissionAbort = new AbortController();
  private reviewSaving = false;
  private recovering = false;
  private canRecover = false;
  private confirmingRecovery = false;
  private inventoryResult?: RecallProductSnapshot["inventoryResult"];
  private sourceIssue?: RecallProductSnapshot["sourceIssue"];
  private error?: RecallProductSnapshot["error"];
  private session?: Session;
  private abort?: AbortController;
  private disposed = false;
  private readonly cleanup: (() => void)[] = [];
  addCleanup(cleanup: () => void): void { this.cleanup.push(cleanup); }
  private readonly listeners = new Set<() => void>();

  constructor(private readonly createService: () => RecallService, private readonly recovery: RecallRecoveryPort,
    private readonly openNote: (path: string) => Promise<boolean>, private readonly clock: () => number = Date.now) {}

  initialize(): Promise<void> {
    if (this.disposed || this.loadState !== "uninitialized") return this.initializing ?? Promise.resolve();
    this.loadState = "loading"; this.notify();
    this.initializing = this.loadOwner().finally(() => { this.initializing = undefined; this.notify(); });
    return this.initializing;
  }

  private async loadOwner(): Promise<void> {
    this.error = undefined;
    try {
      this.service = this.createService();
      await this.service.initialize();
      await this.updateLoadState();
    } catch { this.loadState = "unavailable"; this.error = "load"; this.canRecover = await this.recovery.canRecover(); }
  }

  private async updateLoadState(): Promise<void> {
    const load = this.service!.getLoadResult();
    this.loadState = load.writable ? "ready" : load.status as "invalid" | "unsupported" | "unavailable";
    this.firstRun = load.status === "missing";
    const journal=this.service!.journalInfo();
    this.canRecover = !load.writable && (journal.recoverable || !journal.protected && (load.status !== "unavailable" || await this.recovery.canRecover()));
  }

  getSnapshot(): RecallProductSnapshot {
    const session = this.session;
    const item = session?.card && exerciseOf(session.card);
    const ready = this.loadState === "ready" && this.service;
    const at = this.clock();
    const global = ready ? ready.overview(at) : undefined;
    const selected = ready && Object.keys(this.scope).length ? ready.overview(at,this.scope) : global;
    return { confirmedRecovery:this.service?.journalInfo().recoverable, policy: ready ? ready.policy() : undefined, undoId: ready ? ready.undoId() : undefined, scope: { ...this.scope }, totalActive: ready ? ready.getActiveCount() : 0,
      facets: ready ? ready.getFacets() : undefined, loadState: this.loadState, firstRun: this.firstRun, refreshing: this.refreshing, reviewSaving: this.reviewSaving,
      inventoryEstablished: Boolean(ready && ready.hasFullInventory()), ingesting: this.ingestions > 0,
      recovering: this.recovering, canRecover: this.canRecover, confirmingRecovery: this.confirmingRecovery,
      summary: selected ? { ...selected.summary } : undefined, nextDueAt: selected?.nextDueAt,
      globalSummary: global?.summary, globalNextDueAt: global?.nextDueAt,
      sourceIssue: this.sourceIssue ? { ...this.sourceIssue } : undefined,
      inventoryResult: this.inventoryResult ? { ...this.inventoryResult } : undefined, error: this.error,
      session: session ? { reviewed: session.reviewed, planned: session.planned,
        topic: this.scope.tag ?? session.card?.studyTags[0], complete: !session.card && !this.reviewSaving, revealed: session.decisionAt !== undefined,
        card: session.card ? { id: session.card.id, path: session.card.path, question: item?.prompt ?? session.card.question,
          ...(item ? { exercise: { type:item.type, options:item.options && orderedChoices(item.options, session.seed + session.card.id),
            ...(session.decisionAt === undefined ? {} : { response:session.response, example:item.example,
              matched: item.type !== "practice" && session.response ? matchesAnswer(item,session.response) : undefined }) } } : {}),
          vocabulary: session.card.vocabulary ? { ...session.card.vocabulary } : undefined,
          ...(session.decisionAt === undefined ? {} : { answer: item?.answers.join(" · ") ?? session.card.answer }) } : undefined,
        previews: session.previews?.map((preview) => ({ ...preview })) } : undefined };
  }

  private get busy(): boolean { return this.loadState === "loading" || this.refreshing || this.reviewSaving || this.recovering || this.ingestions > 0; }
  private get ready(): boolean { return !this.disposed && this.loadState === "ready" && !this.busy; }

  savedNote(path: string): void {
    if (this.loadState !== "ready" || this.disposed) return;
    this.sourceChanged(path,true);
    void this.refreshNote(path);
  }

  async refreshNote(path: string): Promise<"updated" | "blocked" | "failed"> {
    if (this.loadState !== "ready") await this.initialize();
    if (this.disposed || this.recovering || this.loadState !== "ready") return "blocked";
    const pending = this.pendingNotes.get(path);
    if (pending) return pending.result;
    const abort = new AbortController();
    const result = Promise.resolve().then(() => this.admit(path, abort.signal));
    this.pendingNotes.set(path, { abort, result });
    this.ingestions++; this.notify();
    return result;
  }

  private async admit(path: string, signal: AbortSignal): Promise<"updated" | "blocked" | "failed"> {
    try {
      const diagnostics = await this.service!.refreshNote(path, signal);
      if (signal.aborted) return "blocked";
      const issue = diagnostics?.find(item => ["invalid-vocabulary", "malformed-card", "oversized-card"].includes(item.code));
      this.sourceIssue = issue ? { path, line: issue.line } : undefined;
      if (this.session?.card?.path === path) { this.session = undefined; this.error = "source"; }
      await this.updateLoadState();
      return signal.aborted ? "blocked" : "updated";
    } catch {
      await this.updateLoadState();
      if (signal.aborted) return "blocked";
      this.error = "source";
      return "failed";
    } finally {
      if (this.pendingNotes.get(path)?.abort.signal === signal) this.pendingNotes.delete(path);
      this.finishIngestion();
    }
  }

  async containsCards(path: string, ids: readonly string[]): Promise<boolean> {
    await this.initialize();
    if (this.disposed || this.loadState !== "ready" || !ids.length) return false;
    if(ids.every(id=>{
      const card=this.service?.getCard(id);return card?.state==="active" && card.path===path;
    }))return true;
    // A rename keeps the scheduler's original identity anchor.
    const current=new Set(this.service?.listCards({path,state:"active"}).map(card=>
      createRecallCandidate({...card,sourceKey:path}).id));
    return ids.every(id=>current.has(id));
  }

  private finishIngestion(): void {
    if (--this.ingestions === 0) this.resumeInventory?.();
    this.notify();
  }

  async refreshCards(): Promise<void> {
    // A delayed vault event can still be reconciling one note when Retry finishes.
    if (this.initializing) await this.initializing;
    if (this.disposed || this.loadState !== "ready" || this.refreshing || this.recovering || this.reviewSaving || this.session) return;
    this.refreshing = true; this.error = undefined; this.abort = new AbortController(); this.notify();
    try {
      while (this.ingestions && !this.disposed) {
        await new Promise<void>(resolve => { this.resumeInventory = resolve; });
        this.resumeInventory = undefined;
      }
      if (this.disposed || this.loadState !== "ready") return;
      const result = await this.service!.scan(this.abort.signal);
      const issue = result.diagnostics.find(item => item.path && ["invalid-vocabulary", "malformed-card", "oversized-card"].includes(item.code));
      this.sourceIssue = issue?.path ? { path: issue.path, line: issue.line } : undefined;
      this.inventoryResult = { complete: result.complete, committed: result.committed, active: this.service!.getSummary(this.clock()).active };
      await this.updateLoadState();
    } catch {
      if (!this.disposed) { this.error = "inventory"; await this.updateLoadState(); }
    } finally { this.refreshing = false; this.abort = undefined; this.notify(); }
  }

  setScope(scope: RecallScope): void {
    if (this.busy || this.disposed) return;
    if ((scope.kind !== undefined && !["study", "vocabulary"].includes(scope.kind)) ||
        (scope.direction !== undefined && (scope.kind !== "vocabulary" || !["forward", "reverse"].includes(scope.direction))) ||
        (scope.tag !== undefined && scope.tag !== "" && !isStudyTag(scope.tag)) || (scope.path !== undefined && !isRecallPath(scope.path))) return;
    this.session = undefined; this.scope = { ...scope }; this.error = undefined; this.notify();
  }

  async renameNote(oldPath: string, path: string): Promise<void> {
    if (!this.service || this.loadState !== "ready" || this.disposed) return;
    this.session = undefined; this.ingestions++; this.notify();
    try { await this.service.renameNote(oldPath, path); if (this.scope.path === oldPath) this.scope = { ...this.scope, path }; }
    catch { this.error = "source"; }
    finally { this.finishIngestion(); }
  }

  sourceChanged(path: string, diskChanged = false): void {
    // A replacement may have the same timestamp and length. Invalidate
    // pending reads even when metadata equality would conceal the edit.
    // A second editor can echo the saved contents after the vault event.
    // The source verifies every open buffer at capture and again before commit.
    if (diskChanged) {
      this.pendingNotes.get(path)?.abort.abort();
      this.pendingNotes.delete(path);
    }
    this.abort?.abort();
    if (this.session?.card?.path === path) { this.session = undefined; this.error = "source"; this.notify(); }
  }

  importInventory() {return this.ready && !this.session ? this.service!.importInventory() : undefined;}
  history() { return this.service!.history(); }
  async fullHistory() {
    try {return await this.service!.fullHistory();}
    catch(error) {await this.updateLoadState();this.notify();throw error;}
  }
  async enableJournal(revision:number) {
    if (this.ready && !this.session) await this.updateStudy(()=>this.service!.enableJournal(revision));
  }
  async previewDates(policy:import("../scheduler/policy").StudyPolicy,revision:number,rollback:boolean) {
    if (!this.ready || this.session) throw Error("Busy");
    return this.service!.previewDates(policy,revision,this.admissionAbort.signal,rollback);
  }
  async confirmDates(id:string) {
    if (this.ready && !this.session) await this.updateStudy(()=>this.service!.confirmDates(id,this.admissionAbort.signal));
  }
  answerActivity(id:string,active:boolean) {
    const s=this.session;
    if (s?.card?.id===id && s.decisionAt===undefined && !this.disposed) s.timer?.pulse(active);
  }

  async configureStudy(memory: import("../store/memory").Memory, revision: number) {
    if (!this.ready || this.session) return;
    await this.updateStudy(() => this.service!.configure(memory, revision));
  }

  async undoRating(eventId: string) {
    if (!this.ready || this.service!.undoId() !== eventId) return;
    const session = this.session;
    const previous = session?.previous;
    await this.updateStudy(async () => {
      await this.service!.undo(eventId, this.admissionAbort.signal);
      if (session && this.session === session && previous?.id === eventId) {
        // Only a confirmed inverse can put the just-graded question back on screen.
        this.session = { seed: session.seed, planned: session.planned, reviewed: session.reviewed - 1,
          elapsed: previous.elapsed, card: previous.card, timer: new AnswerTime(() => performance.now()) };
      }
    });
  }

  private async updateStudy(commit: () => Promise<void>) {
    this.reviewSaving = true; this.error = undefined; this.notify();
    const before = this.session;
    try { await commit(); if (this.session === before) this.session = undefined; }
    catch (error) { this.error = error instanceof RecallCapacityError ? "capacity" : "review"; await this.updateLoadState(); }
    finally { this.reviewSaving = false; this.notify(); }
  }

  library() { return this.ready && !this.session ? this.service!.library(this.scope) : []; }

  async inspect(path: string, idea: string, signal: AbortSignal) {
    if (!this.ready || this.session) throw Error();
    return this.service!.inspect(path, idea, this.scope, signal);
  }

  async verifyStudy(id: string, signal: AbortSignal) {
    if (!this.ready || this.session) throw Error();
    await this.service!.verifyCard(id, signal, this.scope);
  }

  studyPlan() {
    if (!this.ready || this.session || this.confirmingRecovery || this.service!.journalInfo().recoverable) return;
    return this.service!.studyPlan(this.clock(), this.scope);
  }

  async startSession(limit?: number): Promise<void> {
    if (!this.ready || this.session) return;
    const planned = limit === undefined ? undefined : Math.min(limit, this.service!.policy().sessionLimit, this.studyPlan()?.available ?? 0);
    if (planned !== undefined && (!Number.isSafeInteger(planned) || planned < 1)) return;
    this.error = undefined; const session: Session = { reviewed: 0, seed: crypto.randomUUID(), planned }; this.session = session;
    this.reviewSaving = true; this.notify();
    try { await this.selectNext(session); }
    catch { if (this.session === session) { this.session = undefined; this.error = "source"; } }
    finally { this.reviewSaving = false; this.notify(); }
  }

  private async selectNext(session: Session): Promise<void> {
    const policy=this.service!.policy();
    const card = session.reviewed >= (session.planned ?? policy.sessionLimit) || (policy.sessionMinutes && (session.elapsed??0)>=policy.sessionMinutes*60000) ? undefined :
      this.service!.listDue(this.clock(), 1, this.scope)[0];
    if (card) await this.service!.verifyCard(card.id, this.admissionAbort.signal, this.scope);
    if (this.disposed || this.session !== session) return;
    session.timer=card ? new AnswerTime(()=>performance.now()) : undefined; session.activeMs=undefined;
    session.card = card; session.response = undefined; session.decisionAt = undefined; session.previews = undefined;
  }

  revealAnswer(response?: string): void {
    const session = this.session;
    if (!this.ready || !session?.card || session.decisionAt !== undefined) return;
    try {
      const decisionAt = this.clock();
      const previews = this.service!.previewCard(session.card.id, decisionAt);
      session.previews = RECALL_RATINGS.map((rating) => ({ rating, intervalMs: previews[rating].intervalMs }));
      session.activeMs=session.timer?.finish();
      session.response = response?.slice(0,2000); session.decisionAt = decisionAt; this.error = undefined;
    } catch { this.error = "session"; }
    this.notify();
  }

  async rate(rating: RecallRating): Promise<void> {
    const session = this.session;
    if (!this.ready || !session?.card || session.decisionAt === undefined || !RECALL_RATINGS.includes(rating)) return;
    this.reviewSaving = true; this.error = undefined; this.notify();
    let committed = false;
    try {
      const current = await this.service!.verifyCard(session.card.id, this.admissionAbort.signal, this.scope);
      if (this.disposed || this.session !== session) return;
      await this.service!.reviewCard(session.card.id, rating, session.decisionAt, current, ...(session.activeMs===undefined ? [] : [session.activeMs])); committed = true;
    }
    catch (error) { if (this.session === session) this.error = error instanceof RecallCapacityError ? "capacity" : "review"; await this.updateLoadState(); }
    finally {
      // Navigation/close invalidates the object identity, but never cancels an issued write or resurrects its UI.
      if (committed && this.session === session && !this.disposed) {
        const id = this.service!.undoId();
        session.previous = id ? { id, card: session.card, elapsed: session.elapsed ?? 0 } : undefined;
        session.reviewed++; session.elapsed=(session.elapsed??0)+(session.activeMs??0);
        try { await this.selectNext(session); } catch { this.session = undefined; this.error = "session"; }
      }
      this.reviewSaving = false; this.notify();
    }
  }

  endSession(): void {
    this.session = undefined; this.confirmingRecovery = false; this.error = undefined; this.notify();
  }

  async openSourceNote(): Promise<void> {
    const session = this.session;
    if (this.disposed || !session?.card) return;
    let opened = false;
    try { opened = await this.openNote(session.card.path); } catch { /* Safe category only. */ }
    if (this.session === session && !opened) { this.error = "source"; this.notify(); }
  }

  async retryLoad(): Promise<void> {
    if (this.disposed || this.busy || this.loadState !== "unavailable") return;
    this.endSession(); this.inventoryResult = undefined; this.loadState = "uninitialized";
    await this.initialize();
  }

  requestRecovery(): void {
    if (!this.disposed && !this.busy && this.canRecover && this.loadState !== "ready") {
      this.confirmingRecovery = true; this.notify();
    }
  }
  cancelRecovery(): void { if (!this.recovering) { this.confirmingRecovery = false; this.notify(); } }

  async recoverStorage(): Promise<void> {
    if (this.disposed || this.busy || !this.canRecover || !this.confirmingRecovery) return;
    this.recovering = true; this.error = undefined; this.notify();
    try {
      if (this.service?.journalInfo().recoverable) await this.service.restoreConfirmed();
      else await this.recovery.recover();
      this.session = undefined; this.inventoryResult = undefined; this.confirmingRecovery = false;
      await this.loadOwner();
    } catch { this.error = "recovery"; }
    finally { this.recovering = false; this.notify(); }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener); return () => { this.listeners.delete(listener); };
  }
  dispose(): void { this.disposed = true; this.pendingNotes.forEach(entry => entry.abort.abort()); this.cleanup.forEach(cleanup => cleanup()); this.session = undefined; this.abort?.abort(); this.resumeInventory?.(); this.admissionAbort.abort(); this.listeners.clear(); }
  private notify(): void {
    if (!this.disposed) for (const listener of [...this.listeners]) { try { listener(); } catch { /* Subscribers cannot fail durable operations. */ } }
  }
}
