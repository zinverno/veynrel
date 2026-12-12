import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { buildSync } from "esbuild";

const sha = data=>createHash("sha256").update(data).digest("hex");
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const root="research/r23/";
const seal=JSON.parse(fs.readFileSync(root+"seal.json"));
const write=(p,v)=>fs.writeFileSync(p,JSON.stringify(v,null,2)+"\n",{flag:"wx",mode:0o600});
const build=buildSync({stdin:{contents:["pairs","domain/identity","scheduler/fsrs6"]
  .map(mod=>'export * from "./recall/'+mod+'";').join("\n"),resolveDir:process.cwd()},
  bundle:true,platform:"node",format:"esm",write:false});
const code=build.outputFiles[0].contents;
const api=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
const {classifyPair,visitPairs,createRecallCandidate,createInitialSchedule}=api;
const mode=process.argv[2];
assert(["dev","blind","freeze"].includes(mode));
const fingerprint={runtime:sha(code),runner:sha(fs.readFileSync("scripts/r23/pairs.mjs")),
  seal:sha(fs.readFileSync(root+"seal.json")),dev:sha(fs.readFileSync(root+"dev.tsv"))};
if(mode==="freeze"){
  write(root+"freeze-admission.json",fingerprint);
  process.exit();
}
const blind=mode==="blind";
const base=process.env.BASE;
const directory=path.join(base,"independent");
const store=path.join(base,"runs","r23-admission");
function verified(file) {
  const bytes=fs.readFileSync(path.join(directory,file));
  assert.equal(sha(bytes),file==="receipt.json" ? seal.receiptSHA256 : seal.sha256[file]);
  return JSON.parse(bytes);
}
let inputs,collection,gold,links;
if(blind) {
  assert.equal(git("status","--porcelain"),"");
  assert.equal(fingerprint.runtime,JSON.parse(fs.readFileSync(root+"freeze.json")).runtime);
  assert(!fs.existsSync(path.join(base,"runs","r23-sealed","predictions.json")));
  assert.deepEqual(fingerprint,JSON.parse(fs.readFileSync(root+"freeze-admission.json")));
  verified("receipt.json");
  inputs=verified("inputs.json");
  collection=verified("collection.json");
  assert.equal(inputs.length,120);
  assert.equal(collection.length,240);
  fs.mkdirSync(store,{mode:0o700});
} else {
  inputs=[];collection=[];gold=[];links=[];
  fs.readFileSync(root+"dev.tsv","utf8").trim().split("\n").forEach((line,i)=>{
    const [label,q,a,r,b]=line.split("\t"),id=String(i),left={question:q,answer:a},right={question:r,answer:b};
    inputs.push({id,left,right});
    const leftId=sha("left"+id),rightId=sha("right"+id);
    collection.push({...left,id:leftId},{...right,id:rightId});
    gold.push({id,label});
    links.push({id,leftId,rightId});
  });
  assert.equal(inputs.length,40);
  for(let i=0;i<1000;i++) collection.push({id:sha("noise"+i),question:"Course "+(i%8)+" term "+i+"?",answer:"Reading "+i});
  collection.sort((a,b)=>a.id.localeCompare(b.id));
}
function card({question,answer},i) {
  try {
    return {...createRecallCandidate({path:"Index"+i+".md",question,answer}),state:"active",schedule:createInitialSchedule(1),firstSeenAt:1,lastSeenAt:1};
  } catch(error) {
    if(error.message!=="Invalid Recall card text.") throw error;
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
  if(matches.has(k)) assert.equal(matches.get(k),kind);
  matches.set(k,kind);
});
const ms=performance.now()-started;
if(blind) {
  write(path.join(store,"predictions.json"),{fingerprint,provided:[...predicted],routed:[...matches]});
  gold=verified("gold.json");
  links=verified("links.json");
}
const labels=new Map(gold.map(({id,label})=>[id,label]));
const truth=new Map(links.map(({id,leftId,rightId})=>{
  assert(ids.has(leftId) && ids.has(rightId) && leftId!==rightId);
  return [id,pair(ids.get(leftId),ids.get(rightId))];
}));
for(const m of [predicted,labels,truth]) assert.equal(m.size,inputs.length);
const classes=["duplicate","conflict","related","unrelated"];
const histogram=names=>Object.fromEntries(names.map(k=>[k,0]));
const known=new Set(truth.values());
assert.equal(known.size,inputs.length);
const extra=histogram(classes);
for(const [k,v] of matches) if(!known.has(k)) extra[v]++;
function rate(k,n) {
  if(!n) return {n,value:null,ci95:null};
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
  for (const c of classes.slice(0,2)) {
    const tp=confusion[c][c],n=Object.values(confusion[c]).reduce((a,b)=>a+b),pred=classes.reduce((s,k)=>s+confusion[k][c],0);
    assert.equal(n,inputs.length/4);
    metrics[c]={tp,fp:pred-tp,fn:n-tp,precision:rate(tp,pred),recall:rate(tp,n),f1:2*tp/(n+pred),pass:pred>0 && tp/pred>=.95 && tp/n>=.85};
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
if (!blind && process.argv[4]) {
  const model=JSON.parse(fs.readFileSync(process.argv[4])).results;
  assert.equal(model.length,inputs.length);
  model.forEach(({gold},i)=>assert.equal(gold,labels.get(inputs[i].id)));
  result.developmentOnlyModel=report(id=>model[Number(id)].prediction);
}
if(blind) result.predictionsSHA256=sha(fs.readFileSync(path.join(store,"predictions.json")));
write(process.argv[3],result);
console.log(JSON.stringify({retrieval:result.candidates.recall,provided:result.provided.metrics,routed:result.routed.metrics,model:result.developmentOnlyModel?.metrics}));
