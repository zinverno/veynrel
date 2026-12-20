import fs from "node:fs";
import assert from "node:assert/strict";
import {api,card,defaults,sha,write} from "../r25/api.mjs";
const root="research/r25/",read=p=>fs.readFileSync(p,"utf8");
const dev=read(root+"selection.tsv").trim().split("\n").map(row=>{
  const [label,q,a,r,b]=row.split("\t");
  return {label,left:{question:q,answer:a},right:{question:r,answer:b}};
});
for(const label of ["duplicate","conflict","related","unrelated"])assert.equal(dev.filter(x=>x.label===label).length,4);
const src=JSON.parse(read(root+"selection-sources.json"));
assert.equal(src.filter(x=>x.units.length).length,3);
const pack=(system,user)=>[{role:"system",content:system},{role:"user",content:user}];
const pair=({left,right})=>pack(api.advicePrompt,api.pairMaterial([left,right].map(card)));
const size=(messages,pilot)=>Math.max(pilot,Buffer.byteLength(JSON.stringify(messages))+192);
const sources=src.map(({text})=>{
  const roles=api.recallRoles(defaults[1],text,{...api.DEFAULT_GENERATION_OPTIONS,instructions:api.groundedGeneration});
  return pack(roles.system,roles.user);
});
const queue=[...dev.map(pair),...sources];
assert.equal(queue.length,20);
assert.equal(sha(JSON.stringify(queue)),JSON.parse(read(root+"limits.json")).selectionPayload);
const rows=queue.map((messages,i)=>({id:"s"+(i+1),messages,input:size(messages,i<16?1200:4500),max_tokens:i<16?256:1600}));
write(process.env.BASE+"/secure/select.json",rows);
