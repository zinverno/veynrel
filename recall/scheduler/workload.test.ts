import { describe, expect, it } from "vitest";
import { createInitialSchedule, getRetrievability, nextIntervalDays, rateSchedule } from "./fsrs6";
import { copyPolicy, DAY_MS, DEFAULT_STUDY, FSRS6_PARAMETERS, validPolicy } from "./policy";
import type { RecallSchedule } from "./types";
import { isRecallSchedule } from "./validation";
import { forecastLoad, planReschedule } from "./workload";

const start = 1767225600000;
const initial = createInitialSchedule(start);
const learned = rateSchedule(initial, "easy", start).schedule;
const card = (id: string, schedule = initial) => ({ id, schedule, state: "active" as const });

describe("Extended FSRS-6 policy", () => {
  it("aligns with the pinned independent scheduler for custom learning, lapse, retention and weights", () => {
    // scripts/r24/fsrs-oracle.py under py-fsrs 6.3.2, constant test parameters.
    const w: number[] = [...FSRS6_PARAMETERS];
    w[2] = 3.125; w[20] = 0.22;
    const policy = { ...DEFAULT_STUDY, weights: w, learningMinutes: [1,3,10,30], relearningMinutes: [2,8,15], retention: 0.93 };
    const probes = [
      ["good", 180000, 3.125, 2.118103970459016],
      ["good", 600000, 3.125, 2.111214235785395],
      ["hard", 600000, 3.125, 4.748284761594571],
      ["good", 1800000, 3.125, 4.738764846129815],
      ["good", 172800000, 3.125, 4.729254450580523],
      ["again", 120000, 0.6835994288023444, 8.252770148272392],
      ["good", 480000, 0.7364765000677633, 8.239745747420956],
      ["good", 900000, 0.7895633704227139, 8.226734370970373],
      ["good", 86400000, 0.8426089774709667, 8.21373600589624],
      ["easy", 172800000, 3.6241908124321993, 7.602078188265728],
    ] as const;
    let state: RecallSchedule = initial;
    for (const [rating, interval, stability, difficulty] of probes) {
      const result = rateSchedule(state, rating, state.dueAt, policy);
      expect(result.retrievabilityBefore).toBe(getRetrievability(state, state.dueAt, policy));
      expect(result.intervalMs).toBe(interval);
      expect(result.schedule.stability).toBeCloseTo(stability, 11);
      expect(result.schedule.difficulty).toBeCloseTo(difficulty, 11);
      expect(isRecallSchedule(JSON.parse(JSON.stringify(result.schedule)))).toBe(true);
      state = result.schedule;
    }
  });

  it("rejects malformed or unknown policies and isolates mutable input arrays", () => {
    const mutable = { ...DEFAULT_STUDY, learningMinutes: [1,5,20], weights: [...FSRS6_PARAMETERS] as number[] };
    const copy = copyPolicy(mutable);
    mutable.learningMinutes[1] = 666;
    mutable.weights[0] = NaN;
    expect(validPolicy({ ...copy, sessionMinutes: 0, dailyMinutes: 1440 })).toBe(true);
    expect(copy.learningMinutes![1]).toBe(5);
    expect(copy.weights).toEqual(FSRS6_PARAMETERS);
    expect(Object.isFrozen(copy.weights)).toBe(true);
    for (const patch of [
      { sessionMinutes: -1 }, { sessionMinutes: 1441 }, { sessionMinutes: 0.1 }, { dailyMinutes: -1 }, { dailyMinutes: 1441 }, { dailyMinutes: 1.1 }, { newField: 1 },
      { weights: [] }, { weights: [...FSRS6_PARAMETERS, 0] }, { weights: [NaN, ...FSRS6_PARAMETERS.slice(1)] },
      { weights: [10, ...FSRS6_PARAMETERS.slice(1)] }, { weights: [...FSRS6_PARAMETERS.slice(0,20), 0] },
      { weights: new Array<number>(21) }, { relearningMinutes: [1,1] }, { learningMinutes: [10,5] },
      { learningMinutes: [0] }, { learningMinutes: [1441] }, { learningMinutes: [2.4] },
      { learningMinutes: Array.from({ length: 17 }, (_, i) => i + 1) },
    ]) expect(validPolicy({ ...DEFAULT_STUDY, ...patch })).toBe(false);
    expect(() => rateSchedule(initial, "good", start, mutable)).toThrow("policy");
  });

  it("handles step removal, short lists, empty lists and invalid extended schedules", () => {
    const p = { ...DEFAULT_STUDY, learningMinutes: [1,3,8] };
    const first = rateSchedule(initial, "good", start, p).schedule;
    const second = rateSchedule(first, "good", first.dueAt, p).schedule;
    expect(second).toMatchObject({ step: 2, stepCount: 3 });
    expect(rateSchedule(second, "hard", second.dueAt).schedule.phase).toBe("review");
    expect(rateSchedule(second, "again", second.dueAt).schedule.step).toBe(0);
    expect(rateSchedule(initial, "hard", start, { ...p, learningMinutes: [2] }).intervalMs).toBe(180000);
    expect(rateSchedule(initial, "again", start, { ...p, learningMinutes: [] }).schedule.phase).toBe("review");
    expect(rateSchedule(learned, "again", learned.dueAt, { ...p, relearningMinutes: [] }).schedule)
      .toMatchObject({ phase: "review", lapseCount: 1 });
    for (const stepCount of [undefined, 1, 2, 17, 3.1, NaN]) expect(isRecallSchedule({ ...second, stepCount })).toBe(false);
    expect(isRecallSchedule({ ...initial, stepCount: 3 })).toBe(false);
    expect(isRecallSchedule({ ...learned, stepCount: 3 })).toBe(false);
  });
});

