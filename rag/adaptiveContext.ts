import {
  isCanonicalMarkdownPath,
  outboundChunkText,
  reconstructChunks,
} from "../chunking/reconstructChunks";
import type { ChunkingStrategy, NoteChunk } from "../chunking/types";
import type { MarkdownDocumentSource } from "../indexing/types";
import type { SemanticSearchService } from "../semantic/semanticSearchService";
import type { VectorChunkMetadata, VectorStore } from "../vectorStore/types";
import { RagInsufficientContextError, RagScopeError } from "./errors";
import {
  connect,
  entities,
  indexPassages,
  normalize,
  routeQuestion,
  selectPassages,
  terms,
} from "./strategy";
import type { LocalGraph, Page, Passage, Selection } from "./strategy";
import type { RagContext, RagRetrieval, RagRoute, RagSource } from "./types";

const timerHost = typeof window === "undefined" ? { setTimeout, clearTimeout } : window;

export interface AdaptiveDependencies {
  vectorStore: Pick<VectorStore, "getStats" | "listMetadata">;
  searchService: Pick<SemanticSearchService, "search">;
  source: MarkdownDocumentSource;
  chunker: ChunkingStrategy;
}

const limits = {
  lookup: { documents: 8, chunks: 2, content: 12000, wire: 16000 },
  compare: { documents: 20, chunks: 2, content: 22000, wire: 30000 },
  links: { documents: 32, chunks: 2, content: 32000, wire: 42000 },
  overview: { documents: 48, chunks: 2, content: 48000, wire: 62000 },
} as const;
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const length = (text: string) => Array.from(text).length;

export function stopIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
}

function sourceOf(p: Passage, index: number, score: number): RagSource {
  const c = p.chunk;
  return Object.freeze({
    id: "S" + (index + 1),
    path: c.path,
    chunkId: c.id,
    contentHash: c.contentHash,
    source: Object.freeze({ ...c.source }),
    headingPath: Object.freeze([...c.headingPath]),
    score,
    text: p.text,
  });
}

function matches(c: NoteChunk, m: VectorChunkMetadata | undefined) {
  return (
    !!m &&
    m.id === c.id &&
    m.path === c.path &&
    c.contentHash === m.contentHash &&
    m.ordinal === c.ordinal &&
    m.headingPath.length === c.headingPath.length &&
    m.headingPath.every((heading, i) => heading === c.headingPath[i]) &&
    m.source.startOffset === c.source.startOffset &&
    m.source.endOffset === c.source.endOffset &&
    m.source.startLine === c.source.startLine &&
    m.source.endLine === c.source.endLine
  );
}

function pack(route: RagRoute, selection: Selection) {
  const budget = limits[route];
  const sources: RagSource[] = [];
  const selected = new Map<string, number>(),
    texts = new Set<string>();
  let used = 0,
    wire = 0;
  let truncated = false;
  for (let round = 0; round < budget.chunks; round++) {
    for (const { p, score } of selection.ordered) {
      const path = p.chunk.path;
      const count = selected.get(path) ?? 0;
      if (count !== round || texts.has(p.text)) continue;
      if (count === 0 && selected.size >= budget.documents) {
        truncated = true;
        continue;
      }
      const n = length(p.text);
      const item = sourceOf(p, sources.length, score);
      const envelope =
        length(
          JSON.stringify({
            id: item.id,
            path,
            headingPath: item.headingPath,
            source: item.source,
            content: item.text,
          }),
        ) + 1;
      if (used + n > budget.content || wire + envelope > budget.wire) {
        truncated = true;
        continue;
      }
      used += n;
      wire += envelope;
      selected.set(path, count + 1);
      texts.add(p.text);
      sources.push(item);
    }
  }
  if (selection.ordered.some(({ p }) => !texts.has(p.text))) truncated = true;
  return { sources, usedCodePoints: used, truncated };
}

