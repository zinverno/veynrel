import fs from 'node:fs';
import {readNamed} from "./named.mjs";
import assert from 'node:assert/strict';
import {api,card,write,sha} from '../r25/api.mjs';
const [phase,mode]=process.argv.slice(2);
assert(['dev','glm','schema','audit'].includes(phase));
const root='research/r254/',dir=process.env.BASE+'/';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p));
const dev=phase!=='audit',panel=dev?'research/r253/panel/':dir+'inputs/';
const cards=new Map(json(panel+'rec-cards.json').map(c=>[c.id,c]));
let pairs=json(panel+'rec-pairs.json');
const named=['schema','audit'].includes(phase);
const prompt=read('scripts/r254/'+(named?'schema':'contract')+'.txt').trim();
if(!dev)assert.equal(prompt,api.advicePrompt);
const gold=dev?json(panel+'rec-gold.json'):[];
const labels=new Map(gold.map(r=>[r.id,r.label]));
const prior=json('research/r253/audit-outputs.json').out;
const hard=new Set(prior.filter(r=>r.label==='invalid'||(r.label!==labels.get(r.id)&&['conflict','duplicate'].includes(r.label))).map(r=>r.id));
const common=gold.filter(r=>hard.has(r.id));
for(const [k,n] of Object.entries({duplicate:6,conflict:6,related:9,unrelated:3})){
  const rest=gold.filter(x=>x.label===k&&!hard.has(x.id)).sort((a,b)=>sha('254'+a.id).localeCompare(sha('254'+b.id)));
  common.push(...rest.slice(0,n-common.filter(r=>r.label===k).length));
}
if(dev)assert.equal(common.length,24);
const selected=r=>common.some(x=>x.id===r.id);
if(phase==='glm')pairs=pairs.filter(selected);
const queue=pairs.map(({id,leftId,rightId})=>{
 const content=api.pairMaterial([cards.get(leftId),cards.get(rightId)].map(card));
 const messages=[{role:'system',content:prompt},{role:'user',content}];
 const input=Buffer.byteLength(JSON.stringify(messages))+192;
 assert(input<=2750);
 return {id,messages,input,max_tokens:256};
});
assert.equal(queue.length,phase==='glm'?24:120);
const file=dir+phase+'.json',plan=root+phase+'-plan.json';
if(mode==='plan'){
 if(dev){
   const previous=new Map(json(process.env.PREV+'/secure/audit.json').map(x=>[x.id,x.messages]));
   assert(queue.every(q=>q.messages[1].content===previous.get(q.id)[1].content&&prompt!==previous.get(q.id)[0].content));
 }
 write(file,queue);
 console.log(phase,queue.length,Math.max(...queue.map(r=>r.input)),sha(prompt));
}else{
 assert.equal(sha(read(file)),json(plan).sha);
 assert.deepEqual(json(file),queue);
 const validate=phase==='schema'?readNamed:dev?(await import(dir+'pre-schema.mjs')).readAdvice:api.readAdvice;
 const out=queue.map(({id,messages},i)=>{
   const {content,usable}=json(dir+'secure/'+phase+'-'+(i+1)+'.out');
   let label='invalid';
   if(usable)try{label=validate(content,messages[1].content).kind}catch{/* refusal */}
   return {id,label,sha:sha(content)};
 });
 const result={out};
 if(dev){
   const summarize=rows=>['duplicate','conflict'].map(k=>({tp:rows.filter(r=>r.label===k&&labels.get(r.id)===k).length,fp:rows.filter(r=>r.label===k&&labels.get(r.id)!==k).length,n:rows.filter(r=>labels.get(r.id)===k).length}));
   result.prior=summarize(prior.filter(r=>phase!=='glm'||selected(r)));
   result.candidate=summarize(out);
   result.common=summarize(out.filter(selected));
   result.pass=phase!=='glm'&&result.candidate.every(x=>x.n===30&&x.tp/x.n>=.85&&x.tp/(x.tp+x.fp)>=.95);
   console.log(result.prior,result.candidate,result.common,result.pass);
 }
 write(root+phase+'-outputs.json',result);
}
