import fs from "node:fs";
import assert from "node:assert/strict";
import {api,sha,write} from "../r25/api.mjs";
const dir=process.env.BASE+"/secure/",read=f=>fs.readFileSync(f,"utf8");
const queue=JSON.parse(read(dir+"select.json"));
assert.equal(sha(JSON.stringify(queue.map(r=>r.messages))),JSON.parse(read("research/r25/limits.json")).selectionPayload);
const truth=read("research/r25/selection.tsv").trim().split("\n").map(row=>row.split("\t")[0]);
const sources=JSON.parse(read("research/r25/selection-sources.json"));
const results=[];
for(const [i,row] of queue.entries()){
  const {content,usable}=JSON.parse(read(dir+"select-"+(i+1)+".out"));
  const value={slot:i+1,sha:sha(content),expected:truth[i],actual:"invalid"};
  if(usable)try{
    if(i<16)value.actual=api.readAdvice(content,row.messages[1].content).kind;
    else{
      const data=JSON.parse(content);
      if(data.version===1&&Object.keys(data).length===2&&Array.isArray(data.cards)&&!data.cards.length)value.actual="abstain";
      else{
        const drafts=await api.readDrafts(content,api.DEFAULT_GENERATION_OPTIONS.count,sources[i-16].text);
        assert(drafts.length&&drafts.every(d=>d.evidence));
        value.actual="anchored";
        value.cards=drafts.map(d=>({line:d.line,quote:d.evidence.quote}));
      }
    }
  }catch{/* An invalid response never counts as a positive or abstention. */}
  results.push(value);
}
const gates=["duplicate","conflict"].map(label=>({label,tp:results.filter(x=>x.expected===label&&x.actual===label).length,
  fp:results.filter(x=>x.expected!==label&&x.actual===label).length}));
const audit=gates.every(x=>x.tp>=3&&x.fp===0);
const format=results.slice(16).every((x,i)=>x.actual===(i===3?"abstain":"anchored"));
write("research/r25b/selection.json",{gates,audit,format,results});
console.log({gates,audit,format},results.slice(16));
