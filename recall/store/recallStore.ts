import { MAX_REVIEW_EVENTS, remaining, emptyMemory, stateHash, type Adjustment, type Memory, type ReviewEvent } from "./memory";
import { RecallJournal, segmented } from "./journal";
import { copyPolicy, type StudyPolicy } from "../scheduler/policy";
import { compareStrings, isTimestamp } from "../../health/domain/validation";
import { stableHash } from "../../utils/stableHash";
import type { RecallCard, RecallCardCandidate } from "../domain/card";
import { copyRecallCard, MAX_RECALL_CARDS } from "../domain/card";
import { createRecallCandidate, isRecallId, isRecallPath } from "../domain/identity";
import { isRecallCandidate } from "../domain/validation";
import { throwIfAborted } from "../cancellation";
import { createInitialSchedule, rateSchedule } from "../scheduler/fsrs6";
import type { RecallRating, RecallRatingOutcome } from "../scheduler/types";
import { decodeRecall, RecallEncoder, serializeRecall } from "./codec";
import { RecallCapacityError, RECALL_SCHEMA_VERSION, RecallStorageBlockedError, RecallStorageWriteError } from "./types";
import type { RecallCardsSnapshot, RecallCardFilter, RecallCommitOptions, RecallLoadResult, RecallReconcileRequest,
  RecallReconcileResult, RecallStoragePort } from "./types";

/** One owner per storage root. Only successfully persisted snapshots become visible. */
export class RecallStore {
  private readonly encoder = new RecallEncoder();
  private revision = 0;
  getRevision(): number { return this.revision; }
  private snapshot: RecallCardsSnapshot = { version: RECALL_SCHEMA_VERSION, updatedAt: 0, cards: {} };
  private journal?: RecallJournal;
  private recoveryBytes?: string;
  private confirmed:string|null=null;
  private previous: string | null = null;
  private migrationOriginal?: string;
  private loaded?: RecallLoadResult;
  private tail: Promise<void> = Promise.resolve();

  constructor(private readonly storage: RecallStoragePort) {}

  load(): Promise<RecallLoadResult> {
    return this.enqueue(async () => {
      if (this.loaded) return { ...this.loaded };
      let result: ReturnType<typeof decodeRecall>;
      try {
        const raw = this.previous = await this.storage.read(), io=this.storage.journal;
        if (io && segmented(raw)) {
          try {
            const loaded=await RecallJournal.open(io,raw!);
            this.journal=loaded.journal;
            result={status:"loaded",data:loaded.snapshot};
          } catch { result={status:"invalid"}; }
        } else {
          result=decodeRecall(raw);
          if (result.data && raw !== null && (JSON.parse(raw) as { version: number }).version < RECALL_SCHEMA_VERSION) this.migrationOriginal = raw;
        }
        if (io) {
          const saved=this.confirmed=await io.block("confirmed");
          // Only a proven direct successor may be ahead of its mirror after an interrupted write.
          if (saved!==raw && (saved!==null || this.journal)) {
            const prior=this.journal ? await io.block("prior") : null;
            if (this.journal && (saved!==null && await this.journal.follows(saved) ||
                prior!==null && await this.journal.follows(prior) && !await verifiedRoot(io,saved))) {
              // Publication reached the primary. The next guarded write also repairs the mirror.
            } else if (saved!==null && segmented(saved)) {
              const current=this.journal;
              this.journal=undefined;
              const invalid=!result.data && result.status!=="unsupported";
              result={status:"unavailable"};
              const restored=await RecallJournal.open(io,saved);
              if (invalid || raw!==null && (await restored.journal.follows(raw) ||
                current && restored.journal.generation>current.generation)) {
                await restored.journal.history(restored.snapshot);
                this.recoveryBytes=saved;
              }
            } else if (this.journal || saved===null || !decodeRecall(saved).data) {
              result={status:"unavailable"};
            } else if (result.status==="invalid" || raw===null) {
              result={status:"unavailable"}; this.recoveryBytes=saved;
            }
          }
        }
      }
      catch { result = { status: "unavailable" }; }
      if (result.data) { this.snapshot = result.data; this.revision++; }
      this.loaded = { status: result.status, writable: result.status === "loaded" || result.status === "missing" };
      return { ...this.loaded };
    });
  }

  getLoadResult(): RecallLoadResult {
    if (!this.loaded) throw new Error("Recall store is not initialized.");
    return { ...this.loaded };
  }

