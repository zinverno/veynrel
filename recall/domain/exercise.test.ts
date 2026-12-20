import { expect, test } from "vitest";
import { parseMarkdownFlashcards } from "../parser/markdownFlashcards";
import { advance, readExam } from "./exam";
import { type Exercise, answerKey, exerciseLine, exerciseOf, orderedChoices, parseExercise, EXERCISE } from "./exercise";

test("explicit exercises round trip without interpreting legacy prose", async () => {
  const items: Exercise[] = [
    { type:"typed",prompt:"A::B?",answers:["Sí","yes"],example:"[[A]]" },
    { type:"cloze",prompt:"A […] B",answers:["C"] },
    { type:"choice",prompt:"2+2?",answers:["4"],options:["4","3","5"] },
    { type:"practice",prompt:"Explain",answers:["a < b","use `code`"] },
  ];
  const lines = items.map(exerciseLine);
  const parsed = await parseMarkdownFlashcards("Test.md","\uFEFF## Flashcards\r\n{{text}}\r\n"+lines.join("\r\n"));
  expect(parsed.complete).toBe(true);
  expect(parsed.cards.map(exerciseOf)).toEqual(items);
  expect(answerKey(" Sí ")).not.toBe(answerKey("si"));
  expect(orderedChoices(["a","b"],"x")).toEqual(orderedChoices(["a","b"],"x"));
});
test("refuses ambiguous choices, false cloze and malformed versioned rows", async () => {
  for (const item of [{type:"choice",options:["a","A"]},{type:"choice",options:["b","c"]},{type:"cloze"}]) {
    expect(() => parseExercise(EXERCISE+JSON.stringify({...item,prompt:"Q",answers:["a"]}))).toThrow();
  }
  expect((await parseMarkdownFlashcards("A.md","## Flashcards\n"+EXERCISE+"{bad")).complete).toBe(false);
});

test("exam excludes ungraded explanations, rejects forged counters and keeps only IDs",()=>{
  const exam = {ids:["recall-0123456789abcdef","recall-0123456789abcdee"],seed:crypto.randomUUID(),index:0,correct:0,objective:0,mistakes:[]};
  const result = advance(advance(exam),false);
  expect(readExam(result)).toMatchObject({index:2,objective:1,correct:0,mistakes:[exam.ids[1]]});
  for (const change of [{correct:1},{index:3},{mistakes:["unknown"]},{response:"secret"}]) expect(readExam({...result,...change})).toBeUndefined();
  expect(()=>advance(result)).toThrow();
});

test("manual insertion round trips CRLF, refuses duplicates and unreachable rows",async()=>{
  const { manualInsertion } = await import("../authoring");
  const original = "## Flashcards\r\nbefore::old\r\n## Body\r\ntext";
  const {newContent} = await manualInsertion("A.md",original,"new::value");
  expect(newContent).toContain("new::value\r\n\r\n## Body");
  await expect(manualInsertion("A.md",original,"before::old")).rejects.toThrow();
  await expect(manualInsertion("A.md","---\nveynrel-recall: vocabulary\n---","new::value")).rejects.toThrow();
});
