import { hasOnlyKeys, isRecord } from "../../health/domain/validation";

/** FSRS-6 defaults; provenance and the fixed Veynrel policy are documented in docs/recall-fsrs-scheduler.md. */
export const FSRS6_PARAMETERS = Object.freeze([
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796,
  1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542,
] as const);

export const VEYNREL_RECALL_SCHEDULER = Object.freeze({ algorithm: "fsrs-6", policyVersion: 1 } as const);
export const RECALL_POLICY = Object.freeze({
  desiredRetention: 0.90,
  learningStepsMs: Object.freeze([60_000, 600_000]),
  relearningStepsMs: Object.freeze([600_000]),
  maximumIntervalDays: 36500,
  fuzzing: false,
});
export const DAY_MS = 86_400_000;
export const MIN_STABILITY = 0.001;

export interface StudyPolicy {
  retention: number;
  firstMinutes: number;
  secondMinutes: number;
  relearnMinutes: number;
  maximumDays: number;
  newLimit: number;
  reviewLimit: number;
  sessionLimit: number;
  /** When absent, keep the exact two/one-step v1 policy from this record. */
  learningMinutes?: readonly number[];
  relearningMinutes?: readonly number[];
  /** Active time per UTC day. Zero or absent means no time cap. */
  dailyMinutes?: number;
  sessionMinutes?: number;
  weights?: readonly number[];
}
export const DEFAULT_STUDY: Readonly<StudyPolicy> = Object.freeze({
  retention: RECALL_POLICY.desiredRetention, firstMinutes: 1, secondMinutes: 10, relearnMinutes: 10,
  maximumDays: RECALL_POLICY.maximumIntervalDays, newLimit: 10000, reviewLimit: 10000, sessionLimit: 10000,
});

export const MAX_STEPS = 16;
const POLICY_KEYS = [...Object.keys(DEFAULT_STUDY), "learningMinutes", "relearningMinutes", "dailyMinutes", "sessionMinutes", "weights"];
const range = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max;

// Bounds for FSRS-6 from the pinned py-fsrs reference. No FSRS-7 or inferred legacy vectors.
const MIN_WEIGHTS = [0.001, 0.001, 0.001, 0.001, 1, 0.001, 0.001, 0.001, 0, 0, 0.001,
  0.001, 0.001, 0.001, 0, 0, 1, 0, 0, 0, 0.1];
const MAX_WEIGHTS = [100, 100, 100, 100, 10, 4, 4, 0.75, 4.5, 0.8, 3.5, 5, 0.25, 0.9, 4, 1, 6, 2, 2, 0.8, 0.8];

export function validWeights(input: unknown): input is readonly number[] {
  if (!Array.isArray(input) || input.length !== FSRS6_PARAMETERS.length) return false;
  const w: readonly number[] = input;
  for (let i = 0; i < w.length; i++) {
    if (!Number.isFinite(w[i]) || w[i] < MIN_WEIGHTS[i] || w[i] > MAX_WEIGHTS[i] ||
        (i > 0 && i < 4 && w[i] < w[i - 1])) return false;
  }
  return true;
}

function validSteps(input: unknown) {
  if (!Array.isArray(input) || input.length > MAX_STEPS) return false;
  const steps: readonly number[] = input;
  for (let i = 0; i < steps.length; i++) {
    if (!range(steps[i], i ? steps[i - 1] + 1 : 1, 1440)) return false;
  }
  return true;
}

export function validPolicy(input: unknown): input is StudyPolicy {
  if (!isRecord(input) || !hasOnlyKeys(input, POLICY_KEYS)) return false;
  const p = input as unknown as StudyPolicy;
  return typeof p.retention === "number" && p.retention >= 0.7 && p.retention <= 0.99 &&
    range(p.firstMinutes,1,1439) && range(p.secondMinutes,p.firstMinutes+1,1440) && range(p.relearnMinutes,1,1440) &&
    range(p.maximumDays,1,36500) && range(p.newLimit,0,10000) && range(p.reviewLimit,0,10000) && range(p.sessionLimit,1,10000) &&
    (p.dailyMinutes === undefined || range(p.dailyMinutes,0,1440)) &&
    (p.sessionMinutes === undefined || range(p.sessionMinutes,0,1440)) &&
    (p.learningMinutes === undefined || validSteps(p.learningMinutes)) &&
    (p.relearningMinutes === undefined || validSteps(p.relearningMinutes)) &&
    (p.weights === undefined || validWeights(p.weights));
}

export function copyPolicy(policy: Readonly<StudyPolicy>): StudyPolicy {
  if (!validPolicy(policy)) throw new Error("Invalid Recall policy.");
  const result = { ...policy };
  if (policy.learningMinutes) result.learningMinutes = Object.freeze([...policy.learningMinutes]);
  if (policy.relearningMinutes) result.relearningMinutes = Object.freeze([...policy.relearningMinutes]);
  if (policy.weights) result.weights = Object.freeze([...policy.weights]);
  return result;
}
