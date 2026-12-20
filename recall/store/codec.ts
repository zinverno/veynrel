import { validMemory } from "./memory";
import { createRecallCandidate } from "../domain/identity";
import { hasOnlyKeys, isRecord, isTimestamp } from "../../health/domain/validation";
import { MAX_RECALL_CARDS, type RecallCard } from "../domain/card";
import { isRecallCard, isRecallCardLegacy, isRecallCardV1 } from "../domain/validation";
import { createInitialSchedule } from "../scheduler/fsrs6";
import { VEYNREL_RECALL_SCHEDULER } from "../scheduler/policy";
import { RecallCapacityError, MAX_RECALL_STORAGE_LENGTH, RECALL_SCHEMA_VERSION } from "./types";
import type { RecallCardsSnapshot, RecallLoadStatus } from "./types";

export function isRecallSnapshot(value: unknown): value is RecallCardsSnapshot {
  return validate(value, isRecallCard);
}

function validate(value: unknown, check: typeof isRecallCard): value is RecallCardsSnapshot {
  if (!isRecord(value) || !hasOnlyKeys(value, ["version", "updatedAt", "cards", "inventoryCompletedAt", "memory"]) ||
      !isTimestamp(value.updatedAt) || !isRecord(value.cards)) return false;
  if (value.inventoryCompletedAt !== undefined && (!isTimestamp(value.inventoryCompletedAt) || value.inventoryCompletedAt > value.updatedAt)) return false;
  const updatedAt = value.updatedAt;
  if (value.version === 5 ? !validMemory(value.memory, value.cards, updatedAt) :
    value.version !== RECALL_SCHEMA_VERSION || value.memory !== undefined) return false;
  return Object.keys(value.cards).length <= MAX_RECALL_CARDS && Object.entries(value.cards).every(([id, card]) =>
    check(card) && id === card.id && card.lastSeenAt <= updatedAt &&
    (card.schedule.lastReviewAt === undefined || card.schedule.lastReviewAt <= updatedAt));
}

/** Version dispatch is the migration boundary. Loading/migrating never writes or downgrades. */
export function decodeRecall(raw: string | null): { status: RecallLoadStatus; data?: RecallCardsSnapshot } {
  if (raw === null) return { status: "missing" };
  if (raw.length > MAX_RECALL_STORAGE_LENGTH) return { status: "invalid" };
  let value: unknown;
  try { value = JSON.parse(raw) as unknown; } catch { return { status: "invalid" }; }
  if (isRecord(value) && typeof value.version === "number" && Number.isSafeInteger(value.version) && value.version > RECALL_SCHEMA_VERSION && !(value.version === 5 && value.memory !== undefined)) {
    return { status: "unsupported" };
  }
  if (isRecord(value) && value.version === 1) return migrateV1(value);
  if (isRecord(value) && (value.version === 2 || value.version === 3 || value.version === 5 || value.version === RECALL_SCHEMA_VERSION) && isRecord(value.cards) && Object.keys(value.cards).length <= MAX_RECALL_CARDS &&
      Object.values(value.cards).some((card) => isRecord(card) && isRecord(card.schedule) && unsupportedScheduler(card.schedule))) {
    return { status: "unsupported" };
  }
  // Both canonical v2 and PR #44's transitional v2 use the same strict fields as v3.
  // Change only the version in memory; keep every card, schedule and optional coverage marker.
  if (isRecord(value) && (value.version === 2 || value.version === 3)) {
    if (!isRecord(value.cards) || !Object.values(value.cards).every(isRecallCardLegacy)) return { status: "invalid" };
    value = { ...value, version: RECALL_SCHEMA_VERSION, cards: Object.fromEntries(Object.entries(value.cards).map(([id, card]) =>
      [id, { ...(card as import("../domain/card").RecallCard), ...createRecallCandidate(card as import("../domain/card").RecallCard) }])) };
  }
  return isRecallSnapshot(value) ? { status: "loaded", data: value } : { status: "invalid" };
}

function unsupportedScheduler(schedule: Record<string, unknown>): boolean {
  return (typeof schedule.algorithm === "string" && schedule.algorithm.length > 0 && schedule.algorithm !== VEYNREL_RECALL_SCHEDULER.algorithm) ||
    (typeof schedule.policyVersion === "number" && Number.isSafeInteger(schedule.policyVersion) && schedule.policyVersion > 0 &&
      schedule.policyVersion !== VEYNREL_RECALL_SCHEDULER.policyVersion);
}

function migrateV1(value: Record<string, unknown>): ReturnType<typeof decodeRecall> {
  if (!hasOnlyKeys(value, ["version", "updatedAt", "cards"]) || !isTimestamp(value.updatedAt) || !isRecord(value.cards) ||
      Object.keys(value.cards).length > MAX_RECALL_CARDS) return { status: "invalid" };
  const cards: RecallCardsSnapshot["cards"] = {};
  for (const [id, card] of Object.entries(value.cards)) {
    if (!isRecallCardV1(card) || id !== card.id || card.lastSeenAt > value.updatedAt) return { status: "invalid" };
    cards[id] = { ...card, ...createRecallCandidate(card), schedule: createInitialSchedule(card.firstSeenAt) };
  }
  return { status: "loaded", data: { version: RECALL_SCHEMA_VERSION, updatedAt: value.updatedAt, cards } };
}

// V5 is compact. Sort recursively before stringify so the native encoder can use its fast path.
function canonical(value: unknown, cache?: WeakMap<object, unknown>): unknown {
  if (Array.isArray(value)) return value.map(item => canonical(item,cache));
  if (!isRecord(value)) return value;
  const known = cache?.get(value);
  if (known) return known;
  const result: Record<string,unknown> = {};
  for (const key of Object.keys(value).sort()) result[key] = canonical(value[key],cache);
  return result;
}

export function serializeRecall(snapshot: RecallCardsSnapshot): string {
  if (!isRecallSnapshot(snapshot)) throw new Error("Invalid Recall snapshot.");
  return encode(snapshot);
}

function encode(snapshot: RecallCardsSnapshot, cache?: WeakMap<object, unknown>) {
  const raw = JSON.stringify(canonical(snapshot,cache), null, snapshot.version === 5 ? undefined : 2) + "\n";
  if (raw.length > MAX_RECALL_STORAGE_LENGTH) throw new RecallCapacityError();
  return raw;
}

/** Only immutable, fully checked cards can reuse their canonical representation.
 * Always recheck membership, key, time, journal chain and the complete output bound. */
export class RecallEncoder {
  private readonly known = new WeakMap<object, unknown>();

  private readonly check = (card: unknown): card is RecallCard => {
    if (isRecord(card) && this.known.has(card)) return true;
    if (!isRecallCard(card)) return false;
    Object.freeze(card.studyTags);
    if (card.vocabulary) Object.freeze(card.vocabulary);
    Object.freeze(card.schedule);
    Object.freeze(card);
    this.known.set(card, canonical(card));
    return true;
  };

  serialize(snapshot: RecallCardsSnapshot): string {
    if (!validate(snapshot,this.check)) throw new Error("Invalid Recall snapshot.");
    return encode(snapshot,this.known);
  }
}
