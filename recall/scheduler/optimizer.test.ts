import { describe, expect, it } from "vitest";
import { createInitialSchedule, getRetrievability, rateSchedule } from "./fsrs6";
import { evaluateWindow, fitPersonalization, prepareHistory } from "./optimizer";
import { DAY_MS, FSRS6_PARAMETERS } from "./policy";
import type { RecallRating } from "./types";

type Event = Parameters<typeof fitPersonalization>[0][number];
function review(i: number, patch: Partial<Event> = {}): Event {
  return { id: String(i), card: "one", at: i * DAY_MS, rating: "good", before: { reviewCount: i }, mode: "review", ...patch };
}

// Structural and fixed-parameter probes only. The optimization path requires historical data.
describe("Personalization admission", () => {
  it("keeps the fixed model when there are too few interday labels and ignores unknown history", async () => {
    const events = [review(0), review(1), review(2, { mode: "undo", reverses: "1" }),
      review(3, { before: { reviewCount: 1 } }), review(4, { card: "legacy" })];
    const prepared = prepareHistory(events);
    expect(prepared.rows.map(r => [r.id, r.days])).toEqual([["0",-1],["3",3]]);
    const fit = await fitPersonalization(events);
    expect(fit).toMatchObject({ status: "insufficient", train: 0, validation: 0, test: 1, excluded: 3 });
    expect(fit).not.toHaveProperty("weights");
    expect(await fitPersonalization([])).toMatchObject({ status: "insufficient" });
    const short = Array.from({ length: 700 }, (_, i) => review(i, { at: i }));
    expect(await fitPersonalization(short)).toMatchObject({ status: "insufficient", train: 0, validation: 0, test: 0 });
  });

  it("rejects duplicated, shuffled, non-chronological, ambiguous or non-review events before fitting", async () => {
    for (const patch of [
      { id: "0" }, { at: 0 }, { at: Number.NaN }, { at: -100 }, { rating: "unknown" as RecallRating },
      { before: { reviewCount: 2 } }, { reverses: "0" }, { mode: "undo" as const, reverses: "unknown" },
      { mode: "undo" as const, reverses: "0", card: "other" }, { mode: "exam" as "review" },
    ]) expect(() => prepareHistory([review(0), review(1, patch)])).toThrow();
    expect(() => prepareHistory([review(1), review(0)])).toThrow();
    await expect(fitPersonalization(new Array<Event>(100001))).rejects.toThrow("limit");
    await expect(fitPersonalization([], { signal: AbortSignal.abort() })).rejects.toThrow("cancelled");
  });

  it("never splits simultaneous events and snapshots the prefix before any asynchronous work", () => {
    const events = Array.from({ length: 10 }, (_, i) =>
      review(i, { at: i === 6 ? 5 * DAY_MS : i * DAY_MS, card: String(i), before: { reviewCount: 0 } }));
    const prepared = prepareHistory(events);
    expect([prepared.trainEnd, prepared.validationEnd]).toEqual([5,8]);
    events[0].rating = "again";
    expect(prepared.rows[0].rating).toBe("good");
    expect(prepareHistory(events.map(event => ({ ...event, at: 0 }))).trainEnd).toBe(0);
  });
});

describe("Fixed FSRS-6 causal replay", () => {
  it("scores before observing the label and excludes sub-day loss while updating the state", async () => {
    const events = [review(0), review(1, { at: 60000 }), review(2), review(3)];
    const states = prepareHistory(events).rows;
    const one = rateSchedule(createInitialSchedule(0), "good", 0).schedule;
    const two = rateSchedule(one, "good", 60000).schedule;
    const r = getRetrievability(two, 2 * DAY_MS)!;
    const scored = await evaluateWindow(states, FSRS6_PARAMETERS, 0, 3);
    expect(scored.n).toBe(1);
    expect(scored.loss).toBeCloseTo(-Math.log(r), 12);
    expect(scored.brier).toBeCloseTo((1 - r) ** 2, 12);
    expect(scored.ece).toBeCloseTo(1 - r, 12);
    expect(scored.bins.find(b => b.n)).toEqual({ n: 1, predicted: r, observed: 1 });
    events[3].rating = "again";
    expect(await evaluateWindow(prepareHistory(events).rows, FSRS6_PARAMETERS, 0, 3)).toEqual(scored);
    events[2].rating = "again";
    const failed = await evaluateWindow(prepareHistory(events).rows, FSRS6_PARAMETERS, 0, 3);
    expect(failed.loss).toBeCloseTo(-Math.log(1-r), 12);
    expect(failed.bins.find(b => b.n)).toEqual({ n: 1, predicted: r, observed: 0 });
  });

  it("requires a nonempty scored interval and a complete bounded vector", async () => {
    const { rows } = prepareHistory([review(0), review(1)]);
    await expect(evaluateWindow(rows, FSRS6_PARAMETERS, 0, 1)).rejects.toThrow("Empty");
    await expect(evaluateWindow(rows, FSRS6_PARAMETERS, 0, 3)).rejects.toThrow("Invalid");
    await expect(evaluateWindow(rows, [1,2], 0, 2)).rejects.toThrow("Invalid");
    await expect(evaluateWindow(rows, FSRS6_PARAMETERS, 0, 2, { signal: AbortSignal.abort() })).rejects.toThrow("cancelled");
  });
});
