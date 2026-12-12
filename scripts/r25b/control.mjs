/** Frozen, offline control. No credentials, transport or access to gold in preparation. */
import fs from "node:fs";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {api,card,runtime,sha,write} from "../r25/api.mjs";
import {indexLeads,engine} from "./semantic.mjs";
const base=process.env.BASE,dir=base+"/independent/",root="research/r25b/",store=base+"/runs/closed",secure=base+"/secure/";
const read=f=>fs.readFileSync(f),json=f=>JSON.parse(read(f));
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const receipt=sha(read(dir+"receipt.json"));
assert.equal(receipt,"5887003187db218c67034fbd4dc65fa4401efdf9595ee813560335667b6fb659");
const files=["scripts/r25/api.mjs","scripts/r25b/control.mjs","scripts/r25b/score.py","scripts/r25b/embed.py","scripts/r25b/semantic.mjs",
  "recallPairCloud.ts","recallPairLedger.ts","health/ui/renderRecallLibrary.ts",root+"PROTOCOL.md",root+"admission.json"];
const weights=execFileSync("sha256sum",[process.env.LOCAL_MINILM+"/model.safetensors"],{encoding:"utf8"}).split(" ")[0];
assert.equal(weights,"eaa086f0ffee582aeb45b36e34cdd1fe2d6de2bef61f8a559a1bbc9bd955917b");
const proof={receipt,hashes:json(dir+"receipt.json").sha256,files:Object.fromEntries(files.map(f=>[f,sha(read(f))])),
  engine,runtime,weights,prompt:sha(api.advicePrompt),build:sha(read("main.js")),
  model:"deepseek/deepseek-v4-pro-0813",only:["baidu"],temperature:0,output:256,precision:.95,recall:.85};
const freeze=root+"freeze.json",mode=process.argv[2];
assert(json(root+"admission.json").admit);
assert.equal(git("status","--porcelain","--",...files,"recall"),"");
if(mode==="freeze"){
  write(freeze,{head:git("rev-parse","HEAD"),proof});
  process.exit();
}
assert.deepEqual(json(freeze).proof,proof);
assert.equal(git("status","--porcelain","--",freeze),"");
const load=name=>{
  const data=read(dir+name+".json");
  assert.equal(sha(data),proof.hashes[name+".json"]);
  return JSON.parse(data);
};
const key=(a,b)=>a<b?a+":"+b:b+":"+a;
const payload=({left,right},id)=>{
  let cards;
  try{cards=[left,right].map(card);}catch{return {id,local:"invalid"};}
  const local=api.classifyPair(...cards);
  const messages=[{role:"system",content:api.advicePrompt},{role:"user",content:api.pairMaterial(cards)}];
  const input=Math.max(1200,Buffer.byteLength(JSON.stringify(messages))+192);
  if(input+650>3500)return {id,local};
  return {id,local,request:{id,messages,input,max_tokens:256}};
};
async function retrieve(collection){
  const valid=collection.flatMap((c,i)=>{
    try{return [{i,card:card(c,i)}];}catch{return [];}
  });
  const cards=valid.map(v=>v.card),routes={};
  const get=(i,j)=>{
    assert(i!==j);
    return routes[key(valid[i].i,valid[j].i)]??={};
  };
  const n=cards.map(()=>0);
  await api.visitPairs(cards,new AbortController().signal,(i,j,kind,exact,priority)=>{
    const hit=get(i,j);
    hit.full=true;hit.local=kind;
    assert(++n[i]<=12);
    assert.equal(priority,n[i]<=2||kind==="duplicate"||kind==="conflict");
    if(priority)hit.focus=hit.indexed=true;
  });
  const leads=indexLeads(cards);
  for(const [i,items] of leads.entries()){
    if(!items.length||items[0].score<=0)continue;
    const j=items[0].j;
    const hit=get(i,j);
    hit.indexed=hit.semantic=true;
    hit.local??=api.classifyPair(cards[i],cards[j]);
  }
  return {admitted:cards.length,routes};
}
if(mode==="prepare"){
  const inputs=load("inputs"),collection=load("collection"),compact=load("compact");
  assert.equal(inputs.length,120);assert.equal(collection.length,240);assert.equal(compact.length,20);
  assert.equal(new Set(inputs.map(x=>x.id)).size,120);
  const primary=await retrieve(collection),small=await retrieve(compact);
  const direct=inputs.map(row=>payload(row,row.id));
  const queue=[],seen=new Set();
  const reserve=r=>(r.input*.00008274389131008+256*.00024823167393024)*1.25;
  const total=()=>queue.reduce((sum,r)=>sum+reserve(r),0);
  for(const {request} of direct)if(request){
    assert(!seen.has(sha(JSON.stringify(request.messages))));
    queue.push(request);seen.add(sha(JSON.stringify(request.messages)));
  }
  assert(total()<=30);
  const main=queue.length;
  const local={};
  for(let i=0;i<20;i++)for(let j=i+1;j<20;j++){
    const c=payload({left:compact[i],right:compact[j]},key(i,j));
    local[c.id]=c.local;
  }
  const sample=Object.keys(small.routes).filter(k=>small.routes[k].indexed).sort((a,b)=>sha(a).localeCompare(sha(b))).slice(0,12);
  for(const k of sample){
    const [i,j]=k.split(":").map(Number);
    const {request}=payload({left:compact[i],right:compact[j]},"c-"+k);
    if(!request||seen.has(sha(JSON.stringify(request.messages)))||total()+reserve(request)>30)continue;
    queue.push(request);seen.add(sha(JSON.stringify(request.messages)));
  }
  fs.mkdirSync(store,{mode:0o700});
  write(store+"/local.json",{primary,small,local,direct:Object.fromEntries(direct.map(x=>[x.id,x.local]))});
  write(secure+"audit.json",queue);
  write(root+"plan.json",{main,sample:queue.length-main,upper:total(),queue:sha(read(secure+"audit.json")),local:sha(read(store+"/local.json"))});
}else if(mode==="predict"){
  const plan=json(root+"plan.json");
  assert.equal(sha(read(secure+"audit.json")),plan.queue);
  assert.equal(sha(read(store+"/local.json")),plan.local);
  const rows=json(secure+"audit.json").map(({id,messages},i)=>{
    const path=secure+"audit-"+(i+1)+".out";
    const {content,usable}=fs.existsSync(path)?json(path):{content:"",usable:false};
    let label="invalid";
    if(usable)try{label=api.readAdvice(content,messages[1].content).kind;}catch{/* rejection */}
    return {id,label,sha:sha(content)};
  });
  write(store+"/predictions.json",rows);
  console.log(sha(read(store+"/predictions.json")));
}else throw Error("freeze, prepare or predict");
