import { isTimestamp } from "../../health/domain/validation";
import { DAY_MS, FSRS6_PARAMETERS, MIN_STABILITY, DEFAULT_STUDY, validPolicy, VEYNREL_RECALL_SCHEDULER } from "./policy";
import { RECALL_RATINGS } from "./types";
import type { RecallRating, RecallRatingOutcome, RecallSchedule } from "./types";
import { isRecallRating, isRecallSchedule } from "./validation";

// Independently expressed FSRS-6 equations; pinned reference/golden provenance lives in the scheduler doc.

const GRADES = { again: 1, hard: 2, good: 3, easy: 4 } as const;
const clampDifficulty = (difficulty: number) => Math.min(10, Math.max(1, difficulty));
const initialDifficulty = (w: readonly number[], grade: number) => w[4] - Math.exp(w[5] * (grade - 1)) + 1;
const elapsedDays = (lastReviewAt: number, at: number) => Math.max(0, Math.floor((at - lastReviewAt) / DAY_MS));
export function forgettingCurve(stability: number, days: number, w: readonly number[]) {
  const decay = -w[20];
  return (1 + (0.9 ** (1 / decay) - 1) * days / stability) ** decay;
}

export function createInitialSchedule(firstSeenAt: number): RecallSchedule {
  if (!isTimestamp(firstSeenAt)) throw new Error("Invalid Recall discovery time.");
  return { ...VEYNREL_RECALL_SCHEDULER, phase: "learning", step: 0, dueAt: firstSeenAt, reviewCount: 0, lapseCount: 0 };
}

export function getRetrievability(schedule: RecallSchedule, at: number, policy = DEFAULT_STUDY): number | undefined {
  validateInput(schedule, at);
  if (!validPolicy(policy)) throw new Error("Invalid Recall policy.");
  if (schedule.lastReviewAt === undefined || schedule.stability === undefined) return undefined;
  return forgettingCurve(schedule.stability, elapsedDays(schedule.lastReviewAt, at), policy.weights ?? FSRS6_PARAMETERS);
}

/** Inverse forgetting curve, rounded like the pinned reference (nearest integer, ties to even). */
export function nextIntervalDays(stability: number, policy = DEFAULT_STUDY): number {
  if (!validPolicy(policy) || !Number.isFinite(stability) || stability < MIN_STABILITY) throw new Error("Invalid Recall stability.");
  const decay = -(policy.weights ?? FSRS6_PARAMETERS)[20];
  const days = stability / (0.9 ** (1 / decay) - 1) * (policy.retention ** (1 / decay) - 1);
  if (!Number.isFinite(days)) throw new Error("Non-finite Recall interval.");
  const floor = Math.floor(days);
  const rounded = days - floor === 0.5 ? floor + floor % 2 : Math.round(days);
  return Math.min(policy.maximumDays, Math.max(1, rounded));
}

/** Shared transition for checked scheduling and chronological replay. Score R before passing the observation. */
export function advanceMemory(schedule: Pick<RecallSchedule, "stability" | "difficulty">, rating: RecallRating,
    retrievabilityBefore: number | undefined, sameDay: boolean, w: readonly number[]) {
  const grade = GRADES[rating];
  let stability: number;
  let difficulty: number;
  if (schedule.stability === undefined || schedule.difficulty === undefined) {
    stability = w[grade - 1];
    difficulty = clampDifficulty(initialDifficulty(w, grade));
  } else {
    const s = schedule.stability;
    const d = schedule.difficulty;
    const r = retrievabilityBefore!;
    if (sameDay) {
      const multiplier = Math.exp(w[17] * (grade - 3 + w[18])) * s ** -w[19];
      stability = s * (grade >= 2 ? Math.max(1, multiplier) : multiplier);
    } else if (rating === "again") {
      const lapse = w[11] * d ** -w[12] * ((s + 1) ** w[13] - 1) * Math.exp((1 - r) * w[14]);
      stability = Math.min(lapse, s / Math.exp(w[17] * w[18]));
    } else {
      const hardPenalty = rating === "hard" ? w[15] : 1;
      const easyBonus = rating === "easy" ? w[16] : 1;
      stability = s * (1 + Math.exp(w[8]) * (11 - d) * s ** -w[9] *
        (Math.exp((1 - r) * w[10]) - 1) * hardPenalty * easyBonus);
    }
    const damped = d - w[6] * (grade - 3) * (10 - d) / 9;
    // FSRS mean reversion uses the raw initial Easy difficulty, before its display-range clamp.
    difficulty = clampDifficulty(w[7] * initialDifficulty(w, 4) + (1 - w[7]) * damped);
  }
  return { stability: Math.max(MIN_STABILITY, stability), difficulty };
}

