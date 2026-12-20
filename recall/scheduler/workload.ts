import { compareStrings, isTimestamp } from "../../health/domain/validation";
import { getRetrievability, nextIntervalDays, rateSchedule } from "./fsrs6";
import { copyPolicy, DAY_MS, validPolicy, type StudyPolicy } from "./policy";
import type { RecallSchedule } from "./types";
import { isRecallSchedule } from "./validation";

interface Item {
  id: string;
  state: "active" | "retired";
  schedule: RecallSchedule;
}

function check(cards: readonly Item[], policy: StudyPolicy, at: number) {
  if (!validPolicy(policy) || !isTimestamp(at) || cards.length > 10000 ||
      new Set(cards.map(card => card.id)).size !== cards.length ||
      cards.some(card => !card.id || (card.state !== "active" && card.state !== "retired") ||
        !isRecallSchedule(card.schedule) || (card.schedule.lastReviewAt ?? 0) > at)) {
    throw new Error("Invalid Recall planning input.");
  }
}

/** Recompute due dates only. Existing memory, learning steps and all evidence stay intact. */
export function planReschedule(cards: readonly Item[], suspended: readonly string[], policy: StudyPolicy, at: number) {
  check(cards, policy, at);
  const hidden = new Set(suspended);
  const excluded = { new: 0, suspended: 0, retired: 0, steps: 0, unchanged: 0 };
  const changes: { id: string; before: RecallSchedule; after: RecallSchedule }[] = [];
  let earlier = 0, later = 0;
  for (const { id, schedule: s, state } of cards) {
    if (state === "retired") { excluded.retired++; continue; }
    if (hidden.has(id)) { excluded.suspended++; continue; }
    if (!s.reviewCount) { excluded.new++; continue; }
    if (s.phase !== "review") { excluded.steps++; continue; }
    const dueAt = s.lastReviewAt! + nextIntervalDays(s.stability!, policy) * DAY_MS;
    if (!isTimestamp(dueAt)) throw new Error("Invalid Recall date.");
    if (dueAt === s.dueAt) { excluded.unchanged++; continue; }
    changes.push({ id, before: { ...s }, after: { ...s, dueAt } });
    if (dueAt < s.dueAt) earlier++;
    else later++;
  }
  changes.sort((a, b) => compareStrings(a.id, b.id));
  return { changes, earlier, later, excluded };
}

export interface ForecastOptions {
  secondsPerAnswer?: number;
  missedWeekdayUTC?: number;
  seed?: number;
  remaining?: { fresh: number; reviews: number; seconds?: number };
  signal?: AbortSignal;
  yieldControl?: () => Promise<void>;
}

const RUNS = 9;
const MAX_RESPONSES = 8_200_000; // 9 paths × (10k new once + 90 days × 10k reviews).
const dayOf = (time: number) => Math.floor(time / DAY_MS);

