import fs from "node:fs";
import assert from "node:assert/strict";
import {api,card,write,sha} from "../r25/api.mjs";
const root=process.env.BASE+"/secure/",read=f=>fs.readFileSync(f,"utf8");
const dev=read("research/r25b/challenge.tsv").trim().split("\n").map(row=>{
  const [label,q,a,r,b]=row.split("\t");
  const content=api.pairMaterial([{question:q,answer:a},{question:r,answer:b}].map(card));
  return {label,messages:[{role:"system",content:api.advicePrompt},{role:"user",content}]};
});
assert.equal(dev.length,12);
if(process.argv[2]==="prepare"){
  write(root+"challenge.json",dev.map(({messages},i)=>({id:"c"+(i+1),messages,input:1200,max_tokens:256})));
}else{
  assert.deepEqual(JSON.parse(read(root+"challenge.json")).map(r=>r.messages),dev.map(r=>r.messages));
  const previous=JSON.parse(read("research/r25b/selection.json")).results.slice(0,16);
  function score(phase,inputs,labels){
    const results=inputs.map(({messages},i)=>{
      const {content,usable}=JSON.parse(read(root+phase+"-"+(i+1)+".out"));
      if(phase==="select")assert.equal(sha(content),previous[i].sha);
      let actual="invalid";
      if(usable)try{actual=api.readAdvice(content,messages[1].content).kind;}catch{/* abstain */}
      return {slot:i+1,expected:labels[i],actual,sha:sha(content)};
    });
    const pass=["duplicate","conflict"].every(label=>results.filter(r=>r.expected===label&&r.actual===label).length>=3 &&
      !results.some(r=>r.expected!==label&&r.actual===label));
    return {results,pass};
  }
  const replay=score("select",JSON.parse(read(root+"select.json")).slice(0,16),previous.map(r=>r.expected));
  const challenge=score("challenge",dev,dev.map(r=>r.label));
  write("research/r25b/admission.json",{replay,challenge,admit:replay.pass&&challenge.pass});
  console.log(replay.pass,challenge.pass);
}