function corpus(graph: LocalGraph) {
  const sources: RagSource[] = [];
  let used = 0;
  // Include only reconstructed, outbound-eligible passages. No raw front matter,
  // stored previews, attachment data or document text beyond eligible chunks.
  for (const page of graph.pages.values()) {
    const ps = page.passages,
      first = ps[0],
      last = ps[ps.length - 1];
    if (!first || !last) throw new RagScopeError("changed");
    const text = ps.map((p) => p.text).join("\n\n");
    used += length(text);
    if (used > 9_000_000) throw new RagScopeError("size");
    const item = sourceOf(first, sources.length, 1);
    sources.push(
      Object.freeze({
        ...item,
        text,
        headingPath: Object.freeze([]),
        source: Object.freeze({
          ...item.source,
          endLine: last.chunk.source.endLine,
          endOffset: last.chunk.source.endOffset,
        }),
      }),
    );
  }
  return { sources, usedCodePoints: used, truncated: false };
}

function allowed(p: string, options: RagRetrieval) {
  return (
    isCanonicalMarkdownPath(p) &&
    !p.split("/").some((part) => part.startsWith(".")) &&
    options.allowed(p)
  );
}

function check(
  options: RagRetrieval,
  generation: number,
  d: AdaptiveDependencies,
) {
  stopIfCancelled(options.signal);
  if (!options.current() || generation !== d.vectorStore.getStats().generation)
    throw new RagScopeError("changed");
}

interface Snapshot {
  sourceRevision?: number;
  generation: number;
  graph: LocalGraph;
  paths: string[];
  expires: number;
}

/** One bounded, disposable, memory-only view per runtime. No indexing at plugin load. */
export class AdaptiveContext {
  private snapshot?: Snapshot;
  private timer?: ReturnType<typeof setTimeout>;
  private invalidate() {
    if (this.timer) timerHost.clearTimeout(this.timer);
    this.snapshot = undefined;
    this.timer = undefined;
  }
  clear() {
    this.invalidate();
  }