describe("Scenario and reschedule data", () => {
  it("changes only dates for eligible schedules and retains a complete inverse", () => {
    const studying = rateSchedule(initial, "again", start).schedule;
    const interval = nextIntervalDays(learned.stability!, { ...DEFAULT_STUDY, retention: 0.95 });
    const exact = { ...learned, dueAt: start + interval * DAY_MS };
    const cards = [card("fresh"), card("step", studying), card("paused", learned), card("early", learned),
      card("later", { ...learned, dueAt: start + DAY_MS }), { ...card("old", learned), state: "retired" as const }, card("same", exact)];
    const original = JSON.stringify(cards);
    const plan = planReschedule(cards, ["paused"], { ...DEFAULT_STUDY, retention: 0.95 }, start);
    expect(plan).toMatchObject({ earlier: 1, later: 1,
      excluded: { new: 1, steps: 1, suspended: 1, retired: 1, unchanged: 1 } });
    expect(plan.changes).toEqual([{ id: "early", before: learned, after: exact },
      { id: "later", before: cards[4].schedule, after: exact }]);
    expect(JSON.stringify(cards)).toBe(original);
    expect(() => planReschedule([card("a", learned)], [], DEFAULT_STUDY, start - 1)).toThrow();
    expect(() => planReschedule([card("a"), card("a")], [], DEFAULT_STUDY, start)).toThrow();
  });

  it("counts factual due dates before simulating carry-over and steps on UTC boundaries", async () => {
    const at = learned.dueAt + DAY_MS;
    const cards = [card("behind", learned), card("now", { ...learned, dueAt: at }), card("new"), card("paused"),
      { ...card("old"), state: "retired" as const }];
    const original = JSON.stringify(cards);
    const policy = { ...DEFAULT_STUDY, newLimit: 1, reviewLimit: 1 };
    const result = await forecastLoad(cards, ["paused"], policy, at, 7, { seed: 1 });
    expect(result).toMatchObject({ overdue: 1, fresh: 1, suspended: 1, retired: 1 });
    expect(result.days.map(d => d.actual)).toEqual([1,0,0,0,0,0,0]);
    expect(result.days[0]).toMatchObject({ low: 2, median: 2, high: 2 });
    expect(result.days[1].median).toBe(1);
    expect(await forecastLoad(cards, ["paused"], policy, at, 7, { seed: 1 })).toEqual(result);
    expect(JSON.stringify(cards)).toBe(original);
    const missed = await forecastLoad([card("new")], [], DEFAULT_STUDY, start, 30, { missedWeekdayUTC: 4 });
    expect(missed.days).toHaveLength(30);
    expect(missed.days.slice(0,2).map(d => d.median)).toEqual([0,2]);
  });

  it("allows all 90 days under default limits and can stop between batches", async () => {
    const empty = await forecastLoad([], [], DEFAULT_STUDY, start, 90);
    expect(empty.days.every(day => day.high === 0)).toBe(true);
    const cards = Array.from({ length: 100 }, (_, i) => card(String(i)));
    const full = await forecastLoad(cards, [], DEFAULT_STUDY, start, 90);
    expect(full.days).toHaveLength(90);
    expect(full.days[0]).toMatchObject({ median: 200, actual: 0 });
    const abort = new AbortController();
    await expect(forecastLoad(cards, [], DEFAULT_STUDY, start, 90, {
      signal: abort.signal, yieldControl: () => { abort.abort(); return Promise.resolve(); },
    })).rejects.toThrow("cancelled");
  });

  it("respects active time, partial-day quotas and refuses an invalid or cancelled scenario", async () => {
    const policy = { ...DEFAULT_STUDY, dailyMinutes: 1 };
    const result = await forecastLoad([card("new")], [], policy, start, 90,
      { secondsPerAnswer: 40, remaining: { fresh: 1, reviews: 1, seconds: 20 } });
    expect(result.days).toHaveLength(90);
    expect(result.days.slice(0,3).map(d => d.median)).toEqual([0,1,1]);
    expect(result.days.every(d => d.high <= 1 && d.low <= d.median && d.median <= d.high)).toBe(true);
    await expect(forecastLoad([], [], policy, start, 7)).rejects.toThrow("scenario");
    await expect(forecastLoad([], [], DEFAULT_STUDY, start, 0 as 7)).rejects.toThrow("scenario");
    await expect(forecastLoad([], [], DEFAULT_STUDY, start, 7, { signal: AbortSignal.abort() })).rejects.toThrow("cancelled");
  });
});
