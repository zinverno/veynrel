import fs from "node:fs";
import assert from "node:assert/strict";
import {api,card,sha} from "./api.mjs";
const read=p=>fs.readFileSync(process.env.PREV+"/"+p);
const seal=JSON.parse(fs.readFileSync("research/r24/pairs-seal.json"));
const files=Object.fromEntries(Object.entries(seal.sha256).map(([name,hash])=>{
  const data=read("independent/"+name);
  assert.equal(sha(data),hash);
  return [name.split(".")[0],JSON.parse(data)];
}));
const {inputs,collection,gold,links}=files;
const old=JSON.parse(read("runs/r24-sealed/predictions.json"));
const prev=new Map(old.provided), routes=new Map(old.routed);
const indices=new Map(collection.map(({id},i)=>[id,i]));
const key=(a,b)=>[a,b].sort((x,y)=>x-y).join(":");
const truth=new Map(links.map(l=>[l.id,key(indices.get(l.leftId),indices.get(l.rightId))]));
const current=new Set();
await api.visitPairs(collection.map(card),new AbortController().signal,(a,b)=>current.add(key(a,b)));
const dev=fs.readFileSync("research/r24/dev.tsv","utf8").trim().split("\n").map(line=>{
  const [label,q,a,r,b]=line.split("\t");
  return {label,left:{question:q,answer:a},right:{question:r,answer:b}};
});
const result={};
for(const [group,rows] of Object.entries({dev,exposed:inputs.map(row=>({...row,label:gold.find(x=>x.id===row.id).label}))})){
  const counts={};
  for(const {left,right,label,id} of rows){
    const c=counts[label]??={n:0,equalAnswer:0,basis:{},correct:0,mixed:0,original:0,now:0};
    const p=api.explainPair(card(left,0),card(right,1));
    c.n++;c.equalAnswer+=+(left.answer===right.answer);
    c.basis[p.basis]=(c.basis[p.basis]??0)+1;
    c.correct+=+(p.kind===label);
    c.mixed+=+(/\p{Script=Cyrillic}/u.test(left.question)!==/\p{Script=Cyrillic}/u.test(right.question));
    if(id){
      assert.equal(p.kind,prev.get(id));
      c.original+=+routes.has(truth.get(id)); c.now+=+current.has(truth.get(id));
      if(process.argv[2]==="miss" && !current.has(truth.get(id)) && ["duplicate","conflict"].includes(label))console.error(left,right);
    }else{delete c.original;delete c.now;}
  }
  result[group]=counts;
}
console.log(JSON.stringify({result,oldUnique:routes.size,newUnique:current.size},null,2));
