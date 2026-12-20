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
  /** Original binary64 outputs of runtime-specific exp/pow. Never round a saved rating. */
  result?: { stability:number; difficulty:number };
  reverses?: string;
  /** Present only when measured in the active study view. */
  activeMs?: number;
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

export interface Adjustment {
  id: string;
  position: number;
  before: StudyPolicy;
  after: StudyPolicy;
  changes: {id:string; before:RecallSchedule; after:RecallSchedule}[];
  reverses?: string;
}

export function validAdjustment(a: Adjustment) {
  return isRecord(a) && hasOnlyKeys(a,["id","position","before","after","changes","reverses"]) &&
    typeof a.id==="string" && /^[0-9a-f-]{36}$/u.test(a.id) && Number.isSafeInteger(a.position) && a.position>=0 &&
    (a.reverses===undefined || typeof a.reverses==="string" && /^[0-9a-f-]{36}$/u.test(a.reverses)) &&
    validPolicy(a.before) && validPolicy(a.after) && Array.isArray(a.changes) && a.changes.length>0 && a.changes.length<=10000 &&
    a.changes.every(c=>isRecord(c) && hasOnlyKeys(c,["id","before","after"]) && isRecallId(c.id) && isRecallSchedule(c.before) &&
      isRecallSchedule(c.after) && c.before.phase==="review" && c.before.dueAt!==c.after.dueAt &&
      stateHash({...c.before,dueAt:c.after.dueAt})===stateHash(c.after)) &&
    new Set(a.changes.map(c=>c.id)).size===a.changes.length;
}

// Different versions of V8 can disagree in the last bits of exp/pow. Recover only the
// exact saved hash, never adjust due dates, policy, counters or any other schedule field.
export function replayReview(before:RecallSchedule,rating:RecallRating,at:number,policy:StudyPolicy,after:string,result:unknown) {
  const local=rateSchedule(before,rating,at,policy).schedule;
  if (result!==undefined) {
    if (!isRecord(result) || !hasOnlyKeys(result,["stability","difficulty"])) return;
    const {stability,difficulty}=result;
    if (typeof stability!=="number" || typeof difficulty!=="number" ||
        Math.abs(stability-local.stability!)>32*Number.EPSILON*local.stability! ||
        Math.abs(difficulty-local.difficulty!)>32*Number.EPSILON*local.difficulty!) return;
    const exact={...local,stability,difficulty};
    if (isRecallSchedule(exact) && stateHash(exact)===after) return exact;
    return;
  }
  if (stateHash(local)===after) return local;
  // Legacy v5 stored only the digest. Test a bounded neighborhood of positive doubles.
  const neighbors=(n:number)=>{
    const values=new Float64Array([n]),bits=new BigUint64Array(values.buffer),base=bits[0];
    return [0n,1n,-1n,2n,-2n,3n,-3n,4n,-4n].map(delta=>{bits[0]=base+delta;return values[0];});
  };
  const difficulties=neighbors(local.difficulty!);
  for(const stability of neighbors(local.stability!)) for(const difficulty of difficulties) {
    const exact={...local,stability,difficulty};
    if (stateHash(exact)===after && isRecallSchedule(exact)) return exact;
  }
}

export function validEvent(e: unknown, prev?: ReviewEvent): e is ReviewEvent {
  if (!isRecord(e) || !hasOnlyKeys(e, ["id","card","at","rating","mode","policy","before","prior","after","reverses","activeMs","result"]) ||
      typeof e.id !== "string" || !/^[0-9a-f-]{36}$/u.test(e.id) || !isRecallId(e.card) ||
      !isTimestamp(e.at) || (prev && e.at < prev.at) || !isRecallRating(e.rating) ||
      !validPolicy(e.policy) || !isRecallSchedule(e.before) || e.prior !== stateHash(e.before) ||
      (e.activeMs!==undefined && (!isTimestamp(e.activeMs) || e.activeMs>86400000)) || typeof e.after !== "string") return false;
  if (e.mode === "review" && e.reverses === undefined) {
    try {
      return !!replayReview(e.before,e.rating,e.at,e.policy,e.after,e.result);
    } catch { return false; }
  }
  return e.mode === "undo" && e.result===undefined && prev?.mode === "review" && e.card === prev.card && e.reverses === prev.id &&
      e.rating === prev.rating && e.after === prev.prior && e.prior===prev.after;
}

