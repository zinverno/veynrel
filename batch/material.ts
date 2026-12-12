import { parseYaml } from "obsidian";
import {
  DEFAULT_GENERATION_OPTIONS,
  flashcardSections,
  readDrafts, evidenceLine,
  prepareRecallSource,
  recallRoles,
  serializeRecallInsertion,
} from "../recall/authoring";
import { createRecallCandidate } from "../recall/domain/identity";
import { parseMarkdownFlashcards } from "../recall/parser/markdownFlashcards";
import { ensure } from "./ledger";

/** Only the blank separator created when appending the first section may differ. */
export function verifyMaterial(before: string, after: string) {
  const input = prepareRecallSource(before),
    output = prepareRecallSource(after);
  if (input === output) return;
  const eol = before.includes("\r\n") ? "\r\n" : "\n";
  const separator = /[\r\n]$/u.test(before) ? eol : eol + eol;
  ensure(
    !flashcardSections(before).length &&
      after.startsWith(before + separator + "## Flashcards" + eol) &&
      output === input + separator,
    "source",
  );
}

export async function verifySavedCards(
  path: string,
  content: string,
  ids: readonly string[],
) {
  const extracted = await parseMarkdownFlashcards(
    path,
    content,
    undefined,
    parseYaml,
  );
  ensure(
    extracted.complete &&
      ids.length &&
      ids.every((id) => extracted.cards.some((c) => c.id === id)),
    "output",
  );
}

export async function recallRequest(
  path: string,
  content: string,
  prompt: string,
  supplement: boolean,
) {
  const parsed = await parseMarkdownFlashcards(
    path,
    content,
    undefined,
    parseYaml,
  );
  ensure(parsed.complete, "source");
  const existing = parsed.cards.filter((c) => c.kind === "study");
  const reference = existing
    .map((c) => c.question + "::" + c.answer)
    .join("\n");
  if (supplement)
    ensure(existing.length && reference.length <= 16000, "card-limit");
  const source = prepareRecallSource(content);
  const roles = recallRoles(
    prompt,
    source,
    DEFAULT_GENERATION_OPTIONS,
  );
  if (supplement)
    roles.user +=
      "\n\nExisting cards. Suggest additional questions only:\n" + reference;
  return {
    roles,
    async finish(raw: string) {
      const drafts = await readDrafts(
        raw,
        DEFAULT_GENERATION_OPTIONS.count, source,
      );
      const known = new Set(existing.map((c) => c.id));
      const questions = new Map<string, Set<string>>();
      for (const card of existing) {
        const answers = questions.get(card.question) ?? new Set<string>();
        answers.add(card.answer);
        questions.set(card.question, answers);
      }
      const add: string[] = [],
        ids: string[] = [];
      for (const draft of drafts) {
        const { line } = draft;
        const [question, answer] = line.split("::"),
          c = createRecallCandidate({ path, question, answer });
        if (known.has(c.id)) continue;
        if (
          supplement &&
          questions.has(c.question) &&
          !questions.get(c.question)!.has(c.answer)
        )
          throw Error("question-conflict");
        questions.set(c.question, new Set([c.answer]));
        known.add(c.id);
        add.push(evidenceLine(draft, line, content.includes("\r\n") ? "\r\n" : "\n"));
        ids.push(c.id);
      }
      if (!add.length) return { text: content, cards: ids };
      const text = serializeRecallInsertion(content, add, "").newContent;
      verifyMaterial(content, text);
      const after = await parseMarkdownFlashcards(
        path,
        text,
        undefined,
        parseYaml,
      );
      ensure(
        after.complete &&
          ids.every((id) => after.cards.some((c) => c.id === id)),
        "output",
      );
      return { text, cards: ids };
    },
  };
}
