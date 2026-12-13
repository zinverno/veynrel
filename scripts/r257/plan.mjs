// Dry run only. Build inputs with no labels. The offline binding tag is never a live request nonce.
import assert from 'node:assert/strict';
import {prepare,instruction} from './evidence.mjs';
import {card,sha,write} from '../r25/api.mjs';
import {json,panel} from '../r256/queue.mjs';
const positives=['duplicate','conflict'];
const old=json('research/r256/qualification.json');
const current=json('research/r256/baseline.json');
const target=old.dev.decisions;
const missed=target.filter(r=>positives.includes(r.label)&&r.label!==r.vote);
const controls=positives.flatMap((k,i)=>target.filter(r=>r.vote===k&&r.label===k).slice(0,i+1));
const falseAlarms=current.dev.decisions.filter(r=>r.vote==='duplicate'&&r.label!==r.vote);
const dense=old.dense.decisions.filter(r=>r.label==='conflict'&&r.vote!==r.label);
const selected=[...dense,...missed,...controls,...falseAlarms].map(r=>r.id);
assert.deepEqual([dense.length,missed.length,controls.length,falseAlarms.length,new Set(selected).size],[5,13,3,3,24]);
const model='z-ai/glm-5.4';
const [route]=json('research/r256/catalog.json')[model];
const output=256;
const cohorts={};
for(const name of ['dev','stability','dense']){
 const assignments=panel(name).map(({id,messages})=>{
  const cards=JSON.parse(messages[1].content);
  const local=cards.map(({question,answers},i)=>{
   assert.equal(answers.length,1);
   return {card:card({question,answer:answers[0]},i),revision:'offline'};
  });
  const {payload,verify}=prepare(local,sha('r257-preview-'+id).slice(0,24));
  const {ticket,fields}=JSON.parse(payload);
  assert.deepEqual(fields.map(group=>group.map(f=>f[1]).join('')),cards.flatMap(c=>[c.question,...c.answers]));
  // No semantic evidence invented from labels. Even all correct addresses alone must abstain.
  const neutral=JSON.stringify({check:[ticket,...Array(9).fill('unclear'),...fields.map(g=>g.map(f=>f[0]))]});
  assert.equal(verify(neutral,local).kind,'abstain');
  const wire=JSON.stringify([{role:'system',content:instruction},{role:'user',content:payload}]);
  return {id,digest:sha(wire),input:Buffer.byteLength(wire)+192,previous:Buffer.byteLength(JSON.stringify(messages))+192,
      fragments:fields.flat().length,neutralBytes:Buffer.byteLength(neutral)};
 });
 assert.equal(new Set(assignments.map(x=>x.digest)).size,120);
 cohorts[name]=assignments;
}
const all=Object.values(cohorts).flat();
assert.equal(new Set(all.map(r=>r.id)).size,360);
const planned=selected.map(id=>all.find(r=>r.id===id));
const reserve=rows=>Math.ceil(rows.reduce((s,row)=>s+1.25*(row.input*Number(route.pricing.prompt)+output*Number(route.pricing.completion)),0)*100)/100;
const data={sent:0,spent:0,model,route:route.provider_name,output,instruction:sha(instruction),
 pilot:selected,firstFiveEstimate:reserve(planned.slice(0,5)),historicalEstimate:reserve(planned),wholeDevelopmentEstimate:reserve(all),cohorts};
const file='research/r257/dry-run.json';
if(process.argv[2]==='save')write(file,data);
else assert.deepEqual(json(file),data);
console.log('360 serialization and abstention controls, zero API calls.',data.historicalEstimate,data.wholeDevelopmentEstimate);
