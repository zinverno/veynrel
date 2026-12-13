import type { SemanticDocumentResult } from "./types";

function terms(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(w => w.length >= 2) ?? [];
}

/** Reorder dense hits only. Keep the actual cosine and the source of each match. */
export function hybridRank(query: string, dense: SemanticDocumentResult[]): SemanticDocumentResult[] {
  const words = new Set([...new Set(terms(query))].slice(0, 32));
  if (!words.size || dense.length < 2) return dense;
  const df = new Map<string, number>();
  let total = 0;
  const fields = dense.map((doc, index) => {
    const tokens = terms((doc.matches[0]?.preview ?? "").slice(0, 480));
    const counts = new Map<string, number>();
    for (const word of tokens) {
      if (!words.has(word)) continue;
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
    for (const word of counts.keys()) df.set(word, (df.get(word) ?? 0) + 1);
    total += tokens.length;
    return { doc, length: tokens.length, counts, score: 0, rank: 1 / (11 + index) };
  });
  if (!df.size) return dense;
  const mean = total / fields.length;
  for (const field of fields) {
    for (const [word, count] of field.counts) {
      const idf = Math.log((fields.length + 1) / (df.get(word)! + 0.5));
      field.score += idf * count * 2.2 / (count + 1.2 * (0.25 + 0.75 * field.length / mean));
    }
  }
  const byPath = (a: typeof fields[number], b: typeof fields[number]) =>
    a.doc.path < b.doc.path ? -1 : a.doc.path > b.doc.path ? 1 : 0;
  fields.sort((a, b) => b.score - a.score || byPath(a, b));
  fields.forEach((f, i) => { if (f.score > 0) f.rank += 0.5 / (11 + i); });
  return fields.sort((a, b) => b.rank - a.rank || byPath(a, b)).map(f => f.doc);
}
