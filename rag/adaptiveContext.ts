import {
  isCanonicalMarkdownPath,
  outboundChunkText,
  reconstructChunks,
} from "../chunking/reconstructChunks";
import type { ChunkingStrategy, NoteChunk } from "../chunking/types";
import type { MarkdownDocumentSource } from "../indexing/types";
import type { SemanticSearchService } from "../semantic/semanticSearchService";
import type { VectorChunkMetadata, VectorStore } from "../vectorStore/types";
import { support, multipleDetails } from "./coverage";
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

function sourceCost(item: RagSource): number {
  return length(JSON.stringify({ id: item.id, path: item.path, headingPath: item.headingPath,
    source: item.source, content: item.text })) + 1;
}

function pack(route: RagRoute, selection: Selection, question: string, manual = false) {
  const budget = limits[route];
  // A scoped list with a single exact code still scans every note. Retain all
  // direct records plus at least one lookup window, not arbitrary low scores.
  const keys = route === "overview" && !manual ? entities(question) : [];
  const compact = keys.length === 1 && /\d/u.test(keys[0]) &&
    /\b(?:list|show|give) (?:all|each|every)\b|перечисл/u.test(normalize(question));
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
      if (compact && sources.length >= limits.lookup.documents && !p.keys.includes(keys[0])) {
        truncated = true;
        continue;
      }
      if (count === 0 && selected.size >= budget.documents) {
        truncated = true;
        continue;
      }
      const n = length(p.text);
      const item = sourceOf(p, sources.length, score);
      const envelope = sourceCost(item);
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
  // Reorder only already budgeted sources. The moved range may be the
  // second piece of the very same note. S1..Sn stay in presentation order.
  if (route === "lookup" && sources.length > 6 && multipleDetails(question)) {
    const other = sources.findIndex((s, i) => i >= 6 &&
      sources.slice(0, 3).some(first => first.path === s.path));
    if (other >= 6) {
      const [pair] = sources.splice(other, 1);
      sources.splice(5, 0, pair);
      for (let i = 5; i <= other; i++)
        sources[i] = Object.freeze({ ...sources[i], id: "S" + (i + 1) });
    }
  }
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

interface Snapshot {
  validity: { revoked: boolean };
  sourceRevision?: number;
  generation: number;
  graph: LocalGraph;
  paths: string[];
  expires: number;
}

/** One bounded, disposable, memory-only view per runtime. No indexing at plugin load. */
export class AdaptiveContext {
  private epoch = 0;
  private snapshot?: Snapshot;
  private timer?: ReturnType<typeof setTimeout>;
  private invalidate() {
    if (this.timer) timerHost.clearTimeout(this.timer);
    this.snapshot = undefined;
    this.timer = undefined;
  }
  clear() {
    // Unlike ordinary TTL eviction, a scope change also invalidates pending reads.
    this.epoch++;
    this.invalidate();
  }

  async build(
    question: string,
    options: RagRetrieval,
    d: AdaptiveDependencies,
  ): Promise<RagContext> {
    const generation = d.vectorStore.getStats().generation;
    const epoch = this.epoch;
    // Share only a revocation marker, never the graph. Answers for a rejected
    // snapshot stay invalid after access is restored, even without a vault event.
    let validity = { revoked: false };
    const changed = (): never => {
      validity.revoked = true;
      if (this.snapshot?.validity === validity) this.invalidate();
      throw new RagScopeError("changed");
    };
    const valid = () => {
      stopIfCancelled(options.signal);
      if (validity.revoked || this.epoch !== epoch || !options.current() ||
          generation !== d.vectorStore.getStats().generation)
        changed();
    };
    valid();
    const full = options.mode === "research";
    const route = routeQuestion(question);
    const mayExpand = !full && route === "lookup" && !options.deeper;
    const deep = full || route !== "lookup" || options.deeper === true;
    const hit = full
      ? []
      : await d.searchService.search(question, {
          // One query embedding even if more evidence is needed.
          limit: deep || multipleDetails(question) ? 100 : 32,
          matchesPerDocument: 3,
          isCurrent: () => this.epoch === epoch && !options.signal?.aborted && options.current(),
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
    if (reuse && this.snapshot) {
      graph = this.snapshot.graph;
      validity = this.snapshot.validity;
    } else {
      if (deep || this.snapshot?.paths.some(path => !metadata.has(path))) this.invalidate();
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
        valid();
        if (indexed.some(p => !allowed(p, options))) changed();
        this.invalidate();
        this.snapshot = {
          validity,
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
    let selection = full ? undefined : selectPassages(question, effective, hit, graph);
    let packed = selection ? pack(effective, selection, question, options.deeper) : corpus(graph);
    let assessment = full ? {} : support(question, route, packed.sources);
    let expansion: "bridge" | "gap" | undefined;

    if (mayExpand && selection && !incomplete) {
      const names = entities(question);
      // Expand only from an anchored result or a shared, low-degree key.
      const leads = packed.sources.slice(0, 4).map(s => entities(s.text));
      const bridges = new Set<string>();
      if (multipleDetails(question)) {
        for (const keys of leads) {
          if (names.length && !keys.some(key => names.includes(key))) continue;
          for (const key of keys) {
            const size = graph.names.get(key)?.size ?? 0;
            if (size < 2 || size > 8 || names.includes(key) || !/\d/u.test(key)) continue;
            if (names.length || leads.filter(row => row.includes(key)).length > 1)
              bridges.add(key);
          }
        }
      }
      const bridge = bridges.size > 0;
      if (assessment.gap || selection.weak || bridge) {
        valid();
        const links = options.links?.();
        if (links) {
          for (const path of graph.pages.keys())
            for (const other of Object.keys(links[path] ?? {})) connect(graph, path, other);
        }
        // Exactly one bounded, local rerank over the already approved material.
        // Never replace a direct source with a speculative neighbor.
        const wider = selectPassages(question, "links", hit, graph);
        const directIds = new Set(packed.sources.map(s => s.chunkId));
        const linked = new Set(leads.filter(keys => keys.some(k => bridges.has(k))).flat());
        const extra = wider.ordered.filter(x => x.via !== "rank" && !directIds.has(x.p.chunk.id) &&
          (!bridge || x.p.keys.some(k => linked.has(k) && !names.includes(k) && /\d/u.test(k))));
        if (extra.length) {
          const candidate = pack("links", wider, question);
          const supported = new Set(extra.map(x => x.p.chunk.id));
          const tail = candidate.sources.filter(s => supported.has(s.chunkId)).slice(0, 8);
          const sources = [...packed.sources];
          // IDs and wire length must be computed after the final ordering.
          let used = packed.usedCodePoints;
          let wire = sources.reduce((n, s) => n + sourceCost(s), 0);
          const seen = new Set(sources.map(s => s.text));
          const counts = new Map<string, number>();
          for (const s of sources) counts.set(s.path, (counts.get(s.path) ?? 0) + 1);
          for (const s of tail) {
            const item = Object.freeze({ ...s, id: "S" + (sources.length + 1) });
            const n = length(s.text);
            const wireCost = sourceCost(item);
            if (seen.has(s.text) || (counts.get(s.path) ?? 0) >= limits.links.chunks ||
                (!counts.has(s.path) && counts.size >= limits.links.documents) ||
                used + n > limits.links.content || wire + wireCost > limits.links.wire) continue;
            seen.add(s.text);
            counts.set(s.path, (counts.get(s.path) ?? 0) + 1);
            sources.push(item);
            used += n;
            wire += wireCost;
          }
          if (bridge && packed.sources.length >= 6 && sources.length > packed.sources.length) {
            const [neighbor] = sources.splice(packed.sources.length, 1);
            sources.splice(5, 0, neighbor);
            for (let i = 5; i <= packed.sources.length; i++)
              sources[i] = Object.freeze({ ...sources[i], id: "S" + (i + 1) });
          }
          const next = support(question, route, sources);
          if (sources.length > packed.sources.length && (bridge || (assessment.gap && !next.gap))) {
            const kept = extra.filter(x => sources.some(s => s.chunkId === x.p.chunk.id));
            packed = { sources, usedCodePoints: used, truncated: true };
            assessment = next;
            selection = {
              ...selection,
              entityHops: kept.filter(x => x.via === "entity").length,
              graphHops: kept.filter(x => x.via === "link").length,
            };
            expansion = bridge ? "bridge" : "gap";
          }
        }
      }
    }
    if (!packed.sources.length) throw new RagInsufficientContextError();
    const pages = [...new Set(packed.sources.map((z) => z.path))].map(
      (p) => graph.pages.get(p)!,
    );
    // Keep callbacks only for the selected documents. The search barrier must be
    // released before displaying consent or waiting for the generator.
    const assertCurrent = () => {
      valid();
      if (full && [...excluded].some((path) => allowed(path, options)))
        changed();
      if (!pages.every((page) => page.current() && allowed(page.path, options)))
        changed();
    };
    const revalidate = async () => {
      assertCurrent();
      for (const page of pages) {
        stopIfCancelled(options.signal);
        if (page.verifyCurrent && !(await page.verifyCurrent())) changed();
        if (validity.revoked || this.epoch !== epoch) changed();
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
        weak: (!!selection?.weak && effective === route) || incomplete || !!assessment.gap,
        ...assessment,
        ...(expansion ? { expanded: true, expansion } : {}),
        ...(assessment.gap ? { supportGap: true } : {}),
      }),
    });
  }
}