  getUpdatedAt(): number { this.getLoadResult(); return this.snapshot.updatedAt; }
  hasFullInventory(): boolean { this.getLoadResult(); return this.snapshot.inventoryCompletedAt !== undefined; }

  getCard(id: string): RecallCard | undefined {
    this.getLoadResult();
    if (!isRecallId(id)) throw new Error("Invalid Recall ID.");
    const card = this.snapshot.cards[id];
    return card ? copyRecallCard(card) : undefined;
  }

  /** Code-unit ID order, independent of locale or original Markdown line order. */
  listCards(filter: RecallCardFilter = {}): RecallCard[] {
    this.getLoadResult();
    if ((filter.state !== undefined && filter.state !== "active" && filter.state !== "retired") ||
        (filter.path !== undefined && !isRecallPath(filter.path))) throw new Error("Invalid Recall filter.");
    return Object.values(this.snapshot.cards).filter((card) => (filter.state === undefined || card.state === filter.state) &&
      (filter.path === undefined || card.path === filter.path)).sort((a, b) => compareStrings(a.id, b.id)).map(copyRecallCard);
  }

  storageUnits() {return this.journal ? serializeRecall({...this.snapshot,memory:{...this.snapshot.memory!,events:[]}}).length : (this.previous?.length??0);}
  policy() { return copyPolicy((this.snapshot.memory ?? emptyMemory()).policy); }
  journalInfo() {
    return {segmented:!!this.journal, available:!!this.storage.journal && !!this.previous,
      events:this.journal?.size??this.snapshot.memory?.events.length??0, rollback:this.journal?.rollback?.id,
      recoverable:!!this.recoveryBytes, protected:!!this.storage.journal && (this.confirmed!==null || segmented(this.previous))};
  }

  restoreConfirmed() {
    return this.enqueue(async ()=>{
      if (!this.recoveryBytes || !this.storage.journal) throw Error("No verified recovery");
      await this.storage.journal.restore(this.previous,this.recoveryBytes);
      this.recoveryBytes=undefined;
    });
  }

  enableJournal(revision:number) {
    return this.enqueue(async ()=>{
      this.requireWritable();
      const io=this.storage.journal;
      if (!io || this.journal || !this.previous || revision!==this.revision || !this.storage.backupOriginal) throw Error("Cannot migrate");
      const prepared=await RecallJournal.prepare(io,this.snapshot,this.previous);
      const raw=await prepared.journal.bytes();
      await this.storage.backupOriginal(this.previous,5);
      try { await io.publish(this.previous,raw,this.confirmed); }
      catch {this.blockWrite();}
      this.snapshot=prepared.snapshot; this.previous=this.confirmed=raw; this.journal=prepared.journal; this.migrationOriginal=undefined;
      this.revision++;
    });
  }

  async fullHistory() {
    const revision=this.revision, memory=this.memory();
    let log:{events:ReviewEvent[];adjustments:Adjustment[]};
    try {
      log=this.journal ? await this.journal.history(this.snapshot) : {events:memory.events,adjustments:[]};
    } catch (error) {
      this.loaded={status:"unavailable",writable:false};
      throw error;
    }
    if (revision!==this.revision) throw Error("History changed");
    return {memory:{...memory,events:log.events},revision,adjustments:log.adjustments};
  }

  applyAdjustment(change:Adjustment,revision:number,options:RecallCommitOptions) {
    const a=structuredClone(change);
    return this.enqueue(async ()=>{
      this.requireWritable();
      if (!this.journal || revision!==this.revision || a.position!==this.journal.size ||
          (a.reverses && a.reverses!==this.journal.rollback?.id) ||
          JSON.stringify(a.before)!==JSON.stringify(this.policy())) throw Error("Stale schedule plan");
      const memory=this.nextMemory(), cards={...this.snapshot.cards};
      for (const c of a.changes) {
        const card=cards[c.id];
        if (card?.state!=="active" || memory.suspended.includes(c.id) || stateHash(card.schedule)!==stateHash(c.before)) throw Error("Changed schedule");
        cards[c.id]={...card,schedule:{...c.after}};
      }
      memory.policy=copyPolicy(a.after);
      await this.persist({...this.snapshot,cards,memory},options,undefined,a);
    });
  }

