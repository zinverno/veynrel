import { isTimestamp } from "../../health/domain/validation";
import { advanceMemory, forgettingCurve, nextIntervalDays } from "./fsrs6";
import { DAY_MS, DEFAULT_STUDY, FSRS6_PARAMETERS, validWeights } from "./policy";
import type { RecallRating } from "./types";
import { isRecallRating } from "./validation";

interface Entry {
  id: string;
  card: string;
  at: number;
  rating: RecallRating;
  mode: "review" | "undo";
  reverses?: string;
  before: { reviewCount: number };
}

interface Observation {
  id: string;
  card: string;
  at: number;
  rating: RecallRating;
  /** -1 is an initial observation. Zero-day reviews affect memory, but do not enter the loss. */
  days: number;
}

export interface Metrics {
  n: number;
  loss: number;
  brier: number;
  ece: number;
  reviewsPer100Days: number;
  bins: { n: number; predicted: number; observed: number }[];
}

export interface FitResult {
  status: "insufficient" | "rejected" | "candidate";
  reason: "too-few" | "validation" | "test" | "uncertain" | "eligible";
  train: number;
  validation: number;
  test: number;
  excluded: number;
  digest?: string;
  modelDigest?: string;
  weights?: readonly number[];
  baseline?: Metrics;
  fitted?: Metrics;
  validationScores?: { baseline: Metrics; fitted: Metrics };
  delta?: { cards: number; mean: number; ci95?: [number, number] };
}

interface FitOptions {
  signal?: AbortSignal;
  yieldControl?: () => Promise<void>;
}

const REFERENCE = FSRS6_PARAMETERS;
const MAX_EVENTS = 100000;
const MIN_COUNTS = [400, 100, 100] as const;

function cancelled(options: FitOptions) {
  if (options.signal?.aborted) throw new Error("Recall optimization cancelled.");
}

/** Called only after store verification. Keep no references to mutable policy or calendar data. */
export function prepareHistory(events: readonly Entry[]) {
  if (events.length > MAX_EVENTS) throw new Error("Recall optimization limit exceeded.");
  const ids = new Set<string>();
  const last = new Map<string, { at: number; count: number; partial: boolean }>();
  const rows: Observation[] = [];
  for (let i = 0; i < events.length; ++i) {
    const event = events[i];
    const prior = events[i - 1];
    if (!isTimestamp(event.at) || (prior && prior.at > event.at) || !isRecallRating(event.rating) ||
        typeof event.card !== "string" || !event.card || event.card.length > 128 ||
        typeof event.id !== "string" || !event.id || event.id.length > 128 || ids.has(event.id) ||
        !Number.isSafeInteger(event.before.reviewCount) || event.before.reviewCount < 0) {
      throw new Error("Invalid Recall timeline.");
    }
    ids.add(event.id);
    if (event.mode === "undo") {
      if (prior?.mode !== "review" || event.reverses !== prior.id || event.card !== prior.card ||
          event.rating !== prior.rating || event.before.reviewCount !== prior.before.reviewCount + 1) {
        throw new Error("Invalid Recall reversal.");
      }
      continue;
    }
    if (event.mode !== "review" || event.reverses !== undefined) throw new Error("Invalid Recall event.");
    const previous = last.get(event.card);
    if (previous && (previous.at >= event.at || previous.count !== event.before.reviewCount)) {
      throw new Error("Ambiguous Recall timeline.");
    }
    if (events[i + 1]?.mode === "undo") continue;
    const partial = previous?.partial ?? (event.before.reviewCount !== 0);
    last.set(event.card, { at: event.at, count: event.before.reviewCount + 1, partial });
    if (partial) continue;
    rows.push({ id: event.id, card: event.card, at: event.at, rating: event.rating,
      days: previous ? Math.floor((event.at - previous.at) / DAY_MS) : -1 });
  }
  const boundary = (fraction: number) => {
    let i = Math.floor(rows.length * fraction);
    while (i > 0 && rows[i - 1].at === rows[i].at) i--;
    return i;
  };
  const trainEnd = boundary(0.6), validationEnd = boundary(0.8);
  const count = (start: number, end: number) => {
    let n = 0;
    for (let i = start; i < end; i++) if (rows[i].days > 0) n++;
    return n;
  };
  const counts = { train: count(0, trainEnd), validation: count(trainEnd, validationEnd),
    test: count(validationEnd, rows.length), excluded: events.length - rows.length };
  return { rows, trainEnd, validationEnd, counts };
}

const logLoss = (p: number, y: number) => -Math.log(Math.max(1e-12, Math.min(1 - 1e-12, y ? p : 1 - p)));

/** Only [start, end) contributes to the objective. All earlier rows supply causal memory context. */
async function replay(rows: readonly Observation[], weights: readonly number[], start: number, end: number,
    options: FitOptions, details?: (row: Observation, prediction: number, label: number, loss: number, stability: number) => void) {
  const states = new Map<string, { stability: number; difficulty: number }>();
  let total = 0;
  cancelled(options);
  for (let i = 0; i < end; i++) {
    if (i > 0 && i % 4096 === 0) {
      await options.yieldControl?.();
      cancelled(options);
    }
    const row = rows[i], state = states.get(row.card);
    const p = state ? forgettingCurve(state.stability, row.days, weights) : undefined;
    const label = row.rating === "again" ? 0 : 1;
    const next = advanceMemory(state ?? {}, row.rating, p, row.days === 0, weights);
    if (!Number.isFinite(next.stability) || !Number.isFinite(next.difficulty)) throw new Error("Invalid Recall transition.");
    if (i >= start && row.days > 0) {
      const loss = logLoss(p!, label);
      total += loss;
      details?.(row, p!, label, loss, next.stability);
    }
    states.set(row.card, next);
  }
  return total;
}

