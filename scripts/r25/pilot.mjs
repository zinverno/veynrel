import {api,card,defaults,sha,write} from "./api.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
const slots=[
  [["How long is a Mica pass valid after activation?","Two hours."],["When does an activated Mica pass expire?","120 minutes after activation."]],
  [["Is a map required for the Opal walk in fog?","Yes, in fog it is mandatory."],["In fog, can I take the Opal walk without a map?","Yes, a map is optional."]]
];
const source="The Lumen archive lends blue maps for seven days. Only members may borrow blue maps. A blue map can be renewed once if nobody is waiting.";
const gen=api.recallRoles(defaults[1],source,{...api.DEFAULT_GENERATION_OPTIONS,instructions:api.groundedGeneration});
assert.equal(defaults.length,2);
const models=["qwen/qwen3.5-flash-02-23","deepseek/deepseek-v4-pro-0813"];
const bodies=models.flatMap((model,i)=>{
  const route=i?"baidu":"alibaba";
  return [...slots.map(pair=>({system:api.advicePrompt,user:api.pairMaterial(pair.map(([question,answer],j)=>card({question,answer},j)))})),gen].map(({system,user},n)=>{
    const messages=[{role:"system",content:system},{role:"user",content:user}];
    assert(Buffer.byteLength(JSON.stringify(messages))+192 <= (n===2?4500:1200));
    return {model,messages,temperature:0,stream:false,max_tokens:n===2?1600:256,provider:{only:[route],order:[route],allow_fallbacks:false},
      reasoning:{enabled:false,exclude:true},response_format:{type:"json_object"}};
  });
});
const fixture="research/r25/pilot.json";
if(process.argv[2]==="freeze")write(fixture,{bodies,expected:["duplicate","conflict",["seven days","members","once if nobody is waiting"]]});
const frozen=JSON.parse(fs.readFileSync(fixture));
assert.deepEqual(frozen.bodies,bodies);
console.log(sha(fs.readFileSync(fixture)),bodies.map(b=>Buffer.byteLength(JSON.stringify(b.messages))+192));
if(process.argv[2]==="score"){
  const receipts=JSON.parse(fs.readFileSync("research/r25/ledger.json"));
  const collection=slots.flat().map(([question,answer],i)=>card({question,answer},i));
  const links=new Set();
  await api.visitPairs(collection,new AbortController().signal,(i,j)=>links.add([i,j].sort().join(":")));
  const outcomes=[];
  for(const [i,b] of bodies.entries()){
    const n=i%3, material=b.messages[1].content;
    const row={slot:i+1};
    if(n<2)Object.assign(row,{target:frozen.expected[n],local:api.classifyPair(collection[n*2],collection[n*2+1]),retrieved:links.has(n*2+":"+(n*2+1))});
    const digest=receipts.slots[i].responseSHA256;
    if(digest){
      const raw=fs.readFileSync(process.env.BASE+"/secure/result-"+(i+1)+".txt","utf8");
      assert.equal(sha(raw),digest);
      if(n===2){
        const drafts=await api.readDrafts(raw,5,material);
        row.validExcerpts=drafts.length;
      }else{
        try{row.direct=api.readAdvice(raw,material).kind;}catch{row.direct="rejected";}
      }
    }else row.direct=i===0?"rejected-alias":"unknown";
    if(n<2)row.hybrid=row.retrieved?row.direct:"miss";
    outcomes.push(row);
  }
  write("research/r25/pilot-results.json",{collection:4,candidates:links.size,unjudged:links.size-2,outcomes});
}
