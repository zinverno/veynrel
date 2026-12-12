import { hasOnlyKeys, isRecord, isTimestamp } from "../../health/domain/validation";
import { rateSchedule } from "../scheduler/fsrs6";
import { decodeRecall, serializeRecall } from "./codec";
import { addUsage, emptyMemory, stateHash, validAdjustment, validEvent, validTimeline } from "./memory";
import type { Adjustment, DayUsage, ReviewEvent } from "./memory";
import { MAX_RECALL_STORAGE_LENGTH, RecallCapacityError } from "./types";
import type { JournalPort, RecallCardsSnapshot } from "./types";

// The bounded tail is itself durable on every click. Sealed pages never change.
const PAGE = 32, GAP = PAGE * 16;
export const journalDigest = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
  new TextEncoder().encode(value))), b=>b.toString(16).padStart(2,"0")).join("");
const key = (v:unknown): v is string => typeof v==="string" && /^[a-f0-9]{64}$/u.test(v);
const count = (v:unknown): v is number => Number.isSafeInteger(v) && (v as number)>=0;
function check(condition: unknown): asserts condition {
  if (!condition) throw Error("Invalid Recall journal");
}
interface Page { prev:string|null; offset:number; events:ReviewEvent[]; adjustment?:Adjustment }
interface Head {
  version:5; layout:"segments-1"; generation:number; parent:string;
  snapshot:string; count:number; link:string|null; tail: ReviewEvent[];
}
interface Checkpoint {
  state:string; count:number; link:string|null;
  last?:ReviewEvent; usage?:DayUsage; rollback?:Adjustment;
}

async function encode(head:Head) {
  const payload=JSON.stringify(head);
  return JSON.stringify({...head, checksum:await journalDigest(payload)})+"\n";
}
export function segmented(raw:string|null): boolean {
  return !!raw && raw.startsWith('{"version":5,"layout":"segments-1",');
}
async function storeBlock(port:JournalPort, data:unknown) {
  const raw=JSON.stringify(data);
  if (raw.length>MAX_RECALL_STORAGE_LENGTH*2) throw new RecallCapacityError();
  const id=await journalDigest(raw);
  await port.saveBlock(id,raw);
  check(await port.block(id)===raw);
  return id;
}
async function block<T>(port:JournalPort,id:string):Promise<T> {
  check(key(id));
  const raw=await port.block(id);
  check(raw && raw.length<=MAX_RECALL_STORAGE_LENGTH*2 && await journalDigest(raw)===id);
  return JSON.parse(raw) as T;
}

function apply(snapshot: RecallCardsSnapshot, e: ReviewEvent) {
  const m=snapshot.memory!, last=m.events[0], card=snapshot.cards[e.card];
  check(card?.state==="active" && validEvent(e,last) && e.id!==last?.id && stateHash(card.schedule)===e.prior);
  const schedule=e.mode==="review" ? rateSchedule(card.schedule,e.rating,e.at,e.policy).schedule : last.before;
  check(stateHash(schedule)===e.after);
  snapshot.cards[e.card]={...card,schedule};
  m.events=[e];
  snapshot.updatedAt=Math.max(snapshot.updatedAt,e.at);
}

async function checkpoint(port: JournalPort, snapshot:RecallCardsSnapshot, link:string|null, n:number,
    usage?:DayUsage, rollback?:Adjustment) {
  const memory=snapshot.memory??emptyMemory();
  const state=serializeRecall({...snapshot,version:5,memory:{...memory,events:[]}});
  const data:Checkpoint={state,count:n,link,last:memory.events[memory.events.length-1],usage,rollback};
  return storeBlock(port,data);
}

export class RecallJournal {
  private constructor(private readonly io:JournalPort, private readonly head:Head, private readonly checkpointAt:number,
    readonly usage?:DayUsage, readonly rollback?:Adjustment) {}
  get size() {return this.head.count;}
  get generation() {return this.head.generation;}
  async follows(bytes:string) {return this.head.parent===await journalDigest(bytes);}
  bytes() {return encode(this.head);}

  static async prepare(io:JournalPort, snapshot:RecallCardsSnapshot,original:string) {
    const events=snapshot.memory?.events??[];
    let link:string|null=null, usage:DayUsage|undefined;
    for (let i=0;i<events.length;i++) usage=addUsage(usage,events[i],events[i-1]);
    for (let i=0;i<events.length;i+=PAGE)
      link=await storeBlock(io,{prev:link,offset:i,events:events.slice(i,i+PAGE)});
    const head:Head={version:5,layout:"segments-1",generation:0,parent:await journalDigest(original),count:events.length,tail:[],link,
      snapshot:await checkpoint(io,snapshot,link,events.length,usage)};
    // Read through the production loader and verify the whole chain before changing the legacy root.
    const result=await RecallJournal.open(io,await encode(head));
    const history=await result.journal.history(result.snapshot);
    const restored={...result.snapshot,memory:{...result.snapshot.memory!,events:history.events}};
    check(serializeRecall(restored)===serializeRecall({...snapshot,version:5,memory:snapshot.memory??emptyMemory()}));
    return result;
  }

