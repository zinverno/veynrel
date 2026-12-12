// Synthetic desktop storage experiment. Nothing here opens a vault or participates in plugin writes.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { buildSync } from "esbuild";

const temp = fs.mkdtempSync(path.join(os.tmpdir(),"r23-journal-"));
const sha = data => createHash("sha256").update(data).digest("hex");
const out = process.argv[2];
assert(out && !fs.existsSync(out));
const build=buildSync({stdin:{contents:[
  'domain/identity','scheduler/fsrs6','store/codec','store/memory','store/recallStore','store/types'
].map(name=>'export * from "./recall/'+name+'";').join("\n"),resolveDir:process.cwd()},bundle:true,format:"esm",platform:"node",write:false});
const api=await import("data:text/javascript;base64,"+Buffer.from(build.outputFiles[0].contents).toString("base64"));
const {rateSchedule,createInitialSchedule,stateHash,createRecallCandidate,emptyMemory,decodeRecall,RecallStore,RecallCapacityError}=api;
const rows=[],events=[],cards={},active=[],memory=emptyMemory();
const measure = fn=>{const t=performance.now(),value=fn();return {value,ms:performance.now()-t};};
for(let i=0;i<100;i++){
  const c=createRecallCandidate({path:"Unit.md",question:"Unit "+i,answer:"Fact "+i});
  active.push(c.id);
  cards[c.id]={...c,state:"active",firstSeenAt:1,lastSeenAt:1,schedule:createInitialSchedule(1)};
}
function disk(tag,bytes){
  const file=path.join(temp,tag);
  fs.writeFileSync(file,bytes,{flag:"wx",flush:true});
  assert.equal(fs.readFileSync(file,"utf8"),bytes);
}
const read=tag=>fs.readFileSync(path.join(temp,tag),"utf8");
const manifest=path.join(temp,"current");
function publish(version,expected){
  if ((fs.existsSync(manifest)?read("current"):null)!==expected) throw Error("changed");
  disk("staged",version);
  fs.renameSync(path.join(temp,"staged"),manifest);
  const fd=fs.openSync(temp,"r");
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  assert.equal(read("current"),version);
}
function checked(tag,digest){
  assert.match(digest,/^[0-9a-f]{64}$/u);
  const raw=read(tag+digest);
  assert.equal(sha(raw),digest);
  return JSON.parse(raw);
}
function put(tag,record){
  const raw=JSON.stringify(record),digest=sha(raw);
  disk(tag+digest,raw);
  return {digest,units:raw.length};
}
function restore(full=false) {
  const pointer=JSON.parse(read("current"));
  const base=checked("cp-",pointer.checkpoint);
  let hash=pointer.tail,n=pointer.count;
  const pages=[];
  while(n>(full?0:base.at)){
    const page=checked("page-",hash);
    assert.equal(page.end,n);
    assert(page.events.length>0&&page.events.length<=250);
    pages.push(page.events);
    hash=page.prev;
    n-=page.events.length;
  }
  assert.equal(hash,full?null:base.tail);
  assert.equal(n,full?0:base.at);
  const schedules=full?Object.fromEntries(active.map(id=>[id,createInitialSchedule(1)])):base.schedules;
  for (const batch of pages.reverse()) for(const e of batch){
    assert.equal(stateHash(schedules[e.card]),e.prior);
    const next=rateSchedule(schedules[e.card],e.rating,e.at,e.policy).schedule;
    assert.equal(stateHash(next),e.after);
    schedules[e.card]=next;
  }
  return {schedules,pages:pages.length};
}
async function inspectV5(n){
  const dump=()=>JSON.stringify({version:5,cards,memory:{...memory,events},updatedAt:events.at(-1).at});
  const raw=measure(dump);
  const parsed=measure(()=>decodeRecall(raw.value).status);
  assert.equal(parsed.value,n===10000?"loaded":"invalid");
  const result={units:raw.value.length,stringifyMs:raw.ms,loadMs:parsed.ms,status:parsed.value};
  if(n!==10000)return result;
  let bytes=raw.value,writes=0;
  const adapter={read:async()=>bytes,write:async data=>{bytes=data;writes++;}};
  const full=new RecallStore(adapter);
  assert((await full.load()).writable);
  await assert.rejects(full.reviewCard(active[0],"good",events.at(-1).at+100),RecallCapacityError);
  assert.equal(writes,0); assert.equal(bytes,raw.value);
  const short=JSON.parse(bytes);
  for (const event of short.memory.events.splice(-2).reverse())short.cards[event.card].schedule=event.before;
  bytes=JSON.stringify(short);
  const store=new RecallStore(adapter);
  assert((await store.load()).writable);
  const now=events.at(-1).at;
  const start=performance.now();
  await store.reviewCard(active[98],"good",now);
  result.v5GradeAt9998Ms=performance.now()-start;
  await assert.rejects(store.reviewCard(active[99],"good",now+1),RecallCapacityError);
  assert.equal(writes,1);
  await store.undo(store.undoId(),now+2);
  assert.equal(writes,2);
  const restart=new RecallStore(adapter);
  assert((await restart.load()).writable);
  assert.equal(restart.memory().events.length,10000);
  assert.deepEqual(restart.getCard(active[98]).schedule,short.cards[active[98]].schedule);
  return {...result,fullBlocked:true,reservedUndoRoundTrip:true};
}
const states=()=>Object.fromEntries(active.map(id=>[id,cards[id].schedule]));
const sizes=[10000,50000,100000];
let checkpoint,tail=null,current=null,maxUnits=0,maxPage=0,maxCheckpoint=0;
const pageMs=[];
try {
  for(let i=0;i<100000;i++){
    const card=active[i%100],at=1000000+1000*i;
    const before=cards[card].schedule;
    const rating=["again","easy","good","hard","good","good"][Math.floor(i/100)%6];
    const next=rateSchedule(before,rating,at,memory.policy).schedule;
    const id="00000000-0000-4000-8000-"+i.toString(16).padStart(12,"0");
    events.push({id,card,at,rating,mode:"review",before,policy:memory.policy,prior:stateHash(before),after:stateHash(next)});
    cards[card].schedule=next;
    const n=i+1;
    if(n%250)continue;
    const start=performance.now();
    const page=put("page-",{prev:tail,end:n,events:events.slice(-250)});
    maxPage=Math.max(page.units,maxPage);
    tail=page.digest;
    if(!checkpoint || n%2000===250){
      const cp=put("cp-",{at:n,tail,schedules:states()});
      checkpoint=cp.digest;
      maxCheckpoint=Math.max(cp.units,maxCheckpoint);
    }
    const proposed=JSON.stringify({count:n,tail,checkpoint});
    publish(proposed,current);
    current=proposed;
    pageMs.push(performance.now()-start);
    maxUnits=Math.max(maxUnits,proposed.length);
    if(!sizes.includes(n))continue;
    const recent=measure(()=>restore()),all=measure(()=>restore(true));
    assert.deepEqual(recent.value.schedules,states()); assert.deepEqual(all.value.schedules,states());
    assert(recent.value.pages<=7);
    rows.push({events:n,v5:await inspectV5(n),partialPages:recent.value.pages,replayMs:recent.ms,
      fullPages:all.value.pages,fullAuditMs:all.ms,bytes:fs.readdirSync(temp).reduce((s,name)=>s+fs.statSync(path.join(temp,name)).size,0)});
  }
  disk("unpublished","{"); assert.deepEqual(restore().schedules,states());
  assert.throws(()=>publish(current,"stale"),/changed/);
  const latest=path.join(temp,"page-"+tail);
  const original=fs.readFileSync(latest);
  fs.truncateSync(latest,15); assert.throws(()=>restore());
  fs.writeFileSync(latest,original); assert.deepEqual(restore().schedules,states());
  const ordered=pageMs.slice().sort((a,b)=>a-b);
  fs.writeFileSync(out,JSON.stringify({node:process.version,source:sha(build.outputFiles[0].contents),
    fixture:"100 active identities, deterministic valid FSRS transitions, no human inference",
    persistence:"Offline Node filesystem prototype. 250-event flushed batches with readback, not per-grade latency.",
    units:"UTF-16 code units",maxPage,maxCheckpoint,maxPointer:maxUnits,commits:ordered.length,
    p50:ordered[199],p95:ordered[379],faults:["unpublished bytes ignored","stale pointer refused","truncated tail detected"],rows},null,2)+"\n",{flag:"wx"});
} finally {fs.rmSync(temp,{recursive:true,force:true});}
