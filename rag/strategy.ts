import type { NoteChunk } from "../chunking/types";
import type { SemanticDocumentResult } from "../semantic/types";
import type { RagRoute } from "./types";

/** Local routing only. No labels, filenames, extra embeddings or model calls. */
export function routeQuestion(question: string): RagRoute {
  const x = normalize(question);
  // Combining records requires a wider set than a comparison of two numbers.
  if (
    /\b(?:compile|aggregate|consolidate|combine|merge|gather)\b.{0,80}\b(?:all|both|every|lists?|reports?|records?|sources?|entries|files?)\b/u.test(x) ||
    /\b(?:give|show|include|name|enumerate|collect|list)\s+(?:me\s+)?(?:each|all|every)\b/u.test(x) ||
    /(?:объедини|сведи|свести|сгруппиру|составь список).{0,80}(?:запис|отчет|документ|обоих|обеих|папок|все|кажд)/u.test(x)
  ) return "overview";
  if (
    /свод|сумм|итог|совокуп|обобщ|собер|перечисл|всех|по кажд|сколько всего|хронолог|summari[sz]|across|altogether|in total|timeline|list all|total for/u.test(
      x,
    )
  )
    return "overview";
  if (
    /цепоч|связ|связан|завис|ссыла|прослед|маршрут.{0,32}через|путь.{0,32}через|\b(?:follow|trace|traced|tracing|track(?!\s+number))\b|переход|посредник|через кого|котор|кому подчин|повлиял|следств|взаим|link(?:ed|s)?|connect|relation|depend|chain|via |that (?:handles|owns|manages)|who .* (?:which|that|whose)/u.test(
      x,
    )
  )
    return "links";
  // Multiple explicitly requested records can conflict even if the user
  // has not yet noticed the discrepancy. Keep both versions in scope.
  if (
    /(?:^|[^\p{L}])(?:оба|обе|обоих|обеих|двух|двум|два|две|разн[а-я]+|нескольк[а-я]*)\s+(?:[\p{L}-]+\s+){0,2}(?:источник|акт|документ|запис|замет|верси|отчет|свидетельств)|\b(?:both|two|several|multiple|different)\s+(?:[a-z-]+\s+){0,2}(?:records|sources|versions|notes|reports|documents)\b/u.test(x)
  )
    return "compare";
  if (
    /сравн|разниц|противореч|совпад|изменил|почему|объясн|подробн|исслед|сопостав|contrast|\bcompar(?:e|ing|ison)|contradict|conflict|disagree|differ|explain|why |analy[sz]/u.test(
      x,
    )
  )
    return "compare";
  return "lookup";
}

export function normalize(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[‐‑‒–—−]/gu, "-");
}

export function terms(value: string): string[] {
  return [
    ...new Set(
      normalize(value).match(/[\p{L}\p{N}]+(?:[-_.:][\p{L}\p{N}]+)*/gu) ?? [],
    ),
  ]
    .filter(
      (x) =>
        x.length > 2 &&
        !/^(?:это|как|где|что|или|при|для|его|она|ему|the|and|for|who|are|which|was|with|from|what|how|this|that)$/u.test(
          x,
        ),
    )
    .slice(0, 40);
}