  previousAdjustment() {return structuredClone(this.journal?.rollback);}
  lastEvent() {
    const events=this.snapshot.memory?.events;
    return events?.length ? structuredClone(events[events.length-1]) : undefined;
  }
  undoId() {
    const events = this.snapshot.memory?.events;
    const event = events?.[events.length-1];
    return event?.mode === "review" && this.snapshot.cards[event.card]?.state === "active" && stateHash(this.snapshot.cards[event.card].schedule)===event.after ? event.id : undefined;
  }
  availability(at: number) {
    const saved = this.snapshot.memory ?? emptyMemory();
    return { ...remaining(saved,at,this.journal?.usage), suspended:new Set(saved.suspended) };
  }
  memory(): Memory { return structuredClone(this.snapshot.memory ?? emptyMemory()); }

  /** Review events are append-only and private. Public history still returns a deep copy. */
  private nextMemory(): Memory {
    const current = this.snapshot.memory ?? emptyMemory();
    return { ...current, events: current.events.slice() };
  }

  configure(policy: StudyPolicy, suspended: string[], revision: number) {
    return this.enqueue(async () => {
      this.requireWritable();
      if (revision !== this.revision) throw Error("Recall changed");
      const memory = this.nextMemory();
      await this.persist({ ...this.snapshot, version: 5, memory: { ...memory, policy: copyPolicy(policy), suspended: [...suspended] } });
    });
  }

  undo(id: string, at: number, options: RecallCommitOptions = {}) {
    return this.enqueue(async () => {
      this.requireWritable();
      const memory = this.nextMemory(), event = memory.events[memory.events.length-1];
      if (!event || event.mode !== "review" || event.id !== id || !isTimestamp(at) || at < event.at) throw Error("Stale grade");
      const card = this.getCard(event.card);
      if (!card || card.state !== "active" || stateHash(card.schedule) !== event.after) throw Error("Stale card");
      if (!this.journal && memory.events.length >= MAX_REVIEW_EVENTS) throw new RecallCapacityError();
      const inverse: ReviewEvent = { ...event, mode:"undo", reverses:id, id:crypto.randomUUID(), at,
        before:card.schedule, prior:event.after, after:event.prior };
      delete inverse.result;
      if (this.journal) memory.events=[inverse]; else memory.events.push(inverse);
      await this.persist({ ...this.snapshot, version: 5, memory, updatedAt: Math.max(at, this.snapshot.updatedAt),
        cards: { ...this.snapshot.cards, [card.id]: { ...card, schedule:event.before } } }, options,inverse);
    });
  }

  reviewCard(id: string, rating: RecallRating, reviewedAt: number, options: RecallCommitOptions = {}): Promise<RecallRatingOutcome> {
    return this.enqueue(async () => {
      this.requireWritable();
      const card = this.getCard(id);
      if (!card) throw new Error("Recall card does not exist.");
      if (card.state !== "active") throw new Error("Retired Recall cards cannot be reviewed.");
      // Compute inside the shared queue against the latest durable memory state, including double-review validation.
      const memory = this.nextMemory();
      if (memory.suspended.includes(id)) throw Error("Suspended card");
      // Keep one event available for undo. Full legacy logs are always readable and exportable.
      if (!this.journal && memory.events.length >= MAX_REVIEW_EVENTS - 1) throw new RecallCapacityError();
      const outcome = rateSchedule(card.schedule, rating, reviewedAt, memory.policy);
      const event: ReviewEvent={ id:crypto.randomUUID(), card:id, mode:"review", at:reviewedAt, rating, policy:memory.policy,
        before:card.schedule, prior:stateHash(card.schedule), after:stateHash(outcome.schedule),
        result:{stability:outcome.schedule.stability!,difficulty:outcome.schedule.difficulty!},
        ...(options.activeMs!==undefined ? {activeMs:options.activeMs} : {}) };
      if (this.journal) memory.events=[event]; else memory.events.push(event);
      const next: RecallCardsSnapshot = { ...this.snapshot, version:5, memory, updatedAt: Math.max(this.snapshot.updatedAt, reviewedAt),
        cards: { ...this.snapshot.cards, [id]: { ...card, schedule: { ...outcome.schedule } } } };
      await this.persist(next, options,event);
      return outcome;
    });
  }

  async reconcile(request: RecallReconcileRequest, options: RecallCommitOptions = {}): Promise<RecallReconcileResult> {
    return this.reconcileCandidates(request, options, false);
  }

