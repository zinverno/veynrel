import { expect, test } from "vitest";
import { createInitialSchedule, rateSchedule } from "../../recall/scheduler/fsrs6";
import type { RecallRating } from "../../recall/scheduler/types";
import { traces } from "./fixtures/scheduler-traces.json";
import oracle from "./fixtures/reference.json";

for (const trace of traces) test(trace.case_id, () => {
  let now = trace.start_at_ms;
  let state = createInitialSchedule(now);
  trace.events.forEach(({ elapsed_ms, rating }, i) => {
    now += elapsed_ms;
    const apply = () => rateSchedule(state, rating as RecallRating, now).schedule;
    if (!trace.valid && i === trace.events.length - 1) return expect(apply).toThrow();
    state = apply();
    if (!trace.valid) return;
    const expected = oracle[trace.case_id as keyof typeof oracle][i];
    expect(state.dueAt).toBe(expected.dueAt);
    expect(state.phase).toBe(expected.phase);
    expect(state.step ?? null).toBe(expected.step);
    for (const key of ["difficulty", "stability"] as const) expect(Math.abs(state[key]! - expected[key])).toBeLessThan(1e-10);
  });
});
