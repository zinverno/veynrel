import fs from 'node:fs';
import {promptFor,readDecision} from './decision.mjs';
import assert from 'node:assert/strict';
import {api,card,write,sha} from '../r25/api.mjs';
const [phase,mode,task=phase]=process.argv.slice(2);
const root='research/r255/',dir=process.env.BASE+'/';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p));
const panel=phase==='validate'?'research/r252/panel/':'research/r253/panel/';
const cards=new Map(json(panel+'rec-cards.json').map(c=>[c.id,c]));
const prompt=promptFor(task);
const queue=json(panel+'rec-pairs.json').map(({id,leftId,rightId})=>{
 const content=api.pairMaterial([cards.get(leftId),cards.get(rightId)].map(card));
 const messages=[{role:'system',content:prompt},{role:'user',content}];
 const input=Buffer.byteLength(JSON.stringify(messages))+192;
 assert(input<=3500);
 return {id,messages,input,max_tokens:256};
});
assert.equal(queue.length,120);
const file=dir+phase+'.json',plan=root+phase+'-plan.json';
if(mode==='plan'){
 if(phase!=='validate'){
   const prev=new Map(json(process.env.PREV+'/secure/dev.json').map(x=>[x.id,x.messages]));
   assert(queue.every(q=>q.messages[1].content===prev.get(q.id)[1].content&&prompt!==prev.get(q.id)[0].content));
 }
 write(file,queue);
 console.log(phase,queue.length,Math.max(...queue.map(r=>r.input)),sha(prompt));
}else{
 assert.equal(sha(JSON.stringify(queue,null,2)+'\n'),json(plan).sha);
 const path=root+phase+'-outputs.json';
 const out=mode==='save'?queue.map(({id},i)=>{
   const {content,usable}=json(dir+'secure/'+phase+'-'+(i+1)+'.out');
   return {id,content,usable};
 }):json(path);
 assert.equal(out.length,queue.length);
 const decisions=queue.map(({id,messages},i)=>{
   assert.equal(out[i].id,id);
   const {content,usable}=out[i];
   let label='invalid';
   if(usable)try{label=readDecision(content,messages[1].content,task)}catch{/* refusal */}
   return {id,label};
 });
 if(mode==='save')write(path,out);
 console.log(JSON.stringify(decisions));
}
