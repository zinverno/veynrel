// Re-evaluate only recorded messages. Counterfactuals are necessary-condition counts,
// never new labels, and have no access to the gold key.
import assert from 'node:assert/strict';
import {api,sha,write} from '../r25/api.mjs';
import {inspect} from '../r256/classify.mjs';
import {batch,panel,json} from '../r256/queue.mjs';
import {tasks} from '../r255/decision.mjs';
const read=p=>json('research/'+p+'.json');
const positive=['duplicate','conflict'];
const labels={D:'duplicate',C:'conflict',R:'related',U:'unrelated'};
const archived=['r25-pilot','r25b-select','r25b-challenge','r25b-audit','r25b-audit-sample','r25c-dev-prior','r25c-dev-new','r25c-qualification'];
function assess(answer,material,task) {
 const cards=JSON.parse(material);
 const hist=task==='legacy';
 const found=hist?{vote:answer.original,reason:'archived'}:inspect(answer,material,task);
 const {vote,reason}=found;
 const base={vote,reason};
 if(!answer.usable)return {...base,barrier:answer.finish==='length'?'length':'transport'};
 let v;
 try{v=JSON.parse(answer.content);}catch{return {...base,barrier:'serialization'};}
 if(!v || typeof v!=='object' || Array.isArray(v))return {...base,barrier:'schema'};
 const flags=tasks[task];
 const yes=flags?.filter(f=>v[f]===true);
 const claim=flags?flags.every(f=>typeof v[f]==='boolean') && yes.length<=1?yes[0]??'negative':null:labels[v.label]??null;
 const quotes=Array.isArray(v.quotes)&&v.quotes.length===4&&v.quotes.every(q=>typeof q==='string' && q.length<=300 && /[\p{L}\p{N}]/u.test(q));
 const badQuotes=quotes?v.quotes.flatMap((q,i)=>(i%2?cards[i>>1].answers:[cards[i>>1].question]).some(s=>s.includes(q))?[]:[i]):null;
 const result={...base,claim,badQuotes};
 if(!claim)return {...result,barrier:yes?.length>1?'coordination':'schema'};
 if(hist){
  if(vote==='invalid')result.barrier=!quotes?'schema':badQuotes.length?'quote':'historical-refusal';
  return result;
 }
 const ts=task==='current'?v.targets:[v.targets?.left,v.targets?.right];
 const names=Array.isArray(ts)&&ts.length===2&&ts.every(t=>typeof t==='string'&&t.trim()&&t.length<=80);
 if(positive.includes(claim)&&names&&ts[0]!==ts[1])result.names=ts;
 const known=['targets','quotes','goal','scope','choice','answers','coexist',...(flags?['direction',...flags]:['label'])];
 const shape=names && quotes && Object.keys(v).sort().join()===known.sort().join() &&
    (task==='current'||Object.keys(v.targets).sort().join()==='left,right') &&
    [v.goal,v.scope,...(flags?[v.direction]:[])].every(t=>['same','different','unclear'].includes(t)) &&
    ['fixed','open','unclear'].includes(v.choice) && ['yes','no','unclear'].includes(v.coexist) &&
    ['equivalent','exclusive','compatible','unclear'].includes(v.answers);
 if(vote==='invalid')result.barrier= !shape?'schema':badQuotes.length?'quote':
     reason==='local-veto'?'guard':reason==='direction'?'direction':reason==='targets'?'target':'coordination';
 if(!positive.includes(claim))return result;
 const mark=claim==='duplicate'?'D':'C';
 let veto=false;
 try{api.checkedPairVote(mark,cards);}catch{veto=true;}
 if(veto)result.veto=true;
 if(!shape || !flags)return result;
 // No substitution of missing names, quotes, assertions or disjunctions.
 const independent=v.goal==='same' && v.direction==='same' && v.scope==='same' &&
  (mark==='D'?v.answers==='equivalent' && v.coexist==='yes':
    v.answers==='exclusive' && v.coexist==='no' && v.choice==='fixed');
 if(independent && !veto){
  const blockers=[...(result.names?['names']:[]),...(badQuotes.length?['quotes']:[])];
  assert.equal(!blockers.length,vote===claim);
  result.only=blockers;
 }
 return result;
}
const results=[];
function add(series,id,material,response,task,gold,original,reference){
 const a=assess(response,material,task);
 if(reference!==undefined)assert.equal(a.vote,reference,series+' '+id);
 const applicable=task==='dupe'?['duplicate']:task==='conflict'?['conflict']:positive;
 const truth=applicable.includes(gold);
 const errors=[];
 if(positive.includes(a.claim)&&a.claim!==gold)errors.push('wrong-claim');
 if(truth&&a.vote!==gold){
  if(a.claim===gold)errors.push('unsupported-correct');
  else if(!a.claim)errors.push('no-claim');
  else if(!positive.includes(a.claim))errors.push(a.reason==='uncertain'?'uncertain':'missed-claim');
 }
 if(a.vote==='invalid')errors.push('invalid');
 if(positive.includes(a.vote)&&a.vote!==gold)errors.push('false-positive');
 results.push({series,id,task,gold,original,...a,errors});
}
for(const r of read('r257/disclosed')){
 assert.equal(sha(r.content),r.sha);
 add(r.series,r.id,r.material,r,archived.includes(r.series)?'legacy':'current',r.gold,r.original);
}
const diagnosis=read('r256/diagnosis').rows;
const product=read('r256/baseline');
const chosen=read('r256/qualification');
const gold=Object.fromEntries(['dev','stability','dense'].map(k=>[k,new Map(product[k].decisions.map(r=>[r.id,r]))]));
const material=new Map(panel('dev').map(r=>[r.id,r.messages[1].content]));
for(const name of ['dev','glm','schema','current','joint','dupe','conflict']){
 const old=['dev','glm','schema'].includes(name);
 const data=read(old?'r254/'+name+'-responses':'r255/'+name+'-outputs');
 const original=old?read('r254/'+name+'-outputs').out:name==='current'?read('r253/audit-outputs').out:null;
 assert.equal(data.length,diagnosis[name].list.length);
 data.forEach((v,i)=>{
  const prior=diagnosis[name].list[i];
  const id=v.id??original[i].id;
  assert.equal(id,prior.id);
  if(original){assert.equal(sha(v.content),original[i].sha);assert.equal(id,original[i].id);}
  add((old?'r254-':'r255-')+name,id,material.get(id),v,old&&name!=='schema'?'current':name,
   gold.dev.get(id).label,original?.[i].label??prior.vote,prior.vote);
 });
}
for(const key of ['stability','dense']){
 const list=read('r256/'+key+'-responses');
 const old=key==='stability'?read('r252/predictions'):read('r253/dense-outputs').out;
 panel(key).forEach(({id,messages},i)=>{
  assert.equal(sha(list[i].content),old[i].sha);
  assert.equal(id,list[i].id);assert.equal(id,old[i].id);
  const known=gold[key].get(id);
  add('current-'+key,id,messages[1].content,list[i],'current',known.label,old[i].label,known.vote);
 });
}
for(const phase of Object.keys(read('r256/ledger').phases)){
 const answers=read('r256/'+phase+'-responses');
 const {model,arm,rows}=batch(phase);
 const key=arm==='pilot'?'dev':arm;
 const previous=chosen[key].decisions;
 rows.forEach(({id,messages},i)=>{
  assert.equal(answers[i].id,id);
  const ref=model==='glm'?previous.find(r=>r.id===id).vote:undefined;
  add(model+'-'+key,id,messages[1].content,answers[i],'joint',gold[key].get(id).label,ref,ref);
 });
}
assert.equal(results.length,new Set(results.map(r=>r.series+' '+r.id)).size);
assert.equal(results.length,698+264+480+240+384);
const path='research/r257/decisions.json';
if(process.argv[2]==='save')write(path,results);
else assert.deepEqual(read('r257/decisions'),JSON.parse(JSON.stringify(results)));
console.log(results.length,'individual assignments');