  /** Append-only observation: merge against the latest schedule even when queued behind a review. */
  async admit(candidates: readonly RecallCardCandidate[], observedAt: number, options: RecallCommitOptions = {}): Promise<RecallReconcileResult> {
    return this.reconcileCandidates({ candidates, observedAt, complete: false }, options, true);
  }

  async reconcileNote(path: string, candidates: readonly RecallCardCandidate[], complete: boolean, observedAt: number, options: RecallCommitOptions = {}) {
    if (!isRecallPath(path) || candidates.some(card => card.path !== path)) throw new Error("Invalid Recall note reconciliation.");
    return this.reconcileCandidates({ candidates, complete, observedAt, path }, options, true);
  }

  renameNote(oldPath: string, path: string): Promise<void> {
    if (!isRecallPath(oldPath) || !isRecallPath(path)) return Promise.reject(new Error("Invalid Recall rename."));
    return this.enqueue(async () => {
      this.requireWritable();
      const values = Object.values(this.snapshot.cards);
      if (oldPath === path || !values.some(card => card.path === oldPath)) return;
      if (values.some(card => card.path === path)) throw new Error("Ambiguous Recall rename.");
      const cards = Object.fromEntries(values.map(card => [card.id, card.path === oldPath ? { ...card, path } : card]));
      await this.persist({ ...this.snapshot, cards });
    });
  }

  private async reconcileCandidates(request: RecallReconcileRequest, options: RecallCommitOptions, admission: boolean): Promise<RecallReconcileResult> {
    if (!request || !Array.isArray(request.candidates) || request.candidates.length > MAX_RECALL_CARDS ||
        !Array.from(request.candidates).every(isRecallCandidate) || typeof request.complete !== "boolean" || !isTimestamp(request.observedAt)) {
      throw new Error("Invalid Recall reconciliation.");
    }
    const candidates = request.candidates.map((card: RecallCardCandidate) => createRecallCandidate(card));
    const { complete, observedAt: requestedAt } = request;
    const { beforeCommit, signal } = options;
    return this.enqueue(async () => {
      this.requireWritable();
      throwIfAborted(signal);
      const observedAt = admission ? Math.max(requestedAt, this.snapshot.updatedAt) : requestedAt;
      if (observedAt < this.snapshot.updatedAt) throw new Error("Stale Recall observation.");
      const cards = { ...this.snapshot.cards };
      const seen = new Set<string>();
      const result = { created: 0, updated: 0, retired: 0 };
      for (const candidate of resolveSources(cards, candidates)) {
        const previous = cards[candidate.id];
        if (previous && (previous.fingerprint !== candidate.fingerprint || previous.path !== candidate.path)) throw new Error("Recall identity collision.");
        if (seen.has(candidate.id)) continue;
        seen.add(candidate.id);
        // Saved prose edits do not advance observation timestamps or migrate unchanged metadata.
        if (request.path !== undefined && previous?.state === "active" &&
            JSON.stringify(previous.studyTags) === JSON.stringify(candidate.studyTags) &&
            previous.vocabulary?.language === candidate.vocabulary?.language &&
            previous.vocabulary?.translationLanguage === candidate.vocabulary?.translationLanguage &&
            previous.vocabulary?.direction === candidate.vocabulary?.direction) continue;
        cards[candidate.id] = { ...candidate, state: "active", firstSeenAt: previous?.firstSeenAt ?? observedAt, lastSeenAt: observedAt,
          schedule: previous?.schedule ?? createInitialSchedule(observedAt) };
        if (previous) result.updated++;
        else result.created++;
      }
      if (complete) {
        for (const card of Object.values(cards)) {
          if (card.state === "active" && (request.path === undefined || card.path === request.path) && !seen.has(card.id)) { cards[card.id] = { ...card, state: "retired" }; result.retired++; }
        }
      }
      if (request.path !== undefined && result.created === 0 && result.updated === 0 && result.retired === 0) {
        await beforeCommit?.(); throwIfAborted(signal);
        return result;
      }
      await this.persist({ ...this.snapshot, updatedAt: observedAt, cards,
        ...(complete && request.path === undefined ? { inventoryCompletedAt: observedAt } : {}) }, { beforeCommit, signal });
      return result;
    });
  }

  private requireWritable(): void {
    const load = this.getLoadResult();
    if (!load.writable) throw new RecallStorageBlockedError(load.status);
  }

  private blockWrite():never {
    this.loaded={status:"unavailable",writable:false};
    throw new RecallStorageWriteError();
  }