export function rateSchedule(schedule: RecallSchedule, rating: RecallRating, reviewedAt: number, policy = DEFAULT_STUDY): RecallRatingOutcome {
  validateInput(schedule, reviewedAt);
  if (!validPolicy(policy)) throw new Error("Invalid Recall policy.");
  if (!isRecallRating(rating)) throw new Error("Invalid Recall rating.");
  if (schedule.lastReviewAt !== undefined && reviewedAt <= schedule.lastReviewAt) throw new Error("Stale Recall review.");
  const w = policy.weights ?? FSRS6_PARAMETERS;
  const days = schedule.lastReviewAt === undefined ? 0 : elapsedDays(schedule.lastReviewAt, reviewedAt);
  const retrievabilityBefore = schedule.stability === undefined ? undefined : forgettingCurve(schedule.stability, days, w);
  const { stability, difficulty } = advanceMemory(schedule, rating, retrievabilityBefore, days === 0, w);
  let phase = schedule.phase;
  let step = schedule.step;
  let intervalMs: number;
  const steps = phase === "learning" ? policy.learningMinutes ?? [policy.firstMinutes, policy.secondMinutes] :
    policy.relearningMinutes ?? [policy.relearnMinutes];
  // Shortened policies never index a removed step. Again can restart, other answers graduate.
  if (!steps.length || rating === "easy" || (rating !== "again" &&
      (phase === "review" || step! >= steps.length || (rating === "good" && step! + 1 >= steps.length)))) {
    phase = "review"; step = undefined; intervalMs = nextIntervalDays(stability, policy) * DAY_MS;
  } else if (rating === "again") {
    if (phase === "review") phase = "relearning";
    step = 0; intervalMs = steps[0] * 60000;
  } else if (rating === "hard") {
    const minutes = step === 0 ? (steps.length === 1 ? steps[0] * 1.5 : (steps[0] + steps[1]) / 2) : steps[step!];
    intervalMs = minutes * 60000;
  } else {
    step = step! + 1; intervalMs = steps[step] * 60000;
  }
  const extended = step !== undefined && steps.length > (phase === "learning" ? 2 : 1);
  const next: RecallSchedule = { ...VEYNREL_RECALL_SCHEDULER, phase, ...(step === undefined ? {} : { step }),
    ...(extended ? { stepCount: steps.length } : {}),
    dueAt: reviewedAt + intervalMs, lastReviewAt: reviewedAt, stability, difficulty,
    reviewCount: schedule.reviewCount + 1,
    lapseCount: schedule.lapseCount + (schedule.phase === "review" && rating === "again" ? 1 : 0), lastRating: rating };
  if (!isRecallSchedule(next)) throw new Error("Invalid Recall scheduling result.");
  return { rating, schedule: next, intervalMs, ...(retrievabilityBefore === undefined ? {} : { retrievabilityBefore }) };
}

export function previewRatings(schedule: RecallSchedule, reviewedAt: number, policy = DEFAULT_STUDY): Record<RecallRating, RecallRatingOutcome> {
  return Object.fromEntries(RECALL_RATINGS.map((rating) => [rating, rateSchedule(schedule, rating, reviewedAt, policy)])) as
    Record<RecallRating, RecallRatingOutcome>;
}

function validateInput(schedule: RecallSchedule, at: number): void {
  if (!isRecallSchedule(schedule)) throw new Error("Invalid Recall schedule.");
  if (!isTimestamp(at)) throw new Error("Invalid Recall review time.");
}
