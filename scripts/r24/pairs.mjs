/** Classify before reading the labels. Never include a path, card ID or link in the question. */
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { buildSync } from "esbuild";

const sha = data=>createHash("sha256").update(data).digest("hex");
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const root="research/r24/";
const write=(p,v)=>fs.writeFileSync(p,JSON.stringify(v,null,2)+"\n",{flag:"wx",mode:0o600});
const mode=process.argv[2];
assert(["dev","blind","freeze","seal"].includes(mode));
const blind=mode==="blind";
const build=buildSync({stdin:{contents:'export { classifyPair,visitPairs } from "./recall/pairs"; export { createRecallCandidate } from "./recall/domain/identity";',
  resolveDir:process.cwd()},bundle:true,platform:"node",format:"esm",write:false,metafile:true});
const code=build.outputFiles[0].contents;
const api=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
const {classifyPair,visitPairs,createRecallCandidate}=api;
const fixture=root+"dev.tsv",runner="scripts/r24/pairs.mjs";
const fingerprint={runtime:sha(code),runner:sha(fs.readFileSync(runner)),dev:sha(fs.readFileSync(fixture)),
  protocol:sha(fs.readFileSync(root+"PROTOCOL.md"))};
const freeze=root+"pairs-freeze.json",seal=root+"pairs-seal.json";
if(mode!=="dev"){
  const scoped=[runner,fixture,root+"PROTOCOL.md",...Object.keys(build.metafile.inputs).filter(f=>f!=="<stdin>")];
  if(mode!=="freeze")scoped.push(freeze);
  if(blind)scoped.push(seal);
  assert.equal(git("status","--porcelain","--",...scoped),"");
  if(mode==="freeze"){
    write(freeze,{head:git("rev-parse","HEAD"),fingerprint});
    process.exit();
  }
  assert.deepEqual(fingerprint,JSON.parse(fs.readFileSync(freeze)).fingerprint);
}
const base=process.env.BASE;
const directory=mode==="dev" ? "" : path.join(base,"independent");
const store=mode==="dev" ? "" : path.join(base,"runs","r24-sealed");
const read=file=>fs.readFileSync(path.join(directory,file));
const files=["inputs.json","collection.json","gold.json","links.json"];
if(mode==="seal") {
  const raw=read("receipt.json"), receipt=JSON.parse(raw);
  assert.equal(receipt.reviewers,1);
  assert.equal(receipt.humanAgreement,false);
  const hashes=Object.fromEntries(files.map(f=>{
    assert.match(receipt.sha256[f],/^[a-f0-9]{64}$/u);
    return [f,receipt.sha256[f]];
  }));
  write(seal,{receiptSHA256:sha(raw),sha256:hashes,reviewers:1,humanAgreement:false});
  process.exit();
}
assert(process.argv[3] && !fs.existsSync(process.argv[3]));
const receipt=blind ? JSON.parse(fs.readFileSync(seal)) : null;
function verified(file) {
  const bytes=read(file);
  assert.equal(sha(bytes),file==="receipt.json" ? receipt.receiptSHA256 : receipt.sha256[file]);
  return JSON.parse(bytes);
}
let inputs,collection,gold,links;
if(blind) {
  verified("receipt.json");
  inputs=verified("inputs.json");
  collection=verified("collection.json");
  assert.equal(inputs.length,120);
  assert.equal(collection.length,240);
  fs.mkdirSync(store,{mode:0o700});
} else {
  inputs=[];collection=[];gold=[];links=[];
  fs.readFileSync(fixture,"utf8").trim().split("\n").forEach((line,i)=>{
    const parts=line.split("\t");
    assert.equal(parts.length,5);
    const [label,q,a,r,b]=parts,id=String(i),left={question:q,answer:a},right={question:r,answer:b};
    inputs.push({id,left,right});
    const leftId=sha("left"+id),rightId=sha("right"+id);
    collection.push({...left,id:leftId},{...right,id:rightId});
    gold.push({id,label});
    links.push({id,leftId,rightId});
  });
  assert.equal(inputs.length,64);
  for(let i=0;i<1000;i++)collection.push({id:sha("noise"+i),question:"Course "+(i%8)+" term "+i+"?",answer:"Reading "+i});
  collection.sort((a,b)=>a.id.localeCompare(b.id));
}
// Only source metadata is needed by visitPairs and classifyPair. No scheduler or timing data.
function card({question,answer},i) {
  try {
    return createRecallCandidate({path:"Index"+i+".md",question,answer});
  } catch(error) {
    if(!/^Invalid Recall card (text|source)\.$/u.test(error.message))throw error;
    return undefined;
  }
}
function pair(i,j){return Math.min(i,j)+":"+Math.max(i,j);}
const ids=new Map(collection.map(({id},i)=>[id,i]));
assert.equal(ids.size,collection.length);
const predicted=new Map(inputs.map(({id,left,right})=>{
  const a=card(left,0),b=card(right,1);
  return [id,a && b ? classifyPair(a,b) : "invalid"];
}));
const accepted=collection.map(card).flatMap((c,i)=>c ? [{c,i}] : []);
const matches=new Map(), counts=Array(collection.length).fill(0);
const started=performance.now();
await visitPairs(accepted.map(v=>v.c),new AbortController().signal,(x,y,kind)=>{
  const i=accepted[x].i,j=accepted[y].i;
  assert(i!==j && ++counts[i]<=12);
  const k=pair(i,j);
  if(matches.has(k))assert.equal(matches.get(k),kind);
  matches.set(k,kind);
});
const ms=performance.now()-started;
if(blind) {
  write(path.join(store,"predictions.json"),{fingerprint,provided:[...predicted],routed:[...matches]});
  gold=verified("gold.json");
  links=verified("links.json");
}
const labels=new Map(gold.map(({id,label})=>[id,label]));
const questions=new Map(inputs.map(({id,left,right})=>[id,[left,right]]));
const truth=new Map(links.map(({id,leftId,rightId})=>{
  assert(ids.has(leftId) && ids.has(rightId) && leftId!==rightId);
  const raw=questions.get(id);
  [leftId,rightId].forEach((key,i)=>{
    const other=collection[ids.get(key)];
    assert(raw[i].question===other.question && raw[i].answer===other.answer,"Unmatched input");
  });
  return [id,pair(ids.get(leftId),ids.get(rightId))];
}));
for(const m of [gold,links])assert.equal(m.length,inputs.length);
for(const m of [predicted,labels,truth])assert.equal(m.size,inputs.length);
assert.equal(new Set(links.flatMap(v=>[v.leftId,v.rightId])).size,2*inputs.length);
const classes=["duplicate","conflict","related","unrelated"];
const histogram=names=>Object.fromEntries(names.map(k=>[k,0]));
const known=new Set(truth.values());
assert.equal(known.size,inputs.length);
const extra=histogram(classes);
for(const [k,v] of matches)if(!known.has(k))extra[v]++;
function rate(k,n) {
  if(!n)return {k,n,value:null,ci95:null};
  const z=1.959964,p=k/n,d=1+z*z/n,m=(p+z*z/(2*n))/d,h=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/d;
  return {k,n,value:p,ci95:[Math.max(0,m-h),Math.min(1,m+h)]};
}
function report(predict){
  const confusion=Object.fromEntries(classes.map(c=>[c,histogram([...classes,"miss","invalid"])]));
  for (const {id} of inputs) {
    const label=labels.get(id),v=predict(id);
    assert(classes.includes(label) && Object.hasOwn(confusion[label],v));
    confusion[label][v]++;
  }
  const metrics={};
  for (const c of classes) {
    const tp=confusion[c][c],n=Object.values(confusion[c]).reduce((a,b)=>a+b),pred=classes.reduce((s,k)=>s+confusion[k][c],0);
    assert.equal(n,inputs.length/4);
    if(classes.indexOf(c)<2)metrics[c]={tp,fp:pred-tp,fn:n-tp,precision:rate(tp,pred),recall:rate(tp,n),f1:2*tp/(n+pred),pass:pred>0 && tp/pred>=.95 && tp/n>=.85};
  }
  return {confusion,metrics};
}
const result={head:git("rev-parse","HEAD"),fingerprint,blind,cards:collection.length,admitted:accepted.length,pairs:inputs.length,
  candidates:{unique:matches.size,maxDirected:Math.max(...counts),unjudged:extra,ms,recall:{}},
  provided:report(id=>predicted.get(id)),routed:report(id=>matches.get(truth.get(id)) ?? "miss")};
for(const c of classes){
  const subset=[...truth].filter(([id])=>labels.get(id)===c);
  result.candidates.recall[c]=rate(subset.filter(([,k])=>matches.has(k)).length,subset.length);
}
if(blind) {
  result.predictionsSHA256=sha(fs.readFileSync(path.join(store,"predictions.json")));
  result.receiptSHA256=receipt.receiptSHA256;
} else {
  result.misses=inputs.map(({id})=>({row:Number(id)+1,expected:labels.get(id),provided:predicted.get(id),
    routed:matches.get(truth.get(id)) ?? "miss"})).filter(v=>v.expected!==v.provided || v.expected!==v.routed);
}
write(process.argv[3],result);
console.log(JSON.stringify({retrieval:result.candidates.recall,provided:result.provided.metrics,routed:result.routed.metrics}));
