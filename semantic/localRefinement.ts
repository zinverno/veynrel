import { MarkdownChunker } from "../chunking/markdownChunker";
import { isCanonicalMarkdownPath, outboundChunkText, reconstructChunks } from "../chunking/reconstructChunks";
import type { IndexDocumentInput } from "../indexing/types";
import type { RefinedSearchUpdate } from "../rerank/types";
import type { SemanticDocumentResult } from "./types";
import type { localCardEncoder } from "./localCardEncoder";

function unit(v: Float32Array, size: number): Float32Array {
  if (!size || size > 8192 || v.length !== size) throw Error();
  const norm = Math.hypot(...v);
  if (!Number.isFinite(norm) || norm <= 1e-12) throw Error();
  return v.map(x => x / norm);
}

/** Manual second pass. Retain the original indexed matches for navigation. */
export function localRefinement(
  encoder: NonNullable<ReturnType<typeof localCardEncoder>>, query: string, original: SemanticDocumentResult[],
  read: (path: string) => Promise<IndexDocumentInput | undefined>, current: () => boolean, signal: AbortSignal,
) {
  let payload: { texts: string[]; ends: number[]; revisions: IndexDocumentInput["isCurrent"][] } | undefined;
  const valid = () => !signal.aborted && current();
  const preview = async () => {
    payload = undefined;
    if (!valid() || original.length < 2 || original.length > 10 || !query || query.length > 4096) throw Error();
    const compact = new MarkdownChunker({ targetChars: 360, maxChars: 570, overlapChars: 72 });
    const texts = [query], ends: number[] = [], revisions: IndexDocumentInput["isCurrent"][] = [];
    for (const { path } of original) {
      if (!valid() || !isCanonicalMarkdownPath(path)) throw Error();
      const doc = await read(path);
      if (!valid() || !doc || doc.path !== path || doc.content.length > 131072) throw Error();
      revisions.push(doc.isCurrent);
      const chunks = reconstructChunks(doc, compact);
      if (!chunks.size || texts.length + chunks.size > 97) throw Error();
      for (const chunk of chunks.values()) {
        const text = outboundChunkText(compact, chunk);
        if (!text || text.length > 4096) throw Error();
        texts.push(text);
      }
      ends.push(texts.length);
    }
    if (revisions.some(check => check?.() === false)) throw Error();
    payload = { texts, ends, revisions };
    return JSON.stringify({ model: encoder.model, input: texts }, null, 2);
  };
  return {
    local: { endpoint: encoder.endpoint, preview },
    async refine(): Promise<RefinedSearchUpdate> {
      const shown = payload;
      payload = undefined;
      if (!shown) throw Error();
      const { texts, ends, revisions } = shown;
      const check = () => {
        if (!valid() || revisions.some(test => test?.() === false)) throw Error();
      };
      const vectors: Float32Array[] = [];
      for (let i = 0; i < texts.length; i += 8) {
        check();
        const batch = texts.slice(i, i + 8);
        const values = await encoder.encode(batch, signal);
        if (values.length !== batch.length) throw Error();
        vectors.push(...values);
      }
      check();
      const q = unit(vectors[0], vectors[0].length);
      const results = original.map((doc, i) => {
        let rerankScore = doc.score;
        for (let j = ends[i - 1] ?? 1; j < ends[i]; j++) {
          const v = unit(vectors[j], q.length);
          rerankScore = Math.max(rerankScore, q.reduce((sum, x, k) => sum + x * v[k], 0));
        }
        return { ...doc, rerankScore };
      }).sort((a, b) => b.rerankScore - a.rerankScore);
      return { results, stage: "reranked", candidates: results.length, evaluated: results.length };
    },
  };
}
