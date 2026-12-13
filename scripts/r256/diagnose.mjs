import assert from 'node:assert/strict';
import {write,sha} from '../r25/api.mjs';
import {inspect} from './classify.mjs';
import {root,panel,pilot,json} from './queue.mjs';
const cases=panel('dev');
const gold=new Map(json('research/r253/panel/rec-gold.json').map(r=>[r.id,r]));
const rows={},votes={};
for(const arm of ['current','joint','dupe','conflict','dev','glm','schema']){
 const v=arm==='dev'||arm==='glm'||arm==='schema';
 const old=v?json('research/r254/'+arm+'-outputs.json').out:null;
 const results=json(v?'research/r254/'+arm+'-responses.json':'research/r255/'+arm+'-outputs.json');
 const task=v&&arm!=='schema'?'current':arm;
 const list=results.map((r,i)=>{
  const id=v?old[i].id:r.id;
  const input=cases.find(x=>x.id===id);
  if(v)assert.equal(sha(r.content),old[i].sha);
  const x=inspect(r,input.messages[1].content,task);
  return {id,gold:gold.get(id).label,...x};
 });
 assert.equal(new Set(list.map(x=>x.id)).size,arm==='glm'?24:120);
 votes[arm]=new Map(list.map(r=>[r.id,r]));
 const summary=sample=>{
   const counts={};
   for(const r of sample)counts[r.reason]=(counts[r.reason]??0)+1;
   return {counts,metrics:['duplicate','conflict'].map(k=>({
    label:k,tp:sample.filter(x=>x.vote===k&&x.gold===k).length,fp:sample.filter(x=>x.vote===k&&x.gold!==k).length,
    n:sample.filter(x=>x.gold===k).length}))};
 };
 rows[arm]={...summary(list),pilot:summary(list.filter(x=>pilot.includes(x.id))),list};
 console.log(arm,rows[arm].counts);
}
const previous=json('research/r255/rec-score.json');
const losses=[];
for(const [i,pair] of cases.entries()){
 const id=pair.id,a=votes.dupe.get(id),b=votes.conflict.get(id);
 for(const arm of ['joint','current'])assert.equal(previous[arm].decisions[i].vote,votes[arm].get(id).vote);
 const final=previous.split.decisions[i].vote;
 for(const [x,y] of [[a,b],[b,a]])if(x.gold===x.vote&&['duplicate','conflict'].includes(x.vote)&&final!==x.gold)
    losses.push({id,gold:x.gold,other:y.reason,claim:y.claim});
}
console.log(losses);
assert.equal(losses.filter(x=>x.gold==='duplicate').length,2);
const data={rows,losses};
const path=root+'diagnosis.json';
if(process.argv[2]==='save')write(path,data);else assert.deepEqual(json(path),data);
