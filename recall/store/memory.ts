import { hasOnlyKeys, isRecord, isTimestamp } from "../../health/domain/validation";
import { stableHash } from "../../utils/stableHash";
import { isRecallId } from "../domain/identity";
import { rateSchedule } from "../scheduler/fsrs6";
import { DAY_MS, DEFAULT_STUDY, validPolicy, type StudyPolicy } from "../scheduler/policy";
import type { RecallRating, RecallSchedule } from "../scheduler/types";
import { isRecallRating, isRecallSchedule } from "../scheduler/validation";

export const MAX_REVIEW_EVENTS = 10000;

export interface ReviewEvent {
  id: string;
  card: string;
  at: number;
  rating: RecallRating;
  mode: "review" | "undo";
  policy: StudyPolicy;
  before: RecallSchedule;
  prior: string;
  after: string;
  reverses?: string;
}
export interface Memory {
  version: 1;
  events: ReviewEvent[];
  suspended: string[];
  policy: StudyPolicy;
}

export const emptyMemory = (): Memory => ({ version: 1, events: [], suspended: [], policy: { ...DEFAULT_STUDY } });
export const stateHash = (s: RecallSchedule) => stableHash(JSON.stringify(s, Object.keys(s).sort()));
export const day = (ms: number) => Math.floor(ms / DAY_MS);

export function validEvents(value: unknown): value is ReviewEvent[] {
  if (!Array.isArray(value) || value.length > MAX_REVIEW_EVENTS) return false;
  const ids = new Set<string>(), last = new Map<string,string>();
  let prev: ReviewEvent | undefined;
  for (const e of value) {
    if (!isRecord(e) || !hasOnlyKeys(e, ["id","card","at","rating","mode","policy","before","prior","after","reverses"]) ||
        typeof e.id !== "string" || !/^[0-9a-f-]{36}$/u.test(e.id) || ids.has(e.id) || !isRecallId(e.card) ||
        !isTimestamp(e.at) || (prev && e.at < prev.at) || !isRecallRating(e.rating) ||
        !validPolicy(e.policy) || !isRecallSchedule(e.before) || e.prior !== stateHash(e.before) ||
        (last.has(e.card) && last.get(e.card) !== e.prior) || typeof e.after !== "string") return false;
    if (e.mode === "review" && e.reverses === undefined) {
      try {
        if (stateHash(rateSchedule(e.before,e.rating,e.at,e.policy).schedule) !== e.after) return false;
      } catch { return false; }
    } else if (e.mode !== "undo" || prev?.mode !== "review" || e.card !== prev.card || e.reverses !== prev.id ||
        e.rating !== prev.rating || e.after !== prev.prior) return false;
    ids.add(e.id);
    last.set(e.card,e.after);
    prev = e as unknown as ReviewEvent;
  }
  return true;
}

export function validMemory(m: unknown, cards: Record<string,unknown>, updated: number) {
  if (!isRecord(m) || !hasOnlyKeys(m,["version","events","suspended","policy"]) || m.version !== 1 ||
      !validPolicy(m.policy) || !Array.isArray(m.suspended) || m.suspended.length > 10000 ||
      !m.suspended.every(id => isRecallId(id) && Object.prototype.hasOwnProperty.call(cards,id)) || new Set(m.suspended).size !== m.suspended.length ||
      !validEvents(m.events)) return false;
  const seen = new Set<string>();
  for (let i=m.events.length-1;i>=0;i--) {
    const event = m.events[i], card = cards[event.card];
    if (event.at > updated || !isRecord(card) || !isRecallSchedule(card.schedule)) return false;
    if (!seen.has(event.card) && event.after !== stateHash(card.schedule)) return false;
    seen.add(event.card);
  }
  return true;
}

export function completed(events: readonly ReviewEvent[]) {
  return events.filter((e,i) => e.mode === "review" && events[i+1]?.reverses !== e.id);
}

export function remaining(memory: Memory, at: number) {
  let fresh = memory.policy.newLimit, reviews = memory.policy.reviewLimit;
  for (const e of completed(memory.events)) {
    if (day(e.at) !== day(at)) continue;
    if (e.before.reviewCount === 0) fresh--;
    else reviews--;
  }
  return { fresh: Math.max(0,fresh), reviews: Math.max(0,reviews) };
}

export function previewHistory(raw: string, local: readonly ReviewEvent[]) {
  if (raw.length > 32*1024*1024) throw Error("History too large");
  const data: unknown = JSON.parse(raw);
  if (!isRecord(data) || !hasOnlyKeys(data,["version","events"]) || data.version !== 1 || !validEvents(data.events)) throw Error("Invalid history");
  const ids = new Map(local.map(e => [e.id,e]));
  // Compare validated flat records including nested policy/schedule keys independent of disk key order.
  const signature = (e: ReviewEvent) => JSON.stringify(e,[...new Set([...Object.keys(e),...Object.keys(e.before),...Object.keys(e.policy)])].sort());
  for (const e of data.events) {
    const existing = ids.get(e.id);
    if (existing && signature(existing) !== signature(e)) throw Error("Event collision");
  }
  return { events: data.events, additions: data.events.filter(e => !ids.has(e.id)).length };
}