/** Whole, bounded identifiers and quoted names. Never promote dates or arbitrary prose to graph keys. */
export function entities(value: string): string[] {
  const keys = new Set<string>();
  const normalized = normalize(value);
  for (const match of normalized.matchAll(
    /(?:^|[^\p{L}\p{N}_-])([\p{L}][\p{L}\p{N}]{0,40}(?:[-_:.][\p{L}\p{N}]{1,30}){1,4})(?![\p{L}\p{N}_-])/gu,
  )) {
    if (/\d/u.test(match[1])) keys.add(match[1]);
    if (keys.size >= 16) break;
  }
  for (const m of normalized.matchAll(/[«“"„]([^»”"\n]{3,64})[»”"]/gu)) {
    if (keys.size >= 20) break;
    const name = m[1].trim();
    if (/\p{L}/u.test(name)) keys.add(name);
  }
  return [...keys];
}

// Exact identifiers stay exact. Inflection only helps rank quoted prose.
export function mentions(text: string, name: string) {
  if (text.includes(name)) return true;
  if (!/^[а-я ]{5,}$/u.test(name)) return false;
  const roots = name.split(" ").filter(w => w.length > 3)
    .map(w => w.replace(/(?:ая|ой|ей|ые|ых|ого|ому|ом|ам|а|у|е|ы|и|ь|я|ю)$/u, ""));
  return roots.length > 0 && roots.every(w => w.length >= 3 && text.includes(w));
}

export interface Passage {
  chunk: NoteChunk;
  text: string;
  normalized: string;
  keys: readonly string[];
}
export interface Page {
  path: string;
  passages: Passage[];
  current: () => boolean;
  verifyCurrent?: () => Promise<boolean>;
}
export interface LocalGraph {
  pages: Map<string, Page>;
  names: Map<string, Set<Passage>>;
  edges: Map<string, Set<string>>;
}

export function connect(graph: LocalGraph, from: string, to: string) {
  if (from === to || !graph.pages.has(from) || !graph.pages.has(to)) return;
  for (const [a, b] of [
    [from, to],
    [to, from],
  ]) {
    let list = graph.edges.get(a);
    if (!list) graph.edges.set(a, (list = new Set()));
    if (list.size < 128) list.add(b);
  }
}

export function indexPassages(pages: Map<string, Page>): LocalGraph {
  const names = new Map<string, Set<Passage>>();
  for (const page of pages.values()) {
    for (const p of page.passages) {
      for (const key of p.keys) {
        let bucket = names.get(key);
        if (!bucket) names.set(key, (bucket = new Set()));
        // A very frequent name is not an unambiguous bridge.
        if (bucket.size < 129) bucket.add(p);
      }
    }
  }
  return { pages, names, edges: new Map() };
}

export interface Choice {
  p: Passage;
  score: number;
  via: "rank" | "link" | "entity";
}
export interface Selection {
  ordered: Choice[];
  entityHops: number;
  graphHops: number;
  weak: boolean;
}
const cmp = (a: Choice, b: Choice) =>
  b.score - a.score ||
  (a.p.chunk.path < b.p.chunk.path
    ? -1
    : a.p.chunk.path > b.p.chunk.path
      ? 1
      : 0) ||
  a.p.chunk.ordinal - b.p.chunk.ordinal;

/** Many notes may quote the same claim with unrelated boilerplate below it.
 * Prefer distinct claims for the first pass, without deleting their sources.
 * Preserve numbers and negation. Two different versions must remain visible. */
function diversify(ranked: Choice[], anchors: Set<string>): Choice[] {
  const keys = new Set<string>();
  const first: Choice[] = [];
  const repeats: Choice[] = [];
  for (const candidate of ranked) {
    const { normalized, keys: names } = candidate.p;
    const topic = names.filter((name) => anchors.has(name));
    const relevant = topic.length ? topic : names;
    if (!relevant.length) {
      first.push(candidate);
      continue;
    }
    const lines = normalized
      .split(/\r?\n/u)
      .map((line) =>
        line
          .replace(/\s+\^[\p{L}\d_-]+\s*$/u, "")
          .replace(/\s+/gu, " ")
          .trim(),
      )
      .filter(
        (line) =>
          line.length >= 20 && relevant.some((name) => line.includes(name)),
      );
    const key = lines.join("\n");
    if (key && keys.has(key)) repeats.push(candidate);
    else {
      first.push(candidate);
      if (key) keys.add(key);
    }
  }
  return first.concat(repeats);
}

/** A page edge can also belong to a different section. Prefer a chain whose
 * actual passages carry both handoffs. Work only on already ranked passages,
 * with distinct documents, bounded keys and a query anchor at the start. */
function passageChain(ordered: Choice[], names: Set<string>, graph: LocalGraph) {
  if (!names.size) return;
  const byKey = new Map<string, Choice[]>();
  const joins = new Map<Choice, string[]>();
  for (const item of ordered) {
    const keys = item.p.keys.filter(k => !names.has(k) && /\d/u.test(k) &&
      (graph.names.get(k)?.size ?? 0) <= 32);
    joins.set(item, keys);
    for (const key of keys) {
      const rows = byKey.get(key);
      if (rows) rows.push(item);
      else byKey.set(key, [item]);
    }
  }
  for (const a of ordered) {
    if (!a.p.keys.some(k => names.has(k))) continue;
    for (const first of joins.get(a) ?? []) {
      for (const b of byKey.get(first) ?? []) {
        if (b.p.chunk.path === a.p.chunk.path) continue;
        for (const second of joins.get(b) ?? []) {
          if (a.p.keys.includes(second)) continue;
          const end = byKey.get(second)?.find(c => c.p.chunk.path !== a.p.chunk.path &&
            c.p.chunk.path !== b.p.chunk.path);
          if (end) return [a, b, end];
        }
      }
    }
  }
}

/** Blend semantic rank and lexical matches, then traverse two local hops.
 * Always keep some direct hits. A high-degree hub cannot consume the whole context. */
export function selectPassages(
  question: string,
  route: RagRoute,
  hits: readonly SemanticDocumentResult[],
  graph: LocalGraph,
): Selection {
  const words = terms(question);
  const names = new Set(entities(question));
  const phrases = [...names].filter(name => !/\d/u.test(name));
  const semantic = new Map<string, number>();
  hits.forEach((doc, i) =>
    doc.matches.forEach((m, j) => {
      if (Number.isFinite(m.score))
        semantic.set(
          m.id,
          (1 / (1 + i / 14) + Math.max(0, Math.min(m.score, 1))) /
            (1 + j * 0.35),
        );
    }),
  );
  const pool = new Map<Passage, Choice>();
  const byPage = new Map<string, Choice[]>();
  const anchored = new Set<string>();
  for (const page of graph.pages.values()) {
    const candidates: Choice[] = [];
    const title = normalize(page.path);
    for (const p of page.passages) {
      const matches = p.keys.filter((k) => names.has(k));
      // Unquoted multi-word titles in a table are also direct matches.
      for (const phrase of phrases) {
        if (!matches.includes(phrase) && mentions(p.normalized, phrase)) matches.push(phrase);
      }
      for (const key of matches) anchored.add(key);
      const exact = matches.length;
      const lexical =
        words.reduce(
          (a, t) =>
            a + (p.normalized.includes(t) ? 1 : title.includes(t) ? 0.45 : 0),
          0,
        ) / Math.max(words.length, 1);
      const sem = semantic.get(p.chunk.id) ?? 0;
      const score = exact * 8 + lexical * 4 + sem;
      const item: Choice = { p, score, via: "rank" };
      if (score > 0) pool.set(p, item);
      candidates.push(item);
    }
    byPage.set(page.path, candidates.sort(cmp));
  }
  const ranked = [...pool.values()].sort(cmp);
  const direct = diversify(ranked.slice(0, 256), names).slice(0, 128);
  const kept = new Map<Passage, Choice>(direct.map((x) => [x.p, x]));
  let secondHop = false;
  let entityHops = 0,
    graphHops = 0;
  if (route === "links" || route === "compare") {
    const seeds = direct.slice(0, 6);
    let wave = seeds;
    const seen = new Set<Passage>(seeds.map((x) => x.p));
    const followed = new Set<string>();
    for (let depth = 1; depth <= 2 && wave.length; depth++) {
      const next = new Map<Passage, Choice>();
      const push = (p: Passage, via: "entity" | "link", weight: number) => {
        if (seen.has(p)) return;
        const score = (pool.get(p)?.score ?? 0) + weight;
        const old = next.get(p);
        if (!old || score > old.score) next.set(p, { p, via, score });
      };
      for (const [i, { p }] of wave.entries()) {
        for (const key of p.keys) {
          if (names.has(key) || followed.has(key)) continue;
          followed.add(key);
          const bucket = graph.names.get(key);
          if (!bucket || bucket.size < 2 || bucket.size > 32) continue;
          for (const match of bucket)
            push(
              match,
              "entity",
              (10 - depth * 1.6) / (1 + i * 0.12 + bucket.size * 0.06),
            );
        }
        for (const target of graph.edges.get(p.chunk.path) ?? []) {
          for (const candidate of byPage.get(target)?.slice(0, 2) ?? [])
            push(candidate.p, "link", (8 - depth) / (1 + i * 0.12));
        }
      }
      wave = diversify([...next.values()].sort(cmp), names).slice(0, 16);
      if (depth === 2 && wave.length) secondHop = true;
      for (const x of wave) {
        kept.set(x.p, x);
        seen.add(x.p);
        if (x.via === "entity") entityHops++;
        else graphHops++;
      }
    }
  }
  const ordered = diversify([...kept.values()].sort(cmp), names).slice(0, 128);
  const chainByText = route === "links" && passageChain(ordered, names, graph);
  if (chainByText) {
    secondHop = true;
    entityHops = Math.max(2, entityHops);
    ordered.splice(0, ordered.length, ...chainByText, ...ordered.filter(x => !chainByText.includes(x)));
  } else if (route === "links") {
    // Keep the page-edge fallback for backlinks without a written identifier.
    chain: for (const a of direct.slice(0, 6)) {
      const neighbors = graph.edges.get(a.p.chunk.path);
      if (names.size && ![...names].some(n => a.p.keys.includes(n) || (!/\d/u.test(n) && mentions(a.p.normalized, n)))) continue;
      const joins = a.p.keys.filter(k => !names.has(k) && /\d/u.test(k) && (graph.names.get(k)?.size ?? 0) <= 32);
      if ((!neighbors && !joins.length) || (joins.length && secondHop)) continue;
      for (const b of ordered) {
        if (b.p.chunk.path === a.p.chunk.path) continue;
        const shared = joins.filter(k => b.p.keys.includes(k));
        if (!shared.length && (joins.length || !neighbors?.has(b.p.chunk.path))) continue;
        const end = ordered.find(c => c.p.chunk.path !== b.p.chunk.path && c.p.chunk.path !== a.p.chunk.path &&
          b.p.keys.some(k => !names.has(k) && !a.p.keys.includes(k) && /\d/u.test(k) && c.p.keys.includes(k) && (graph.names.get(k)?.size ?? 0) <= 32));
        if (!end) continue;
        const path = [a, b, end];
        if (path.every(c => ordered.includes(c))) {
          secondHop = true;
          if (!shared.length) graphHops = Math.max(1, graphHops);
          entityHops = Math.max(shared.length ? 2 : 1, entityHops);
          ordered.splice(0, ordered.length, ...path, ...ordered.filter(x => !path.includes(x)));
          break chain;
        }
      }
    }
  }
  const weak =
    !ordered.length ||
    anchored.size < names.size ||
    (route === "links" && !secondHop) ||
    (route === "overview" && !/(?:\ball|все(?:х|м)?)\s+\d{1,3}\s+\p{L}/u.test(normalize(question)) &&
      new Set(ordered.map((x) => x.p.chunk.path)).size < 2);
  // Reserve two direct candidates so a dense neighborhood cannot bury
  // both original versions. Keep the existing one-per-document packing pass.
  if (route === "compare" && (graphHops || entityHops)) {
    const reserve = direct.slice(0, 2).filter(x => ordered.includes(x));
    return { ordered: [...reserve, ...ordered.filter(x => !reserve.includes(x))], entityHops, graphHops, weak };
  }
  return { ordered, entityHops, graphHops, weak };
}
