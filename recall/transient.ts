import type { RecallCard } from "./domain/card";
import type { Finding } from "./quality";
import { classifyPair } from "./pairs";

/** No persistent index. A nearest neighbor only earns a place in the review queue. */
export function cardNeighbors(cards: RecallCard[], vectors: Float32Array[]): (index: number) => Finding[] {
  const size = vectors[0]?.length;
  if (cards.length < 2 || cards.length > 256 || cards.length !== vectors.length || !size || size > 8192) throw Error();
  const normalized = vectors.map(v => {
    const norm = Math.hypot(...v);
    if (v.length !== size || !Number.isFinite(norm) || norm <= 1e-12) throw Error();
    return v.map(x => x / norm);
  });
  const closest = normalized.map((v, i) => normalized.map((w, j) => {
    let score = 0;
    for (let k = 0; k < size; k++) score += v[k] * w[k];
    return { j, score };
  }).filter(x => x.j !== i).sort((a, b) => b.score - a.score).slice(0, 8));
  return i => closest[i].map(({j, score}, rank) => {
    const a = cards[i], b = cards[j];
    const kind = classifyPair(a, b);
    // Keep compact sets and close scores together. The full eight remain accessible.
    const priority = cards.length <= 32 || rank < 5 || closest[i][0].score - score <= 0.06;
    return { kind: kind === "unrelated" ? "candidate" : kind, cards: [a, b], priority };
  });
}
