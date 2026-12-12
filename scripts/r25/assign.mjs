/** Prepare local, opaque assignments only. There is deliberately no transport. */
import fs from "node:fs";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import {randomUUID,randomInt} from "node:crypto";
import {api,defaults,sha,write} from "./api.mjs";
const prior="75a937263eddd57bc5179aec96779aab43648fd4";
const read=p=>fs.readFileSync(p,"utf8");
const old=p=>execFileSync("git",["show",prior+":"+p],{encoding:"utf8"});
const roles=s=>s.slice(s.indexOf("export function recallRoles("),s.indexOf("export async function manualInsertion("));
assert.equal(roles(old("recall/authoring.ts")),roles(read("recall/authoring.ts")));
assert.equal(old("i18n.ts"),read("i18n.ts"));
const root=process.env.BASE+"/secure/recq/",panel=process.env.OLD+"/private-holdout/";
const proof=JSON.parse(read("research/r25/recq.json"));
for(const [file,digest] of Object.entries(proof.verified))assert.equal(sha(fs.readFileSync(panel+file)),digest);
const cases=read(panel+"inputs/sources.jsonl").trim().split("\n").map(line=>JSON.parse(line));
assert.equal(cases.length,96);
const shuffle=values=>{
  const rows=[...values];
  for(let n=rows.length;n>1;n--){const j=randomInt(n);[rows[j],rows[n-1]]=[rows[n-1],rows[j]];}
  return rows;
};
const assignments=[],key=[],limits={baseline:[],grounded:[]};
for(const c of shuffle(cases)){
  const source=api.prepareRecallSource(c.text);
  for(const arm of shuffle(["baseline","grounded"])){
    const opts={...api.DEFAULT_GENERATION_OPTIONS,count:c.max_cards,instructions:arm==="baseline"?"":api.groundedGeneration};
    assert(Number.isInteger(opts.count)&&opts.count>0&&opts.count<=15);
    const {system,user}=api.recallRoles(defaults[1],source,opts);
    const messages=[{role:"system",content:system},{role:"user",content:user}];
    assert(!JSON.stringify(messages).includes(c.case_id));
    const input=Math.max(4500,Buffer.byteLength(JSON.stringify(messages))+192);
    const id=randomUUID();
    limits[arm].push(input);
    assignments.push({id,messages,input,max_tokens:1600});
    key.push({id,arm,case_id:c.case_id,max_cards:c.max_cards,status:"not_run"});
  }
}
fs.mkdirSync(root,{mode:0o700});
write(root+"queue.json",assignments);
write(root+"mapping.json",key);
for(const n of [1,2])write(root+"order-"+n+".json",shuffle(key.map(x=>x.id)));
const files=["queue.json","mapping.json","order-1.json","order-2.json"];
const bounds=Object.fromEntries(Object.entries(limits).map(([k,a])=>[k,{assigned:a.length,abovePilot:a.filter(n=>n>4500).length,
  maximum:Math.max(...a),input:a.reduce((x,y)=>x+y),output:1600*a.length}]));
write("research/r25/assignments.json",{baseline:prior,locale:"en",template:sha(roles(read("recall/authoring.ts"))),
  optionalInstruction:sha(api.groundedGeneration),bounds,sha256:Object.fromEntries(files.map(f=>[f,sha(read(root+f))])),
  sent:0,reviewers:0,observations:0});
