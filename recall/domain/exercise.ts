import { hasOnlyKeys, isRecord } from "../../health/domain/validation";
import { stableHash } from "../../utils/stableHash";
import { WORD, wordExercise, wordKey } from "./word";
import { isCardText } from "./identity";

export const EXERCISE = "@veynrel-card-v1 ";
export interface Exercise {
  type: "typed" | "cloze" | "choice" | "practice";
  prompt: string;
  answers: string[];
  options?: string[];
  example?: string;
  /** Derived only from directional vocabulary. Not accepted on a v1 source exercise. */
  match?: { lang: string; exact: boolean };
}

export const answerKey = (text: string) => text.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
export function parseExercise(line: string): Exercise {
  if (!line.startsWith(EXERCISE) || line.length > 8000) throw Error("Invalid exercise");
  const x: unknown = JSON.parse(line.slice(EXERCISE.length));
  const alternatives = (values: unknown): values is string[] => Array.isArray(values) && values.length > 0 &&
    values.length <= 8 && values.every(v => isCardText(v,1000)) && new Set(values.map(answerKey)).size === values.length;
  if (!isRecord(x) || !hasOnlyKeys(x, ["type","prompt","answers","options","example"]) ||
      !isCardText(x.prompt,1500) || !alternatives(x.answers) ||
      (x.example !== undefined && !isCardText(x.example,1000)) ||
      !["typed","cloze","practice","choice"].some(t => t === x.type) ||
      (x.type === "cloze" && x.prompt.split("[…]").length !== 2) ||
      (x.type === "choice" ? !alternatives(x.options) || x.options.length < 2 || x.answers.length !== 1 ||
        !x.options.includes(x.answers[0]) : x.options !== undefined)) throw Error("Invalid exercise");
  return x as unknown as Exercise;
}

export function exerciseLine(e: Exercise) {
  const line = EXERCISE + JSON.stringify({ type:e.type, prompt:e.prompt, answers:e.answers, options:e.options, example:e.example })
    .replace(/</gu, "\\u003c");
  parseExercise(line);
  return line;
}

/** Keep the portable record on the answer side. Only an explicit pair of markers opts in. */
export function exerciseOf(card: {question:string;answer:string}): Exercise | undefined {
  if (card.question.startsWith(WORD)) return wordExercise(card);
  if (!card.question.startsWith(EXERCISE) || !card.answer.startsWith(EXERCISE)) return;
  try { return parseExercise(card.answer); } catch { return; }
}

export function matchesAnswer(item: Exercise, response: string): boolean {
  const key = (s: string) => item.match ? wordKey(s,item.match) : answerKey(s);
  const expected = key(response);
  return item.answers.some(v => key(v) === expected);
}

export function orderedChoices(options: string[], seed: string) {
  return [...options].sort((a,b) => stableHash(seed+a).localeCompare(stableHash(seed+b)));
}
