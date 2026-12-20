import { isRecord } from "../health/domain/validation";
import { stableHash } from "../utils/stableHash";
import { recallCheckpoint } from "./cancellation";
import type { RecallCard } from "./domain/card";
import { prepareRecallSource } from "./authoring";

const normalized = (s: string) => s.normalize("NFC").trim().replace(/\s+/gu, " ");
const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)?.slice(0, 40));
export interface Finding {
  score?: number;
  kind: "similar" | "duplicate" | "conflict" | "related" | "stale" | "missing" | "gap";
  cards: RecallCard[];
  quote?: string;
}

export async function qualityPairs(cards: RecallCard[], signal: AbortSignal): Promise<Finding[]> {
  const exact = new Map<string, RecallCard>(), first = new Map<string, RecallCard>();
  const shortlist = new Map<string, RecallCard[]>();
  const findings: Finding[] = [];
  for (const [i, card] of cards.entries()) {
    await recallCheckpoint(signal, i);
    const q = normalized(card.question), a = normalized(card.answer);
    const context = JSON.stringify([card.kind, card.vocabulary?.language, card.vocabulary?.translationLanguage, card.vocabulary?.direction]);
    const goal = JSON.stringify([context, q]), key = JSON.stringify([goal, a]);
    const duplicate = exact.get(key), other = first.get(goal);
    if (duplicate) findings.push({ kind: "duplicate", cards: [duplicate, card] });
    else if (other) findings.push({ kind: "conflict", cards: [other, card] });
    else {
      const terms = words(q);
      const candidates = new Set<RecallCard>();
      for (const term of terms) {
        const bucket = shortlist.get(context + term) ?? [];
        for (const candidate of bucket) if (candidates.size < 12) candidates.add(candidate);
        if (bucket.length < 4) bucket.push(card);
        shortlist.set(context + term, bucket);
      }
      for (const candidate of candidates) {
        const prev = words(candidate.question);
        const overlap = [...terms].filter(term => prev.has(term)).length;
        if (overlap >= 2 && overlap >= Math.max(terms.size, prev.size) * 0.6) {
          findings.push({ kind: "related", cards: [candidate, card] });
          break;
        }
      }
    }
    if (!other) first.set(goal, card);
    if (!duplicate) exact.set(key, card);
    if (findings.length >= 100) break;
  }
  return findings;
}

/** Inspect only the selected note. Moving the quote intact is not a contradiction. */
export function inspectEvidence(content: string, cards: RecallCard[], idea: string): Finding[] {
  let source: string;
  try { source = prepareRecallSource(content); } catch { source = ""; }
  const byHash = new Map(cards.map(c => [stableHash(c.question + "::" + c.answer), c]));
  const findings: Finding[] = [];
  let covered = false;
  for (const match of content.matchAll(/^<!-- veynrel-evidence:1 (.{1,9000}) -->\r?$/gmu)) {
    let record: unknown;
    try { record = JSON.parse(match[1]); } catch { continue; }
    if (!isRecord(record) || typeof record.card !== "string") continue;
    const card = byHash.get(record.card);
    if (!card || typeof record.quote !== "string" || !record.quote) continue;
    if (!source.includes(record.quote)) findings.push({ kind: "stale", cards: [card], quote: record.quote });
    else if (record.quote.includes(idea)) covered = true;
  }
  if (idea.trim() && source.includes(idea) && !covered &&
      !cards.some(c => c.question.includes(idea) || c.answer.includes(idea))) {
    findings.push({ kind: "gap", cards: [], quote: idea });
  }
  return findings;
}

/** Note-level proximity is a review lead, never a judgment about individual answers. */
export function sourceLeads(card: RecallCard, active: RecallCard[], sources: {path:string;score:number}[]): Finding[] {
  return sources.slice(0,8).flatMap(({path,score}) => {
    if (path === card.path || !Number.isFinite(score)) return [];
    const peers = active.filter(c=>c.path===path && c.kind===card.kind &&
      c.vocabulary?.direction===card.vocabulary?.direction && c.vocabulary?.language===card.vocabulary?.language &&
      c.vocabulary?.translationLanguage===card.vocabulary?.translationLanguage).slice(0,3);
    return peers.length ? [{kind:"similar" as const,score,cards:[card,...peers]}] : [];
  });
}
