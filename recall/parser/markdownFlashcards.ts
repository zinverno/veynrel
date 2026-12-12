import { EXERCISE, exerciseLine, parseExercise } from "../domain/exercise";
import { WORD, readWord, wordCards } from "../domain/word";
import { PORTABLE, WORD_TAG, materialize } from "./portable";
import { commentContinues } from "./markdownSyntax";
import { vocabularySettings } from "./vocabulary";
import { isStudyTag, studyTags } from "../domain/topics";
import { MAX_ANSWER_LENGTH, MAX_NOTE_LENGTH, MAX_QUESTION_LENGTH, MAX_RECALL_CARDS } from "../domain/card";
import type { RecallCardCandidate, RecallExtraction } from "../domain/card";
import { createRecallCandidate, isRecallPath, normalizeCardText } from "../domain/identity";
import { recallCheckpoint, throwIfAborted } from "../cancellation";
import { RecallDiagnostics } from "../diagnostics";

/** Generated ATX Flashcards sections only; this is deliberately not a general Markdown parser. */
export async function parseMarkdownFlashcards(path: string, content: string, signal?: AbortSignal, parseYaml?: (yaml: string) => unknown): Promise<RecallExtraction> {
  throwIfAborted(signal);
  const diagnostics = new RecallDiagnostics();
  const cards = new Map<string, RecallCardCandidate>();
  const wordIds = new Set<string>();
  let complete = true;
  const result = (): RecallExtraction => Object.freeze({ cards: Object.freeze([...cards.values()]), complete, ...diagnostics.result() });
  if (!isRecallPath(path) || typeof content !== "string") {
    complete = false; diagnostics.add("invalid-note"); return result();
  }
  if (content.length > MAX_NOTE_LENGTH) {
    complete = false; diagnostics.add("oversized-note", path); return result();
  }
  let vocabulary: Awaited<ReturnType<typeof vocabularySettings>>;
  try { vocabulary = vocabularySettings(content, parseYaml); }
  catch { complete = false; diagnostics.add("invalid-vocabulary", path); }
  let kind: "study" | "vocabulary" = "study";
  let vocabularySectionSeen = false;
  const lines = content.replace(/\r\n?/gu, "\n").replace(/^\uFEFF/u, "").split("\n");
  let frontmatter = /^---[ \t]*$/u.test(lines[0]);
  let sectionLevel: number | undefined;
  let fence: { character: string; length: number } | undefined;
  let comment = false;
  for (let index = 0; index < lines.length; index++) {
    await recallCheckpoint(signal, index + 1);
    const line = lines[index];
    if (frontmatter) {
      if (index > 0 && /^(?:---|\.\.\.)[ \t]*$/u.test(line)) frontmatter = false;
      continue;
    }
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence.character && marker[1].length >= fence.length && !marker[2].trim()) fence = undefined;
      continue;
    }
    // Ignore comment lines without interpreting hidden headings/card syntax.
    if (comment || line.includes("<!--")) {
      comment = commentContinues(line, comment);
      continue;
    }
    if (marker && (marker[1][0] !== "`" || !marker[2].includes("`"))) {
      fence = { character: marker[1][0], length: marker[1].length }; continue;
    }
    const heading = /^ {0,3}(#{1,6})(?:[ \t]+(.*)|[ \t]*)$/u.exec(line);
    if (heading) {
      const level = heading[1].length;
      const title = (heading[2] ?? "").replace(/[ \t]+#+[ \t]*$/u, "").trim();
      if (sectionLevel !== undefined && level <= sectionLevel) sectionLevel = undefined;
      if (sectionLevel === undefined && (title === "Flashcards" || (title === "Vocabulary" && vocabulary))) {
        sectionLevel = level; kind = title === "Vocabulary" ? "vocabulary" : "study";
        if (kind === "vocabulary") vocabularySectionSeen = true;
      }
      continue;
    }
    // Setext headings can terminate an ATX section too. Never consume their title as a card.
    const underline = index + 1 < lines.length ? /^ {0,3}(=+|-+)[ \t]*$/u.exec(lines[index + 1]) : null;
    if (line.trim() && underline) {
      const level = underline[1][0] === "=" ? 1 : 2;
      if (sectionLevel !== undefined && level <= sectionLevel) sectionLevel = undefined;
      index++; continue;
    }
    if (sectionLevel === undefined || !line.trim() || line.trim() === "#flashcards" || /^(?: {4}|\t)/u.test(line)) continue;
    if (line.startsWith(WORD + "{") || (kind === "study" && line.startsWith(PORTABLE + "{"))) {
      try {
        const word = line.startsWith(WORD) ? readWord(JSON.parse(line.slice(WORD.length))) : undefined;
        const dictionary = kind === "vocabulary" ? vocabulary : undefined;
        if (word && dictionary && (dictionary.language !== word.language || dictionary.translationLanguage !== word.translationLanguage)) throw Error();
        const built = word ? wordCards(path,word,dictionary?.studyTags ?? [WORD_TAG]) : materialize(path,JSON.parse(line.slice(PORTABLE.length)));
        if (cards.size + built.length > MAX_RECALL_CARDS) {
          complete = false; diagnostics.add("card-limit",path); break;
        }
        const keys = built.filter(c => c.question.startsWith(WORD)).map(c => {
          const entry = readWord(JSON.parse(c.answer.slice(WORD.length)));
          return JSON.stringify([entry.id,entry.senses[0].id,c.vocabulary?.direction]);
        });
        if (keys.some(key => wordIds.has(key)) || built.some(c => cards.has(c.fingerprint))) {
          complete = false; diagnostics.add("duplicate-card",path,index+1); continue;
        }
        for (const key of keys) wordIds.add(key);
        for (const candidate of built) cards.set(candidate.fingerprint,candidate);
      } catch { complete = false; diagnostics.add("malformed-card",path,index+1); }
      continue;
    }
    let portable: string | undefined;
    if (kind === "study" && line.startsWith(EXERCISE)) {
      try {
        const item = parseExercise(line);
        portable = EXERCISE + JSON.stringify(item.prompt).replace(/:/gu, "\\u003a") + "::" + exerciseLine(item);
      } catch { complete = false; diagnostics.add("malformed-card", path, index + 1); continue; }
    }
    const cardLine = portable ?? line;
    const separator = cardLine.indexOf("::");
    if (separator === -1) {
      if (kind === "vocabulary") { complete = false; diagnostics.add("malformed-card", path, index + 1); }
      continue;
    }
    let question = normalizeCardText(cardLine.slice(0, separator));
    const tags: string[] = [];
    if (kind === "study") {
      while (question.startsWith("#")) {
        const tag = /^(#[^\s]+)\s+(.+)$/u.exec(question);
        if (!tag || !isStudyTag(tag[1].slice(1))) break;
        tags.push(tag[1].slice(1)); question = tag[2];
      }
    }
    const answer = normalizeCardText(cardLine.slice(separator + 2));
    if (question.length > MAX_QUESTION_LENGTH || answer.length > MAX_ANSWER_LENGTH) {
      complete = false; diagnostics.add("oversized-card", path, index + 1); continue;
    }
    const directions = kind === "vocabulary" && vocabulary?.direction === "both" ? ["forward", "reverse"] as const :
      [vocabulary?.direction === "reverse" ? "reverse" : "forward"] as const;
    for (const direction of directions) {
      let candidate: RecallCardCandidate;
      try {
        candidate = createRecallCandidate({ path, question: direction === "reverse" && kind === "vocabulary" ? answer : question,
          answer: direction === "reverse" && kind === "vocabulary" ? question : answer, kind,
          studyTags: kind === "vocabulary" ? vocabulary!.studyTags : studyTags(tags),
          ...(kind === "vocabulary" ? { vocabulary: { language: vocabulary!.language, translationLanguage: vocabulary!.translationLanguage, direction } } : {}) });
      } catch { complete = false; diagnostics.add("malformed-card", path, index + 1); continue; }
      const duplicate = cards.get(candidate.fingerprint);
      if (duplicate) {
        diagnostics.add("duplicate-card", path, index + 1);
        try { cards.set(candidate.fingerprint, createRecallCandidate({ ...duplicate, studyTags: studyTags([...duplicate.studyTags, ...candidate.studyTags]) })); }
        catch { complete = false; diagnostics.add("malformed-card", path, index + 1); }
        continue;
      }
      if (cards.size === MAX_RECALL_CARDS) { complete = false; diagnostics.add("card-limit", path); break; }
      cards.set(candidate.fingerprint, candidate);
    }
  }
  if (vocabulary && !vocabularySectionSeen) { complete = false; diagnostics.add("invalid-vocabulary", path); }
  if (frontmatter) { complete = false; diagnostics.add("unclosed-frontmatter", path); }
  if (fence) { complete = false; diagnostics.add("unclosed-fence", path); }
  if (comment) { complete = false; diagnostics.add("unclosed-comment", path); }
  throwIfAborted(signal);
  return result();
}
