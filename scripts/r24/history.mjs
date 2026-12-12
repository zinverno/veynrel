// Synthetic file-backed DataAdapter, real ObsidianRecallStorage, RecallStore and scheduler.
// A separate desktop run exercises Obsidian's actual process() implementation.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {buildSync} from "esbuild";
import {pathToFileURL} from "node:url";
const out=process.argv[2];
assert(out && !fs.existsSync(out));
const dir=fs.mkdtempSync(path.join(process.env.TMPDIR,"r24-history-"));
const entry=path.join(dir,"driver.mjs");
const assets=process.argv[3];
if(assets){fs.mkdirSync(assets);fs.mkdirSync(path.join(assets,"pages"));}
const build=buildSync({stdin:{contents:["domain/identity","store/obsidianRecallStorage","store/recallStore","scheduler/fsrs6"]
  .map(p=>'export * from "./recall/'+p+'";').join("\n"),resolveDir:process.cwd()},bundle:true,platform:"node",format:"esm",outfile:entry,metafile:true});
const sha=b=>createHash("sha256").update(b).digest("hex");
const inputs=Object.fromEntries(Object.keys(build.metafile.inputs).filter(f=>!f.startsWith("<")).map(f=>[f,sha(fs.readFileSync(f))]));
const {createRecallCandidate,ObsidianRecallStorage,RecallStore,createInitialSchedule,rateSchedule}=await import(pathToFileURL(entry));
const actual=p=>{assert(p.startsWith('.obsidian')&&!p.includes('..'));return path.join(dir,p);};
const io=()=>({reads:0,writes:0,readBytes:0,writeBytes:0});
let stats=io();
const adapter={
 async exists(p){return fs.existsSync(actual(p));},
 async stat(p){const s=fs.statSync(actual(p));return {type:s.isFile()?"file":"folder",size:s.size};},
 async mkdir(p){fs.mkdirSync(actual(p));},
 async read(p){const data=fs.readFileSync(actual(p),"utf8");stats.reads++;stats.readBytes+=Buffer.byteLength(data);return data;},
 async write(p,value){fs.writeFileSync(actual(p),value);stats.writes++;stats.writeBytes+=Buffer.byteLength(value);},
 async process(p,fn){const value=fn(await this.read(p));await this.write(p,value);return value;},
};
async function measure(operation){
  stats=io();const start=performance.now();await operation();return {...stats,ms:performance.now()-start};
}
let owner;
async function restart(){
  owner=new RecallStore(new ObsidianRecallStorage(adapter,".obsidian","hub"));
  assert((await owner.load()).writable);
}
await restart();
const cards=Array.from({length:100},(_,i)=>createRecallCandidate({path:"Lesson.md",question:"Question "+i,answer:"Fact "+i}));
const expected=cards.map(()=>createInitialSchedule(1));
await owner.reconcile({candidates:cards,complete:true,observedAt:1});
async function grade(n){
  const i=n%cards.length, rating=["good","hard","again","easy"][Math.floor(n/100)%4], at=n*60000;
  const before=expected[i], oracle=rateSchedule(before,rating,at).schedule;
  const actual=await owner.reviewCard(cards[i].id,rating,at,{activeMs:1000});
  assert.deepEqual(actual.schedule,oracle);expected[i]=oracle;
  assert.equal(owner.journalInfo().events,n);
}
await grade(1);
const migration=await measure(()=>owner.enableJournal(owner.getRevision()));
const scales=[10000,50000,100000], observations=[];
const start=performance.now();
let lastCheckpoint;
for(let n=2;n<=100000;n++){
  const cost=await measure(()=>grade(n));
  if((n-1)%512===0)lastCheckpoint={n,...cost};
  if(n%10000===0)console.log(n,performance.now()-start);
  if(!scales.includes(n))continue;
  if(assets) fs.copyFileSync(actual(".obsidian/plugins/hub/recall/cards.json"),path.join(assets,n+".json"));
  const current=owner.lastEvent(), memory=owner.listCards();
  const open=await measure(restart);
  assert.deepEqual(owner.listCards(),memory);
  for(const [i,c] of cards.entries())assert.deepEqual(owner.getCard(c.id).schedule,expected[i]);
  assert.equal(owner.undoId(),current.id);
  assert.equal(owner.availability(current.at).activeMs,((n%1440)+(n<1440?0:1))*1000);
  let hash;
  const audit=await measure(async()=>{
    const {memory:{events}}=await owner.fullHistory();
    assert.equal(events.length,n);assert.equal(new Set(events.map(e=>e.id)).size,n);
    const digest=createHash("sha256");
    for(const [i,e] of events.entries()){
      assert.equal(e.at,(i+1)*60000);assert.equal(e.card,cards[(i+1)%100].id);
      digest.update(JSON.stringify(e));
    }
    hash=digest.digest("hex");
  });
  assert(open.reads<=19 && cost.writes<=4 && cost.readBytes<512*1024 && cost.writeBytes<256*1024);
  observations.push({events:n,ordinary:cost,lastCheckpoint,open,audit,hash});
}
if(assets){
  const root=actual(".obsidian/plugins/hub/recall");
  for(const name of fs.readdirSync(root))if(/^log-[a-f0-9]{64}\.json$/.test(name))
    fs.copyFileSync(path.join(root,name),path.join(assets,"pages",name));
}
const event=owner.lastEvent();
const undo=await measure(()=>owner.undo(event.id,event.at+1));
await restart();
assert.deepEqual(owner.getCard(event.card).schedule,event.before);
await assert.rejects(owner.undo(event.id,event.at+2));
assert.equal((await owner.fullHistory()).memory.events.length,100001);
const result={inputs,host:"Node file-backed DataAdapter, single process, OS cache, no fsync claim",
  migration,identities:cards.length,observations,undo,undoReloaded:true,repeatedUndoRejected:true,ms:performance.now()-start};
fs.writeFileSync(out,JSON.stringify(result,null,2)+"\n",{flag:"wx"});
console.log(result.ms);