  private async persist(next: RecallCardsSnapshot, options: RecallCommitOptions = {}, event?:ReviewEvent, adjustment?:Adjustment): Promise<void> {
    if (this.journal) {
      const current=this.journal;
      const guard=async()=>{await options.beforeCommit?.(); throwIfAborted(options.signal);};
      await guard();
      const advanced=await current.advance(this.snapshot,next,this.previous!,event,adjustment);
      const raw=await advanced.bytes();
      await guard();
      try { await this.storage.journal!.publish(this.previous!,raw,this.confirmed,guard); }
      catch {this.blockWrite();}
      this.previous=this.confirmed=raw; this.snapshot=next; this.journal=advanced; this.revision++;
      return;
    }
    const raw = this.encoder.serialize(next);
    await options.beforeCommit?.();
    throwIfAborted(options.signal);
    try {
      if (next.version === 5 && this.snapshot.version === 4 && this.previous !== null) this.migrationOriginal = this.previous;
      if (this.migrationOriginal !== undefined) {
        if (!this.storage.backupOriginal) throw new Error("Migration backup is unavailable.");
        if (next.version === 5) await this.storage.backupOriginal(this.migrationOriginal, 5);
        else await this.storage.backupOriginal(this.migrationOriginal);
        this.migrationOriginal = undefined;
        await options.beforeCommit?.(); throwIfAborted(options.signal);
      }
      await this.storage.write(raw, this.previous, options.beforeCommit, this.snapshot.version === 5);
      this.previous = raw;
    }
    catch {
      // A failed adapter write may have truncated bytes. Block this owner until metadata is reloaded by a new owner.
      this.loaded = { status: "unavailable", writable: false };
      throw new RecallStorageWriteError();
    }
    // The issued write cannot be rolled back by AbortSignal; publish committed truth even after late cancellation.
    this.snapshot = next; this.revision++;
    this.loaded = { status: "loaded", writable: true };
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation);
    this.tail = result.then(() => undefined, () => undefined);
    return result;
  }
}

/** Keep existing card identities; only new entries need an exclusively owned source anchor. */
function resolveSources(cards: Record<string, RecallCard>, candidates: readonly RecallCardCandidate[]): RecallCardCandidate[] {
  const anchors = new Map<string, Set<string>>(), owners = new Map<string, Set<string>>();
  const reserved = new Set(candidates.map(card => card.path));
  for (const card of Object.values(cards)) {
    const keys = anchors.get(card.path) ?? new Set<string>(); keys.add(card.sourceKey); anchors.set(card.path, keys);
    const paths = owners.get(card.sourceKey) ?? new Set<string>(); paths.add(card.path); owners.set(card.sourceKey, paths);
    reserved.add(card.path); reserved.add(card.sourceKey);
  }
  const allocated = new Map<string, string>();
  return candidates.map(input => {
    const keys = [...(anchors.get(input.path) ?? [])];
    const exclusive = keys.filter(key => owners.get(key)!.size === 1);
    // A pre-fix v4 source can share one legacy anchor; do not guess among unrelated histories.
    if (exclusive.length > 1 || keys.length > 2) throw new Error("Ambiguous Recall source.");
    const matches = keys.map(sourceKey => sourceKey === input.sourceKey ? input : createRecallCandidate({ ...input, sourceKey }))
      .filter(card => cards[card.id]?.path === input.path && cards[card.id].fingerprint === card.fingerprint);
    if (matches.length > 1) throw new Error("Ambiguous Recall source.");
    if (matches.length === 1) return matches[0];
    let sourceKey = allocated.get(input.path) ?? exclusive[0];
    if (sourceKey === undefined) {
      if (!owners.has(input.path)) sourceKey = input.path;
      else {
        let suffix = 1;
        do { sourceKey = `.recall-source/${stableHash(input.path)}/${suffix++}.md`; } while (reserved.has(sourceKey));
      }
      allocated.set(input.path, sourceKey); reserved.add(sourceKey);
    }
    return sourceKey === input.sourceKey ? input : createRecallCandidate({ ...input, sourceKey });
  });
}

async function verifiedRoot(port:import("./types").JournalPort,raw:string|null) {
  if (!raw) return false;
  if (!segmented(raw)) return !!decodeRecall(raw).data;
  try {await RecallJournal.open(port,raw);return true;}
  catch {return false;}
}
