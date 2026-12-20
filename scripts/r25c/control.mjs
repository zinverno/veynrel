/** Frozen, offline control. No credentials, transport or access to gold in preparation. */
import fs from "node:fs";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {api,card,runtime,sha,write} from "../r25/api.mjs";
import {engine} from "./semantic.mjs";
import {retrieve} from "./retrieval.mjs";
const base=process.env.BASE,dir=base+"/independent/",root="research/r25c/",store=base+"/runs/closed",secure=base+"/secure/";
const read=f=>fs.readFileSync(f),json=f=>JSON.parse(read(f));
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const receipt=sha(read(dir+"receipt.json"));
assert.equal(receipt,"4287829baec17a858e24675a895de6974bea639b3e5dab257013ae03c3ab972f");
const files=["scripts/r25/api.mjs","scripts/r25c/control.mjs","scripts/r25c/retrieval.mjs","scripts/r25c/score.py","scripts/r25b/embed.py","scripts/r25c/semantic.mjs",
  "recallPairCloud.ts","recallPairLedger.ts","health/ui/renderRecallLibrary.ts",root+"PROTOCOL.md",root+"replay-property.json"];
const weights=execFileSync("sha256sum",[process.env.LOCAL_MINILM+"/model.safetensors"],{encoding:"utf8"}).split(" ")[0];
assert.equal(weights,"eaa086f0ffee582aeb45b36e34cdd1fe2d6de2bef61f8a559a1bbc9bd955917b");
const proof={receipt,hashes:json(dir+"receipt.json").sha256,files:Object.fromEntries(files.map(f=>[f,sha(read(f))])),
  engine,runtime,weights,prompt:sha(api.advicePrompt),build:sha(read("main.js")),
  model:"deepseek/deepseek-v4-pro-0813",only:["baidu"],temperature:0,output:256,precision:.95,recall:.85};
const freeze=root+"freeze.json",mode=process.argv[2];
assert(json(root+"replay-property.json").admit);
assert.equal(git("status","--porcelain","--",...files,"recall"),"");
if(mode==="freeze"){
  write(freeze,{head:git("rev-parse","HEAD"),proof});
  process.exit();
}
assert(sha(JSON.stringify(json(freeze).proof))===sha(JSON.stringify(proof)));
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
if(mode==="prepare"){
  const inputs=load("inputs"),collection=load("collection");
  assert.equal(inputs.length,120);assert.equal(collection.length,240);
  assert.equal(new Set(inputs.map(x=>x.id)).size,120);
  const primary=await retrieve(collection),groups={};
  for(const name of ["dense","mixed"]){
    const cards=load(name);
    assert(new Set(cards.map(c=>c.note)).size<cards.length);
    const graph=await retrieve(cards);
    const local={};
    for(let i=0;i<cards.length;i++)for(let j=i+1;j<cards.length;j++)
      local[key(i,j)]=payload({left:cards[i],right:cards[j]},key(i,j)).local;
    groups[name]={graph,local,notes:new Set(cards.map(c=>c.note)).size};
  }
  const direct=inputs.map(row=>payload(row,row.id));
  const queue=[],seen=new Set();
  const reserve=r=>(r.input*.00008274389131008+256*.00024823167393024)*1.25;
  const total=()=>queue.reduce((sum,r)=>sum+reserve(r),0);
  for(const {request} of direct)if(request){
    assert(!seen.has(sha(JSON.stringify(request.messages))));
    queue.push(request);seen.add(sha(JSON.stringify(request.messages)));
  }
  assert(total()<=36);
  const main=queue.length;
  fs.mkdirSync(store,{mode:0o700});
  write(store+"/local.json",{primary,groups,direct:Object.fromEntries(direct.map(x=>[x.id,x.local]))});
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