  static async open(io:JournalPort,raw:string) {
    check(segmented(raw) && raw.length<1024*1024);
    const {checksum,...head}=JSON.parse(raw) as Head & {checksum:string};
    check(checksum===await journalDigest(JSON.stringify(head)) && hasOnlyKeys({...head},["version","layout","generation","parent","snapshot","count","link","tail"]) &&
      head.layout==="segments-1" && head.version===5 && key(head.parent) && count(head.count) && count(head.generation) &&
      Array.isArray(head.tail) && head.tail.length<PAGE && (head.link===null || key(head.link)));
    const cp=await block<Checkpoint>(io,head.snapshot);
    check(count(cp.count) && head.count>=cp.count && head.count-cp.count<GAP && typeof cp.state==="string" &&
      (cp.link===null || key(cp.link)) && (cp.count===0 ? !cp.last && !cp.usage : !!cp.last && !!cp.usage));
    const snapshot=decodeRecall(cp.state).data;
    check(snapshot?.version===5 && snapshot.memory && !snapshot.memory.events.length);
    let usage=cp.usage;
    if (cp.last) {
      const e=cp.last;
      check(usage && isTimestamp(e.at) && e.at<=snapshot.updatedAt && count(usage.day) && count(usage.activeMs) &&
        count(usage.fresh) && count(usage.reviews) && usage.day===Math.floor(e.at/86400000) && snapshot.cards[e.card]);
      if (e.mode==="review") check(validEvent(e));
      else check(e.mode==="undo" && typeof e.reverses==="string" && e.prior===stateHash(e.before));
      snapshot.memory.events=[e];
    }
    if (cp.rollback) {
      check(validAdjustment(cp.rollback) && !cp.rollback.reverses && cp.rollback.position===cp.count &&
        cp.rollback.changes.every(c=>snapshot.cards[c.id] && stateHash(snapshot.cards[c.id].schedule)===stateHash(c.after)));
    }
    if (cp.link!==null) {
      const boundary=await block<Page>(io,cp.link);
      check(count(boundary.offset) && Array.isArray(boundary.events) && boundary.events.length<=PAGE &&
        boundary.offset+boundary.events.length===cp.count);
      if (boundary.adjustment) check(validAdjustment(boundary.adjustment) && boundary.adjustment.position===cp.count);
      else check(boundary.events.length>0 && boundary.events[boundary.events.length-1].id===cp.last?.id);
    } else check(cp.count===0);
    const pages:Page[]=[];
    let cursor=head.link, end=head.count-head.tail.length;
    while (cursor!==cp.link) {
      check(cursor && end>cp.count);
      const page=await block<Page>(io,cursor);
      check(!page.adjustment && Array.isArray(page.events) && page.events.length===PAGE && page.offset===end-PAGE);
      pages.push(page); end=page.offset; cursor=page.prev;
    }
    check(end===cp.count);
    const ids=new Set<string>();
    for (const e of [...pages.reverse().flatMap(p=>p.events),...head.tail]) {
      check(!ids.has(e.id)); ids.add(e.id);
      usage=addUsage(usage,e,snapshot.memory.events[0]); apply(snapshot,e);
    }
    return {snapshot,journal:new RecallJournal(io,head,cp.count,usage,head.count===cp.count?cp.rollback:undefined)};
  }

  /** No IO proportional to the previous log, even after 100k events. */
  async advance(previous:RecallCardsSnapshot,next:RecallCardsSnapshot,priorRaw:string,event?:ReviewEvent, adjustment?:Adjustment) {
    const head={...this.head,parent:await journalDigest(priorRaw),generation:this.head.generation+1,tail:[...this.head.tail]};
    let usage=this.usage, at=this.checkpointAt;
    check(count(head.generation));
    if (event) {
      const prior=previous.memory?.events[0];
      check(!adjustment && validEvent(event,prior) && event.id!==prior?.id &&
        stateHash(previous.cards[event.card].schedule)===event.prior && stateHash(next.cards[event.card].schedule)===event.after);
      usage=addUsage(usage,event,prior);
      head.tail.push(event); head.count++;
      check(count(head.count));
    }
    if (head.tail.length===PAGE || !event && head.tail.length) {
      head.link=await storeBlock(this.io,{prev:head.link,offset:head.count-head.tail.length,events:head.tail});
      head.tail=[];
    }
    if (adjustment) {
      check(validAdjustment(adjustment) && adjustment.position===head.count);
      head.link=await storeBlock(this.io,{prev:head.link,offset:head.count,events:[],adjustment});
    }
    const rollback=adjustment && !adjustment.reverses ? adjustment : undefined;
    if (!event || head.count-at>=GAP) {
      head.snapshot=await checkpoint(this.io,next,head.link,head.count,usage,rollback);
      at=head.count;
    }
    return new RecallJournal(this.io,head,at,usage,rollback);
  }

  /** Explicit audit/analysis/export only. Walk each immutable page exactly once. */
  async history(snapshot:RecallCardsSnapshot) {
    const pages:Page[]=[], seen=new Set<string>();
    let cursor=this.head.link, end=this.head.count-this.head.tail.length;
    while (cursor!==null) {
      check(!seen.has(cursor)); seen.add(cursor);
      const p=await block<Page>(this.io,cursor);
      check(isRecord(p) && Array.isArray(p.events) && p.events.length<=PAGE && count(p.offset) &&
        p.offset+p.events.length===end && (p.adjustment ? !p.events.length && p.adjustment.position===end : p.events.length>0));
      pages.push(p); cursor=p.prev; end=p.offset;
    }
    check(end===0);
    const events:ReviewEvent[]=[], adjustments:Adjustment[]=[];
    for (const p of pages.reverse()) {
      events.push(...p.events);
      if (p.adjustment) adjustments.push(p.adjustment);
    }
    events.push(...structuredClone(this.head.tail));
    const hashes=new Map<string,string>();
    check(events.length===this.head.count && validTimeline(events,adjustments,hashes));
    for (const [id,hash] of hashes) check(snapshot.cards[id] && stateHash(snapshot.cards[id].schedule)===hash);
    return {events,adjustments};
  }
}
