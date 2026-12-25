import type { RagContext, RagEvidence } from "./types";
import { normalize } from "./strategy";

const literals = (s: string) =>
  normalize(s).match(
    /[\p{L}][\p{L}\d]*(?:[-_:.][\p{L}\d]+)*[-_:.]\d[\p{L}\d_-]*|\d{4}-\d\d-\d\d|[+-]?\d+(?:[.,]\d+)?/gu,
  ) ?? [];

/** A content check, not a verdict on truth. Arithmetic and paraphrases may require review. */
export function inspectEvidence(
  answer: string,
  context: RagContext,
): RagEvidence {
  const sources = new Map(context.sources.map((s) => [s.id, s]));
  const known = new Set<string>(),
    unknown = new Set<string>();
  const missing: string[] = [],
    unsupported: string[] = [];
  let checked = 0;
  // Each line/sentence must support its own literal facts. A citation in a
  // different statement cannot validate an unrelated quotation or number.
  const statements = answer
    // Keep trailing source IDs with the sentence they qualify.
    .replace(/([.!?])((?:[ \t]*\[S\d+\])+)(?=[ \t]+(?![ \t]|\[S\d+\])|$)/gmu, "$2$1")
    .replace(/([.!?])[ \t]+(?![ \t]|\[S\d+\])/gu, "$1\n")
    .split(/\n+/u);
  const indexed = new Map<string, Set<string>>();
  for (const statement of statements) {
    const ids = [...statement.matchAll(/\[(S\d+)\]/gu)].map((m) => m[1]);
    const valid = ids.filter((id) => sources.has(id));
    for (const id of ids) (sources.has(id) ? known : unknown).add(id);
    const plain = statement
      .replace(/\[S\d+\]/gu, "")
      .replace(/^\s*\d+[.)]\s+/u, "")
      .trim();
    if (!plain) continue;
    const values = literals(plain);
    const quotes = [...plain.matchAll(/[«“"]([^»”"\n]+)[»”"]/gu)].map(
      (m) => normalize(m[1]),
    );
    if (!valid.length) {
      if (
        (values.length || quotes.length || /\p{L}.{2,}/u.test(plain)) &&
        !/[:?]$/u.test(plain)
      )
        missing.push(plain.slice(0, 160));
      continue;
    }
    const texts = valid.map((id) => sources.get(id)!.text);
    for (const id of valid)
      if (!indexed.has(id))
        indexed.set(id, new Set(literals(sources.get(id)!.text)));
    if (values.length || quotes.length) checked++;
    if (
      values.some(
        (value) => !valid.some((id) => indexed.get(id)!.has(value)),
      ) ||
      quotes.some((q) => !texts.some((t) => normalize(t).includes(q)))
    )
      unsupported.push(plain.slice(0, 160));
  }
  return Object.freeze({
    known: [...known],
    unknown: [...unknown],
    missing,
    unsupported,
    checked,
  });
}
