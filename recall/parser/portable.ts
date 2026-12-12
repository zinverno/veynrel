import { hasOnlyKeys, isRecord } from "../../health/domain/validation";
import { type RecallCardCandidate } from "../domain/card";
import { EXERCISE, exerciseLine, parseExercise } from "../domain/exercise";
import { createRecallCandidate, isCardText } from "../domain/identity";
import { isStudyTag, studyTags, type VocabularyMetadata } from "../domain/topics";
import { WORD, readWord, wordCards } from "../domain/word";

export const PORTABLE = "@veynrel-import-v1 ";
export const WORD_TAG = "flashcards/languages";
export interface RecordData {
  type: "word" | "pair" | "exercise";
  value: unknown;
  tags: readonly string[];
}

/** Structured source, separate from free Markdown. It contains no path, schedule or store ID. */
export function materialize(path:string, input:unknown): RecallCardCandidate[] {
  if (!isRecord(input) || !hasOnlyKeys(input,["type","value","tags"]) ||
      !Array.isArray(input.tags) || input.tags.length > 20 || !input.tags.every(isStudyTag) ||
      studyTags(input.tags).length !== input.tags.length) throw Error("Invalid portable tags");
  const tags = input.tags;
  const x = input.value;
  if (input.type === "word") return wordCards(path,readWord(x),tags);
  if (input.type === "exercise") {
    const item = parseExercise(EXERCISE + JSON.stringify(x));
    return [createRecallCandidate({ path,studyTags:tags,
      question:EXERCISE + JSON.stringify(item.prompt).replace(/:/gu,"\\u003a"),answer:exerciseLine(item) })];
  }
  if (input.type !== "pair" || !isRecord(x) || !hasOnlyKeys(x,["front","back","vocabulary"]) ||
      !isCardText(x.front,2000) || !isCardText(x.back,8000) ||
      x.front.startsWith(WORD) || x.front.startsWith(EXERCISE) ||
      (x.vocabulary !== undefined && !isRecord(x.vocabulary))) throw Error("Invalid portable pair");
  return [createRecallCandidate({ path,studyTags:tags,question:x.front,answer:x.back,
    kind:x.vocabulary === undefined ? "study" : "vocabulary",vocabulary:x.vocabulary as VocabularyMetadata | undefined })];
}

export function asRecord(card: RecallCardCandidate): RecordData {
  const tags = card.studyTags;
  if (card.question.startsWith(WORD)) return { type:"word",tags,value:readWord(JSON.parse(card.answer.slice(WORD.length))) };
  if (card.question.startsWith(EXERCISE)) return { type:"exercise",tags,value:parseExercise(card.answer) };
  return { type:"pair",tags,value:{front:card.question,back:card.answer,vocabulary:card.vocabulary} };
}

// Keep Markdown delimiters inert even when the new note is opened outside Recall.
export function sourceLine(data: RecordData) {
  const useWord = data.type === "word" && data.tags.length === 1 && data.tags[0] === WORD_TAG;
  const json = JSON.stringify(useWord ? data.value : data);
  let result = useWord ? WORD : PORTABLE, inString = false;
  for (let i=0;i<json.length;i++) {
    const c = json[i];
    if (c === "\\") { result += c + json[++i]; continue; }
    if (c === '"') inString = !inString;
    result += inString && /[<>!\[\](){`}%#:$|]/u.test(c) ? "\\u" + json.charCodeAt(i).toString(16).padStart(4,"0") : c;
  }
  return result;
}
