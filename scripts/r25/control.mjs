/** Offline once-only control. Write predictions before loading the class key or assignment links. */
import fs from "node:fs";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {api,card,runtime,sha,write} from "./api.mjs";
const root="research/r25/",base=process.env.BASE;
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const read=f=>fs.readFileSync(f);
const json=f=>JSON.parse(read(f));
const dir=base+"/independent/",file=root+"control-freeze.json";
const receiptSHA256="0c1d29e5c45ee4ab407813b9e8fbc1cd9db6f9fd1b6904d8dd60190ef46ff988";
const files=["scripts/r25/api.mjs","scripts/r25/control.mjs",root+"PROTOCOL.md",root+"pilot.json","recallPairCloud.ts","recallPairLedger.ts","routerAiTransport.ts"];
const fingerprint={runtime,files:Object.fromEntries(files.map(f=>[f,sha(read(f))])),prompt:sha(api.advicePrompt),plugin:sha(read("main.js"))};
const policy={model:"deepseek/deepseek-v4-pro-0813",only:["baidu"],fallbacks:false,temperature:0,reasoning:false,
  format:"json_object",output:256,precision:.95,recall:.85,k:12,rerank:"local",live:"NOT_RUN",additionalSpend:0};
assert.equal(git("status","--porcelain","--",...files,"recall"),"");
assert.equal(sha(read(dir+"receipt.json")),receiptSHA256);
const receipt=json(dir+"receipt.json");
assert.equal(receipt.reviewers,1);assert.equal(receipt.humanAgreement,false);
if(process.argv[2]==="freeze"){
  write(file,{codeHead:git("rev-parse","HEAD"),fingerprint,receiptSHA256,sha256:receipt.sha256,policy});
  process.exit();
}
assert.equal(process.argv[2],"once");
assert.equal(git("status","--porcelain","--",file),"");
const locked=json(file);
assert.deepEqual(locked,{...locked,fingerprint,policy,receiptSHA256,sha256:receipt.sha256});
const load=name=>{
  const data=read(dir+name+".json");
  assert.equal(sha(data),locked.sha256[name+".json"]);
  return JSON.parse(data);
};
const inputs=load("inputs"),collection=load("collection");
assert.equal(inputs.length,120);assert.equal(collection.length,240);
const store=base+"/runs/closed-control";fs.mkdirSync(store,{mode:0o700});
function parse(c,i){
  try{return card(c,i);}catch(e){if(!/^Invalid Recall card (text|source)\.$/u.test(e.message))throw e;return undefined;}
}
const direct=new Map(inputs.map(({id,left,right})=>{
  const a=parse(left,0),b=parse(right,1);
  return [id,a&&b?api.classifyPair(a,b):"invalid"];
}));
const cards=collection.map(parse);
const usable=cards.flatMap((c,i)=>c?[{c,i}]:[]);
const routes=new Map(),directed=Array(collection.length).fill(0);
const key=(a,b)=>a<b?a+":"+b:b+":"+a;
const start=performance.now();
await api.visitPairs(usable.map(x=>x.c),new AbortController().signal,(x,y,kind,exact)=>{
  const i=usable[x].i,j=usable[y].i;
  assert(i!==j && ++directed[i]<=policy.k);
  const k=key(i,j);
  if(routes.has(k))assert.equal(routes.get(k).kind,kind);
  routes.set(k,{kind,exact});
});
const ms=performance.now()-start;
const path=store+"/predictions.json";
write(path,{direct:[...direct],routes:[...routes]});
const gold=load("gold"),links=load("links");
assert.equal(gold.length,120);assert.equal(links.length,120);
const ids=new Map(collection.map(({id},i)=>[id,i]));
const pairs=new Map(links.map(({id,leftId,rightId})=>{
  assert(ids.has(leftId)&&ids.has(rightId)&&leftId!==rightId);
  return [id,key(ids.get(leftId),ids.get(rightId))];
}));
const judged=new Set(pairs.values());
assert.equal(ids.size,240);assert.equal(judged.size,120);assert.equal(direct.size,120);
const rows=gold.map(({id,label,lang})=>{
  assert(direct.has(id)&&pairs.has(id));
  const found=routes.get(pairs.get(id));
  return {label,lang,direct:direct.get(id),retrieved:!!found,end:found?.kind??"missing",exact:!!found?.exact};
});
function interval(k,n){
  if(!n)return {k,n,value:null,ci95:null};
  const p=k/n,z=1.96,t=z*z/n,mid=(p+t/2)/(1+t),diff=z*Math.sqrt((p*(1-p)+t/4)/n)/(1+t);
  return {k,n,value:p,ci95:[Math.max(0,mid-diff),Math.min(1,mid+diff)]};
}
const count=(rows,predicate)=>rows.filter(predicate).length;
const byClass={};
for(const label of ["duplicate","conflict","related","unrelated"]){
  const pos=rows.filter(x=>x.label===label);
  assert.equal(pos.length,30);
  function measure(name){
    const hits=count(pos,x=>x[name]===label);
    const predicted=count(rows,x=>x[name]===label);
    const precision=interval(hits,predicted),recall=interval(hits,pos.length);
    return {precision,recall,fp:predicted-hits,fn:pos.length-hits,passes:precision.value>=policy.precision && recall.value>=policy.recall};
  }
  const languages={};
  for(const lang of ["ru","en","mixed"]){
    const part=pos.filter(x=>x.lang===lang);
    assert.equal(part.length,lang==="mixed"?6:12);
    languages[lang]={n:part.length,found:count(part,x=>x.retrieved),correct:count(part,x=>x.end===label)};
  }
  byClass[label]={retrieved:interval(count(pos,x=>x.retrieved),pos.length),exact:count(pos,x=>x.exact),
    supplied:measure("direct"),routed:measure("end"),languages};
}
const template=json(root+"pilot.json").bodies[3];
const unjudged={};
let eligible=0,exact=0;
for(const [k,v] of routes){
  if(!judged.has(k))unjudged[v.kind]=(unjudged[v.kind]??0)+1;
  if(v.exact){exact++;continue;}
  const material=api.pairMaterial(k.split(":").map(i=>cards[Number(i)]));
  const body={...template,messages:[{role:"system",content:api.advicePrompt},{role:"user",content:material}]};
  if(Buffer.byteLength(JSON.stringify(body))+512<=3500)eligible++;
}
const summary={receiptSHA256,freeze:sha(read(file)),predictions:sha(read(path)),fingerprint,policy,
  assigned:rows.length,admitted:usable.length,candidates:routes.size,ms,maxDirected:Math.max(...directed),unjudged,exact,
  possibleSingleApprovals:eligible,reserveIfAllApprovedRUB:eligible*45/100,byClass,paidRequests:0,humanReview:false};
write(root+"independent.json",summary);
