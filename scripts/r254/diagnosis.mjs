import fs from 'node:fs';
import {api,write} from '../r25/api.mjs';
import assert from 'node:assert/strict';
const r=p=>JSON.parse(fs.readFileSync(p));
const root='research/r254/',old='research/r253/',secure=process.env.BASE+'/secure/';
const rows=r(old+'audit-outputs.json').out;
const labelled=new Map(r(old+'panel/rec-gold.json').map(o=>[o.id,o.label]));
const base=r(process.env.PREV+'/secure/audit.json');
const dev=r(root+'dev-outputs.json').out;
const checks=[];
for(const [i,row] of rows.entries()){
  const m=base[i].messages[1].content;
  assert.equal(base[i].id,row.id);
  const oldOut=r(process.env.PREV+'/secure/audit-'+(i+1)+'.out');
  let guarded='invalid';
  try{guarded=api.readAdvice(oldOut.content,m).kind}catch{/* refusal */}
  const x=JSON.parse(r(secure+'dev-'+(i+1)+'.out').content);
  assert.equal(dev[i].id,row.id);
  checks.push({id:row.id,truth:labelled.get(row.id),prior:row.label,guarded,dev:dev[i].label,targets:x.targets.length,raw:x.label});
}
console.log('old decisions changed',checks.filter(x=>x.prior!==x.guarded),'missing second target',checks.filter(x=>x.targets!==2).length);
write(root+'diagnosis.json',checks);