/** The actual series counts current reviewed cards due by UTC date. Earlier dates are a separate backlog. */
export async function forecastLoad(cards: readonly Item[], suspended: readonly string[], source: StudyPolicy,
    at: number, horizon: 7 | 30 | 90, options: ForecastOptions = {}) {
  const policy = copyPolicy(source);
  check(cards, policy, at);
  const { secondsPerAnswer, missedWeekdayUTC, signal, yieldControl, seed = 0x52454341 } = options;
  const remaining = options.remaining && { ...options.remaining };
  const first = dayOf(at);
  if (![7, 30, 90].includes(horizon) || !isTimestamp((first + horizon) * DAY_MS) ||
      !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff ||
      (missedWeekdayUTC !== undefined && (!Number.isInteger(missedWeekdayUTC) || missedWeekdayUTC < 0 || missedWeekdayUTC > 6)) ||
      (secondsPerAnswer !== undefined && (!Number.isFinite(secondsPerAnswer) || secondsPerAnswer < 1 || secondsPerAnswer > 3600)) ||
      (policy.dailyMinutes && !secondsPerAnswer) ||
      (remaining && (!Number.isSafeInteger(remaining.fresh) || remaining.fresh < 0 || !Number.isSafeInteger(remaining.reviews) ||
        remaining.reviews < 0 || (remaining.seconds !== undefined && (!Number.isFinite(remaining.seconds) || remaining.seconds < 0))))) {
    throw new Error("Invalid Recall scenario.");
  }
  const hidden = new Set(suspended);
  const actual = Array<number>(horizon).fill(0);
  const counts = Array.from({ length: horizon }, () => Array<number>(RUNS).fill(0));
  const active: { id: string; schedule: RecallSchedule }[] = [];
  let retired = 0, paused = 0, overdue = 0, fresh = 0;
  for (const { id, state, schedule } of cards) {
    if (state === "retired") { retired++; continue; }
    if (hidden.has(id)) { paused++; continue; }
    const index = dayOf(schedule.dueAt) - first;
    if (!schedule.reviewCount) fresh++;
    else if (index < 0) overdue++;
    else if (index < horizon) actual[index]++;
    if (index < horizon) active.push({ id, schedule: { ...schedule } });
  }
  // One trajectory may never exceed the number of daily presentations admitted by the daily quotas.
  // Stop before excessive work and never report a truncated run as a full forecast.
  const allowed = policy.dailyMinutes ? Math.floor(policy.dailyMinutes * 60 / secondsPerAnswer!) : Infinity;
  const upper = Math.min(horizon * allowed, fresh + horizon * policy.reviewLimit) * RUNS;
  if (upper > MAX_RESPONSES) throw new Error("Recall scenario exceeds daily review limits.");
  const answerMs = Math.round((secondsPerAnswer ?? 0) * 1000);
  let responses = 0;
  for (let run = 0; run < RUNS; run++) {
    let random = (seed + Math.imul(run + 1, 0x9e3779b9)) >>> 0;
    const queue = active.map(item => ({ ...item }));
    for (let i = 0; i < horizon; i++) {
      if (signal?.aborted) throw new Error("Recall scenario cancelled.");
      const day = first + i, end = (day + 1) * DAY_MS;
      if ((day + 4) % 7 === missedWeekdayUTC) continue;
      let now = Math.max(day * DAY_MS, at);
      let newLeft = Math.min(policy.newLimit, !i && remaining ? remaining.fresh : Infinity);
      let reviews = Math.min(policy.reviewLimit, !i && remaining ? remaining.reviews : Infinity);
      let slots = !i && remaining?.seconds !== undefined && secondsPerAnswer ?
        Math.min(allowed, Math.floor(remaining.seconds / secondsPerAnswer)) : allowed;
      // Multiple passes admit same-day steps after the earlier outstanding queue.
      let again = true;
      while (again && slots && (newLeft || reviews)) {
        again = false;
        const eligible = queue.filter(({ schedule }) => schedule.dueAt < end && (schedule.reviewCount ? reviews : newLeft));
        eligible.sort((a, b) => a.schedule.dueAt - b.schedule.dueAt || compareStrings(a.id, b.id));
        for (const row of eligible) {
          const s = row.schedule;
          if (!slots) break;
          if (!(s.reviewCount ? reviews : newLeft)) continue;
          now = Math.max(s.dueAt, now) + answerMs;
          if (now >= end) { slots = 0; break; }
          if (s.reviewCount) reviews--;
          else newLeft--;
          slots--;
          random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
          const rating = random / 0x100000000 < (getRetrievability(s, now, policy) ?? 1) ? "good" : "again";
          row.schedule = rateSchedule(s, rating, now, policy).schedule;
          if (row.schedule.dueAt < end) again = true;
          counts[i][run]++;
          if (++responses > upper) throw new Error("Recall scenario too large.");
          if (responses % 1024 === 0) {
            await yieldControl?.();
            if (signal?.aborted) throw new Error("Recall scenario cancelled.");
          }
        }
      }
    }
  }
  const days = counts.map((samples, i) => {
    samples.sort((a, b) => a - b);
    return { day: first + i, actual: actual[i], median: samples[4], low: samples[0], high: samples[8] };
  });
  return { days, overdue, fresh, suspended: paused, retired, runs: RUNS, seed };
}
