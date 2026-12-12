import { expect, test } from "vitest";
import { readDrafts, generateRecall, DEFAULT_GENERATION_OPTIONS } from "./authoring";
import { parseMarkdownFlashcards } from "./parser/markdownFlashcards";

const source = "📝 Test --> end.\r\nTest";
const card = { question: "What?", answer: "Test", quote: "Test" };
const raw = (...cards: unknown[]) => JSON.stringify({ version: 1, cards });
test("accepts only exact evidence with unambiguous UTF-16 boundaries", async () => {
  for (const bad of [card, { ...card, quote: "other" }, { ...card, start: 2, end: 6 },
    { ...card, quote: " " }, { ...card, start: 3 }, { ...card, start: 3, end: 7, answer: "X\nQ::A" }]) {
    await expect(readDrafts(raw(bad), 1, source)).rejects.toThrow("invalid-output");
  }
  expect((await readDrafts(raw({ ...card, start: 3, end: 7 }), 1, source))[0].evidence?.start).toBe(3);
  await expect(readDrafts(raw(), 1, source)).rejects.toThrow("insufficient-material");
});
test("comments cannot terminate early, revision follows the disclosed source", async () => {
  const {newContent, drafts} = await generateRecall(source, "custom", DEFAULT_GENERATION_OPTIONS,
    async () => raw({ ...card, quote: "Test --> end." }));
  expect(drafts[0].evidence?.start).toBe(3);
  expect(newContent.split("-->")).toHaveLength(3);
  const parsed = await parseMarkdownFlashcards("x.md", newContent);
  expect(parsed.complete).toBe(true);
  expect(parsed.cards.map(c => c.answer)).toEqual(["Test"]);
});

import { qualityPairs, inspectEvidence } from "./quality";
import { createRecallCandidate } from "./domain/identity";
import { createInitialSchedule } from "./scheduler/fsrs6";
test("pair review is bounded and keeps both paths without deciding truth", async () => {
  const cards = ["Yes", "No", "Yes"].map((answer, i) => ({
    ...createRecallCandidate({question:"Q", answer, path:i+".md"}), firstSeenAt: 1, lastSeenAt: 1, state:"active" as const, schedule:createInitialSchedule(1),
  }));
  expect((await qualityPairs(cards, new AbortController().signal)).map(f => f.kind)).toEqual(["conflict", "duplicate"]);
  expect(cards).toHaveLength(3);
  const c = new AbortController(); c.abort();
  await expect(qualityPairs(cards,c.signal)).rejects.toThrow();
});
test("stale checks ignore unrelated edits and show only verbatim coverage gaps", async () => {
  const generated = await generateRecall("Test. Second.", "prompt", DEFAULT_GENERATION_OPTIONS, async () => raw(card));
  const cards = (await parseMarkdownFlashcards("Test.md", generated.newContent)).cards.map(c => ({
    ...c, firstSeenAt: 1, lastSeenAt: 1, state:"active" as const, schedule:createInitialSchedule(1),
  }));
  expect(inspectEvidence("New. "+generated.newContent, cards, "Second.").map(f=>f.kind)).toEqual(["gap"]);
  expect(inspectEvidence(generated.newContent.replace("Test.", "Gone."), cards, "Missing").map(f=>f.kind)).toEqual(["stale"]);
});