/** Administrative changes participate in the schedule chain without counting as grades. */
export function validTimeline(value: unknown, changes: readonly Adjustment[], end = new Map<string,string>()): value is ReviewEvent[] {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  let prev: ReviewEvent | undefined, index=0;
  for (let i=0;i<=value.length;i++) {
    while (index<changes.length && changes[index]?.position===i) {
      const a=changes[index++];
      if (!validAdjustment(a) || ids.has(a.id)) return false;
      if (a.reverses) {
        const old:Adjustment=changes[index-2];
        if (!old || old.id!==a.reverses || old.reverses || old.position!==i ||
            old.changes.length!==a.changes.length || old.changes.some((c,j)=>c.id!==a.changes[j].id ||
              stateHash(c.before)!==stateHash(a.changes[j].after) || stateHash(c.after)!==stateHash(a.changes[j].before))) return false;
      }
      ids.add(a.id);
      for (const c of a.changes) {
        if (end.has(c.id) && end.get(c.id)!==stateHash(c.before)) return false;
        end.set(c.id,stateHash(c.after));
      }
    }
    if (i===value.length) break;
    const e: unknown = value[i];
    if (!validEvent(e,prev) || ids.has(e.id) || (end.has(e.card) && end.get(e.card)!==e.prior)) return false;
    ids.add(e.id); end.set(e.card,e.after); prev=e;
  }
  return index===changes.length;
}

export function validEvents(value: unknown): value is ReviewEvent[] {
  return Array.isArray(value) && value.length<=MAX_REVIEW_EVENTS && validTimeline(value,[]);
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

export type DayUsage = { day:number; fresh:number; reviews:number; activeMs:number };
export function addUsage(last: DayUsage | undefined, e: ReviewEvent, prior?: ReviewEvent): DayUsage {
  const d=day(e.at);
  const used=last?.day===d ? {...last} : {day:d,fresh:0,reviews:0,activeMs:0};
  const source=e.mode==="undo" ? prior : e;
  if (source && day(source.at)===d) {
    const sign=e.mode==="undo"?-1:1;
    used[source.before.reviewCount===0?"fresh":"reviews"]+=sign;
    used.activeMs+=sign*(source.activeMs??0);
  }
  return used;
}

export function remaining(memory: Memory, at: number, usage?:DayUsage) {
  let fresh = memory.policy.newLimit, reviews = memory.policy.reviewLimit, activeMs=0;
  if (usage) {
    if (usage.day===day(at)) {fresh-=usage.fresh; reviews-=usage.reviews; activeMs=usage.activeMs;}
  } else for (const e of completed(memory.events)) {
    if (day(e.at) !== day(at)) continue;
    if (e.before.reviewCount === 0) fresh--;
    else reviews--;
    activeMs+=e.activeMs??0;
  }
  const timeMs=memory.policy.dailyMinutes ? Math.max(0,memory.policy.dailyMinutes*60000-activeMs) : undefined;
  return { fresh: Math.max(0,fresh), reviews: Math.max(0,reviews), activeMs,timeMs };
}

export function previewHistory(raw: string, local: readonly ReviewEvent[]) {
  if (raw.length > 192*1024*1024) throw Error("History too large");
  const data: unknown = JSON.parse(raw);
  if (!isRecord(data) || !hasOnlyKeys(data,["version","events","adjustments"]) ||
    !(data.version===1 && data.adjustments===undefined || data.version===2 && Array.isArray(data.adjustments)) ||
    !validTimeline(data.events,(data.adjustments??[]) as Adjustment[])) throw Error("Invalid history");
  const ids = new Map(local.map(e => [e.id,e]));
  // Compare validated flat records including nested policy/schedule keys independent of disk key order.
  const signature = (e: ReviewEvent) => JSON.stringify(e,[...new Set([...Object.keys(e),...Object.keys(e.before),...Object.keys(e.result??{}),...Object.keys(e.policy)])].sort());
  for (const e of data.events) {
    const existing = ids.get(e.id);
    if (existing && signature(existing) !== signature(e)) throw Error("Event collision");
  }
  return { events: data.events, additions: data.events.filter(e => !ids.has(e.id)).length };
}
