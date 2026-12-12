import { hasOnlyKeys, isRecord } from "../../health/domain/validation";
import { createRecallCandidate, isCardText } from "./identity";
import { isRecallLanguage } from "./topics";
import type { RecallCardCandidate } from "./card";

export const WORD = "@veynrel-word-v2 ";
export type Direction = "forward" | "reverse" | "both";
export interface Sense {
  id: string;
  hint: string;
  answers: string[];
  example?: string;
  direction: Direction;
}
export interface Word {
  id: string;
  term: string;
  language: string;
  translationLanguage: string;
  forms?: string[];
  exact: boolean;
  senses: Sense[];
}

export function wordKey(s: string, match: { lang: string; exact: boolean }) {
  const clean = s.normalize("NFC").trim();
  return match.exact ? clean : clean.replace(/\s+/gu, " ").toLocaleLowerCase(match.lang);
}

const id = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/u.test(v);
const text = (v: unknown): v is string => isCardText(v, 500);
function distinct(values: unknown[], lang: string, exact: boolean) {
  return values.length > 0 && values.length <= 8 && values.every(text) &&
    new Set(values.map(value => wordKey(value,{lang,exact}))).size === values.length;
}

/** All properties are explicit. A vocabulary line never changes an existing pair's identity. */
export function readWord(x: unknown): Word {
  if (!isRecord(x) || !hasOnlyKeys(x, ["id","term","forms","language","translationLanguage","exact","senses"]) ||
      !id(x.id) || !text(x.term) || typeof x.exact !== "boolean" ||
      !isRecallLanguage(x.language) || !isRecallLanguage(x.translationLanguage) ||
      (x.forms !== undefined && !Array.isArray(x.forms)) ||
      !Array.isArray(x.senses) || !x.senses.length || x.senses.length > 16) throw Error("Invalid word");
  // A malformed locale must not be discovered for the first time during grading.
  "I".toLocaleLowerCase([x.language,x.translationLanguage]);
  const forms: unknown[] = x.forms ?? [];
  if (!distinct([x.term,...forms],x.language,x.exact)) throw Error("Invalid forms");
  const ids = new Set<string>(), hints = new Set<string>();
  const senses: Sense[] = [];
  for (const sense of x.senses as unknown[]) {
    if (!isRecord(sense) || !hasOnlyKeys(sense, ["id","hint","answers","example","direction"]) ||
        typeof sense.id !== "string" || !id(sense.id) || ids.has(sense.id) || !text(sense.hint) ||
        hints.has(sense.hint.normalize("NFC")) ||
        (sense.example !== undefined && !isCardText(sense.example,1000)) ||
        (sense.direction !== "forward" && sense.direction !== "reverse" && sense.direction !== "both") ||
        !Array.isArray(sense.answers) || !distinct(sense.answers,x.translationLanguage,x.exact)) throw Error("Invalid sense");
    ids.add(sense.id); hints.add(sense.hint.normalize("NFC"));
    senses.push({ id:sense.id, hint:sense.hint, answers:[...sense.answers as string[]],
      example:sense.example, direction:sense.direction });
  }
  return { id:x.id, term:x.term, language:x.language, translationLanguage:x.translationLanguage,
    forms:forms.length ? forms as string[] : undefined,exact:x.exact,senses };
}

function exercise(word: Word, sense: Sense) {
  const reverse = sense.direction === "reverse";
  return { type:"typed" as const, prompt:(reverse ? sense.answers[0] : word.term) + " · " + sense.hint,
    answers:reverse ? [word.term,...(word.forms ?? [])] : sense.answers, example:sense.example,
    match:{ lang:reverse ? word.language : word.translationLanguage, exact:word.exact } };
}

export function wordExercise(card: {question:string;answer:string}) {
  if (!card.question.startsWith(WORD) || !card.answer.startsWith(WORD)) return;
  try {
    const word = readWord(JSON.parse(card.answer.slice(WORD.length)));
    if (word.senses.length === 1 && word.senses[0].direction !== "both") return exercise(word,word.senses[0]);
  } catch { return; }
}

/** Only one sense and direction enters a fingerprint. Reordering siblings or enabling reverse leaves it alone. */
export function wordCards(path: string, word: Word, studyTags: readonly string[]): RecallCardCandidate[] {
  const cards: RecallCardCandidate[] = [];
  for (const sense of word.senses) {
    const directions = sense.direction === "both" ? ["forward","reverse"] as const : [sense.direction];
    for (const direction of directions) {
      const current = { ...sense,direction };
      const prompt = exercise(word,current).prompt;
      const question = WORD + JSON.stringify([word.id,sense.id,prompt]).replace(/:/gu,"\\u003a");
      const answer = WORD + JSON.stringify({ ...word,senses:[current] });
      cards.push(createRecallCandidate({ path,kind:"vocabulary",studyTags,question,answer,
        vocabulary:{ language:word.language,translationLanguage:word.translationLanguage,direction } }));
    }
  }
  return cards;
}