  async build(
    question: string,
    options: RagRetrieval,
    d: AdaptiveDependencies,
  ): Promise<RagContext> {
    const generation = d.vectorStore.getStats().generation;
    const valid = () => check(options, generation, d);
    valid();
    const full = options.mode === "research";
    const route = routeQuestion(question);
    const deep = full || route !== "lookup" || options.deeper === true;
    const hit = full
      ? []
      : await d.searchService.search(question, {
          limit: deep ? 100 : 32,
          matchesPerDocument: 3,
          isCurrent: () => !options.signal?.aborted && options.current(),
        });
    valid();
    const excluded = new Set<string>();
    const metadata = new Map<string, VectorChunkMetadata[]>();
    for (const m of d.vectorStore.listMetadata()) {
      if (!allowed(m.path, options)) {
        if (full) excluded.add(m.path);
        continue;
      }
      let list = metadata.get(m.path);
      if (!list) metadata.set(m.path, (list = []));
      list.push(m);
    }
    const indexed = [...metadata.keys()].sort(compare);
    const reuse =
      deep &&
      !full &&
      this.snapshot &&
      this.snapshot.generation === generation &&
      this.snapshot.sourceRevision === options.sourceRevision &&
      this.snapshot.expires > Date.now() &&
      this.snapshot.paths.length === indexed.length &&
      this.snapshot.paths.every(
        (p, i) =>
          p === indexed[i] && this.snapshot?.graph.pages.get(p)?.current(),
      );
    let graph: LocalGraph;
    let incomplete = false;
    if (reuse && this.snapshot) graph = this.snapshot.graph;
    else {
      if (deep) this.invalidate();
      let paths = indexed;
      if (!deep || (indexed.length > 12000 && !full)) {
        const words = terms(question);
        const anchors = entities(question);
        const lexical = indexed
          .map((path) => {
            const normalized = normalize(
              [
                path,
                ...metadata
                  .get(path)!
                  .slice(0, 8)
                  .map(
                    (x) => x.headingPath.join(" ") + " " + (x.preview ?? ""),
                  ),
              ].join(" "),
            );
            const exact = new Set(entities(normalized));
            return {
              path,
              score:
                anchors.reduce(
                  (n, k) => n + (exact.has(k) ? 5 : 0),
                  0,
                ) +
                words.reduce((v, k) => v + Number(normalized.includes(k)), 0),
            };
          })
          .filter((x) => x.score)
          .sort((a, b) => b.score - a.score || compare(a.path, b.path))
          .slice(0, deep ? 128 : 32);
        paths = [
          ...new Set([
            ...hit.map((h) => h.path),
            ...lexical.map((v) => v.path),
          ]),
        ].filter((p) => metadata.has(p));
        incomplete = deep;
      }
      if (full && paths.length > 12000) throw new RagScopeError("size");
      const pages = new Map<string, Page>();
      let units = 0;
      options.progress?.(0, paths.length);
      for (let pos = 0; pos < paths.length; pos += 32) {
        valid();
        const batch = paths
          .slice(pos, pos + 32)
          .filter((p) => allowed(p, options));
        const selection = await d.source.readPaths(batch);
        valid();
        for (const doc of selection.documents) {
          if (
            !batch.includes(doc.path) ||
            !allowed(doc.path, options) ||
            doc.isCurrent?.() === false
          )
            continue;
          if (
            doc.content.length > 1_000_000 ||
            units + doc.content.length > 24_000_000
          ) {
            if (full) throw new RagScopeError("size");
            incomplete = true;
            continue;
          }
          units += doc.content.length;
          const expected = metadata.get(doc.path)!;
          const map = new Map(expected.map((x) => [x.id, x]));
          const chunks = [...reconstructChunks(doc, d.chunker).values()];
          if (
            !chunks.length ||
            chunks.length !== expected.length ||
            !chunks.every((c) => matches(c, map.get(c.id)))
          )
            continue;
          const passages: Passage[] = [];
          for (const chunk of chunks) {
            const text = outboundChunkText(d.chunker, chunk);
            if (!text) break;
            passages.push({
              chunk,
              text,
              normalized: normalize(text),
              keys: entities(text),
            });
          }
          if (passages.length !== chunks.length) continue;
          pages.set(doc.path, {
            path: doc.path,
            passages,
            verifyCurrent: doc.verifyCurrent,
            current: doc.isCurrent ?? (() => true),
          });
        }
        options.progress?.(Math.min(pos + 32, paths.length), paths.length);
        if (pos + 32 < paths.length)
          await new Promise<void>((finish) => timerHost.setTimeout(finish, 0));
      }
      valid();
      if (pages.size !== paths.length) {
        if (full) throw new RagScopeError("changed");
        incomplete = true;
      }
      graph = indexPassages(pages);
      if (deep && !full && !incomplete && options.links) {
        const links = options.links();
        for (const path of pages.keys())
          for (const other of Object.keys(links[path] ?? {}))
            connect(graph, path, other);
      }
      if (deep && !full && !incomplete && pages.size) {
        this.snapshot = {
          sourceRevision: options.sourceRevision,
          graph,
          generation,
          paths: indexed,
          expires: Date.now() + 60_000,
        };
        this.timer = timerHost.setTimeout(() => this.invalidate(), 60_000);
      }
    }
    const effective = options.deeper && route === "lookup" ? "links" : route;
    const selection = full
      ? undefined
      : selectPassages(question, effective, hit, graph);
    const packed = selection ? pack(effective, selection) : corpus(graph);
    if (!packed.sources.length) throw new RagInsufficientContextError();
    const pages = [...new Set(packed.sources.map((z) => z.path))].map(
      (p) => graph.pages.get(p)!,
    );
    // Keep callbacks only for the selected documents. The search barrier must be
    // released before displaying consent or waiting for the generator.
    const assertCurrent = () => {
      valid();
      if (full && [...excluded].some((path) => allowed(path, options)))
        throw new RagScopeError("changed");
      if (!pages.every((page) => page.current() && allowed(page.path, options)))
        throw new RagScopeError("changed");
    };
    const revalidate = async () => {
      assertCurrent();
      for (const page of pages) {
        stopIfCancelled(options.signal);
        if (page.verifyCurrent && !(await page.verifyCurrent())) {
          this.invalidate();
          throw new RagScopeError("changed");
        }
      }
      assertCurrent();
    };
    assertCurrent();
    return Object.freeze({
      revalidate,
      sources: Object.freeze(packed.sources),
      usedCodePoints: packed.usedCodePoints,
      assertCurrent,
      trace: Object.freeze({
        route: full ? "research" : effective,
        documents: pages.length,
        graphHops: selection?.graphHops ?? 0,
        entityHops: selection?.entityHops ?? 0,
        limited: incomplete || packed.truncated,
        weak: !!selection?.weak || incomplete,
      }),
    });
  }
}
