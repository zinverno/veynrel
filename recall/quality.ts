import { isRecord } from "../health/domain/validation";
import { stableHash } from "../utils/stableHash";
import { rankPeers, visitPairs } from "./pairs";
import type { RecallCard } from "./domain/card";
import { prepareRecallSource } from "./authoring";

export interface Finding {
  score?: number;
  exact?: boolean;
  priority?: boolean;
  kind: "candidate" | "similar" | "duplicate" | "conflict" | "related" | "stale" | "missing" | "gap";
  cards: RecallCard[];
  quote?: string;
}

export async function qualityPairs(cards: RecallCard[], signal: AbortSignal): Promise<Finding[]> {
  const order=new Map(cards.map((card,i)=>[card,i]));
  const seen = new Set<string>();
  const groups = new Map<string,number>();
  const roots = cards.map((c,i) => {
    const key = JSON.stringify([c.kind,c.vocabulary,c.question,c.answer]);
    if (!groups.has(key)) groups.set(key,i);
    return groups.get(key)!;
  });
  const primary: Finding[] = [], secondary: Finding[] = [];
  await visitPairs(cards,signal,(i,j,kind,exact) => {
    if (kind === "unrelated") return;
    const dest = kind === "related" ? secondary : primary;
    if (dest.length >= 100) return;
    const a=roots[i], b=roots[j];
    const key = a===b ? "copy:"+Math.max(i,j) : Math.min(a,b)+":"+Math.max(a,b);
    if (seen.has(key)) return;
    seen.add(key);
    dest.push({kind,exact,cards:[cards[Math.min(i,j)],cards[Math.max(i,j)]]});
  });
  primary.sort((a,b)=>order.get(a.cards[1])!-order.get(b.cards[1])!);
  return primary.concat(secondary).slice(0,100);
}

/** Show either-direction retrieval even when the automatic rules abstain. */
export async function reviewNeighbors(card: RecallCard, cards: RecallCard[], signal: AbortSignal, lead?: Finding): Promise<Finding[]> {
  const seed=cards.findIndex(c=>c.id===card.id && c.fingerprint===card.fingerprint);
  if (seed<0) throw Error("Missing card");
  const first=new Map<number,Finding>(), other=new Map<number,Finding>();
  const indexed=lead?.kind==="similar" && lead.cards[0]===card && (lead.score ?? 0)>0 ? cards.indexOf(lead.cards[1]) : -1;
  if(indexed>=0 && indexed!==seed)
    first.set(indexed,{kind:"similar",score:lead?.score,cards:[card,cards[indexed]],priority:true});
  await visitPairs(cards,signal,(i,j,kind,exact,priority)=>{
    if (i!==seed && j!==seed) return;
    const peer=i===seed ? j : i;
    // Either direction may promote the pair. Keep the lexical verdict separate from note similarity.
    const promote=priority || first.has(peer);
    const bucket=promote ? first : other;
    if (bucket.size>=100 && !bucket.has(peer)) return;
    bucket.set(peer,{kind:kind==="unrelated" ? "candidate" : kind,exact,cards:[card,cards[peer]],
      priority:promote,score:peer===indexed ? lead?.score : undefined});
  });
  const findings=[...first.values()];
  for(const [peer,item] of other) {
    if(findings.length===100)break;
    if(!first.has(peer))findings.push(item);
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
    const peers = rankPeers(card,active.filter(c=>c.path===path));
    return peers.length ? [{kind:"similar" as const,score,cards:[card,...peers]}] : [];
  });
}
