// Offline only. Reconstruct the exact R25.5 joint requests. Never load the sealed panel here.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {api,card,write,sha} from '../r25/api.mjs';
import {promptFor} from '../r255/decision.mjs';
export const json=file=>JSON.parse(fs.readFileSync(file));
export const root='research/r256/';
export const pilot=json('research/r254/glm-outputs.json').out.map(r=>r.id);
export const prompt=promptFor('joint');
export function panel(arm){
 const path='research/'+(arm==='stability'?'r252':'r253')+'/panel/'+(arm==='dense'?'dense':'rec');
 const cards=json(path+'-cards.json');
 const pairs=json(path+'-pairs.json');
 const byId=new Map(cards.map(c=>[c.id,c]));
 assert.equal(byId.size,cards.length);
 assert.equal(pairs.length,120);
 return pairs.map(({id,leftId,rightId})=>{
   const content=api.pairMaterial([byId.get(leftId),byId.get(rightId)].map(card));
   const messages=[{role:'system',content:prompt},{role:'user',content}];
   return {id,messages,input:Buffer.byteLength(JSON.stringify(messages))+192,max_tokens:256};
 });
}
export function batch(name){
 const [,model,arm,n]=/^(glm|kimi)-(pilot|limit|dev|stability|dense)-(\d+)$/.exec(name);
 const offset=Number(n);
 let rows=panel(arm);
 if(['pilot','dev','limit'].includes(arm)){
  assert.equal(sha(JSON.stringify(rows,null,2)+'\n'),json('research/r255/joint-plan.json').sha);
  rows=rows.filter(x=>pilot.includes(x.id)===(arm!=='dev'));
  if(arm==='limit')rows.forEach(x=>x.max_tokens=512);
  assert.equal(rows.length,arm==='dev'?96:24);
 }
 assert(offset%24===0&&offset<rows.length);
 return {model,arm,rows:rows.slice(offset,offset+24)};
}
if(process.argv[2]==='plan'){
 const name=process.argv[3],{rows}=batch(name);
 assert.equal(new Set(rows.map(r=>r.id)).size,24);
 write(process.env.BASE+'/'+name+'.json',rows);
 console.log(name,rows.length,sha(prompt));
}
