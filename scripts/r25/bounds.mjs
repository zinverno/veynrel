import fs from "node:fs";
import assert from "node:assert/strict";
import {api,card,defaults,sha,write} from "./api.mjs";
const root="research/r25/",read=p=>fs.readFileSync(p,"utf8");
const dev=read(root+"selection.tsv").trim().split("\n").map(row=>{
  const [label,q,a,r,b]=row.split("\t");
  return {label,left:{question:q,answer:a},right:{question:r,answer:b}};
});
for(const label of ["duplicate","conflict","related","unrelated"])assert.equal(dev.filter(x=>x.label===label).length,4);
const src=JSON.parse(read(root+"selection-sources.json"));
assert.equal(src.filter(x=>x.units.length).length,3);
const frozen=JSON.parse(read(root+"control-freeze.json"));
const bytes=read(process.env.BASE+"/independent/inputs.json");
assert.equal(sha(bytes),frozen.sha256["inputs.json"]);
const pack=(system,user)=>[{role:"system",content:system},{role:"user",content:user}];
const pair=({left,right})=>pack(api.advicePrompt,api.pairMaterial([left,right].map(card)));
const size=(messages,pilot)=>Math.max(pilot,Buffer.byteLength(JSON.stringify(messages))+192);
const bound=(entries,input,output)=>{
  const sizes=entries.map(e=>size(e,input));
  return {assigned:sizes.length,maximum:Math.max(...sizes),abovePilot:sizes.filter(x=>x>input).length,input:sizes.reduce((a,b)=>a+b),output:output*sizes.length};
};
const sources=src.map(({text})=>{
  const roles=api.recallRoles(defaults[1],text,{...api.DEFAULT_GENERATION_OPTIONS,instructions:api.groundedGeneration});
  return pack(roles.system,roles.user);
});
const queue=[...dev.map(pair),...sources];
assert.equal(queue.length,20);
write(root+"limits.json",{selection:bound(dev.map(pair),1200,256),sources:bound(sources,4500,1600),
  audit:bound(JSON.parse(bytes).map(pair),1200,256),selectionPayload:sha(JSON.stringify(queue))});