async function train(rows: readonly Observation[], options: FitOptions) {
  let best: readonly number[] = REFERENCE;
  let objective = await replay(rows, best, 0, rows.length, options);
  for (const fraction of [0.30, 0.15]) {
    for (let i = 0; i < REFERENCE.length; i++) {
      const current = best;
      for (const sign of [-1, 1]) {
        const trial = [...current];
        trial[i] += sign * fraction * REFERENCE[i];
        if (!validWeights(trial)) continue;
        const penalty = trial.reduce((sum, w, j) => sum + (w / REFERENCE[j] - 1) ** 2, 0) / 2;
        const score = await replay(rows, trial, 0, rows.length, options) + penalty;
        if (score < objective) {
          best = trial;
          objective = score;
        }
      }
      await options.yieldControl?.();
      cancelled(options);
    }
  }
  return best;
}

interface Block { count: number; difference: number }

/** Fixed-weight evaluation is also useful for independent parity and non-leakage tests. */
export async function evaluateWindow(rows: readonly Observation[], weights: readonly number[], start: number, end: number,
    options: FitOptions = {}, pairing?: { sign: -1 | 1; cards: Map<string, Block> }): Promise<Metrics> {
  if (!validWeights(weights) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start < 0 || end <= start || end > rows.length) throw new Error("Invalid Recall evaluation window.");
  const policy = { ...DEFAULT_STUDY, weights };
  const bins = Array.from({ length: 10 }, () => ({ n: 0, predicted: 0, observed: 0 }));
  let n = 0, brier = 0, demand = 0;
  const total = await replay(rows, weights, start, end, options, ({ card }, p, y, loss, stability) => {
    const bin = bins[Math.min(9, Math.floor(p * 10))];
    n++;
    bin.n++;
    bin.predicted += p;
    bin.observed += y;
    brier += (p - y) ** 2;
    demand += 100 / nextIntervalDays(stability, policy);
    if (pairing) {
      const block = pairing.cards.get(card) ?? { count: 0, difference: 0 };
      if (pairing.sign === -1) block.count++;
      block.difference += pairing.sign * loss;
      pairing.cards.set(card, block);
    }
  });
  if (!n) throw new Error("Empty Recall evaluation window.");
  let ece = 0;
  for (const bin of bins) {
    if (!bin.n) continue;
    ece += Math.abs(bin.predicted - bin.observed) / n;
    bin.predicted /= bin.n;
    bin.observed /= bin.n;
  }
  return { n, loss: total / n, brier: brier / n, ece, reviewsPer100Days: demand / n, bins };
}

function pairedInterval(blocks: Map<string, Block>, mean: number, n: number): FitResult["delta"] {
  const cards = blocks.size;
  if (cards < 2) return { cards, mean };
  let squared = 0;
  for (const block of blocks.values()) squared += (block.difference - block.count * mean) ** 2;
  const margin = 1.96 * Math.sqrt(squared * cards / (cards - 1)) / n;
  return { cards, mean, ci95: [mean - margin, mean + margin] };
}

const wins = (fit: Metrics, fixed: Metrics) =>
  fit.loss < fixed.loss && fit.brier < fixed.brier && fit.ece <= fixed.ece + 0.01;

async function digest(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
}

/** Stateless opt-in. Expose usable parameters only after both later windows have passed the fixed gate. */
export async function fitPersonalization(events: readonly Entry[], options: FitOptions = {}): Promise<FitResult> {
  cancelled(options);
  const { rows, trainEnd, validationEnd, counts } = prepareHistory(events);
  if (counts.train < MIN_COUNTS[0] || counts.validation < MIN_COUNTS[1] || counts.test < MIN_COUNTS[2]) {
    return { status: "insufficient", reason: "too-few", ...counts };
  }
  const prefix = rows.slice(0, trainEnd);
  const trainingDigest = await digest(prefix);
  const full = await train(prefix, options);
  const half = full.map((w, i) => (REFERENCE[i] + w) / 2);
  const validation = (w: readonly number[]) => evaluateWindow(rows, w, trainEnd, validationEnd, options);
  const standard = await validation(REFERENCE);
  const a = await validation(full), b = await validation(half);
  const weights = Object.freeze(a.loss < b.loss ? [...full] : half);
  const validationScores = { baseline: standard, fitted: a.loss < b.loss ? a : b };
  // No optimization, threshold or choice of model after this line.
  const modelDigest = await digest(weights);
  const cards = new Map<string, Block>();
  const baseline = await evaluateWindow(rows, REFERENCE, validationEnd, rows.length, options, { cards, sign: -1 });
  const fitted = await evaluateWindow(rows, weights, validationEnd, rows.length, options, { cards, sign: 1 });
  const delta = pairedInterval(cards, fitted.loss - baseline.loss, baseline.n);
  const reason = !wins(validationScores.fitted, standard) ? "validation" : !wins(fitted, baseline) ? "test" :
    !delta?.ci95 || delta.ci95[1] >= 0 ? "uncertain" : "eligible";
  cancelled(options);
  return Object.freeze({ ...counts, digest: trainingDigest, modelDigest, validationScores, baseline, fitted, delta, reason,
    ...(reason === "eligible" ? { status: "candidate" as const, weights } : { status: "rejected" as const }) });
}
