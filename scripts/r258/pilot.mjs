// Offline only. Reconstruct the frozen synthetic messages and check every prefix.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {card,sha} from '../r25/api.mjs';
import {json,panel} from '../r256/queue.mjs';
import {prepare,instruction} from '../r257/evidence.mjs';

const plan=json('research/r257/dry-run.json');
const prior=json('research/r256/qualification.json');
assert.equal(sha(instruction),plan.instruction);
assert.equal(plan.pilot.length,24);

function build(index,ticket) {
 const arm=index<5?'dense':'dev', id=plan.pilot[index];
 const preview=plan.cohorts[arm].find(r=>r.id===id);
 const source=()=>JSON.parse(panel(arm).find(x=>x.id===id).messages[1].content)
   .map(({question,answers},i)=>{
     assert.equal(answers.length,1);
     return {card:card({question,answer:answers[0]},i),revision:'offline'};
   });
 const local=source();
 const messages=p=>[{role:'system',content:instruction},{role:'user',content:p.payload}];
 const dry=sha('r257-preview-'+id).slice(0,24);
 assert.equal(sha(JSON.stringify(messages(prepare(local,dry)))),preview.digest);
 const bound=prepare(local,ticket);
 const nonce=JSON.parse(bound.payload).ticket;
 assert.notEqual(nonce,dry);
 const wire=messages(bound);
 assert.equal(Buffer.byteLength(JSON.stringify(wire))+192,preview.input);
 const body={model:plan.model,messages:wire,temperature:0,stream:false,max_tokens:plan.output,
   provider:{only:['primeintellect'],order:['primeintellect'],allow_fallbacks:false},
   reasoning:{enabled:false,exclude:true},response_format:{type:'json_object'}};
 return {id,input:preview.input,body,ticket:nonce,hash:sha(JSON.stringify(body)),
   check:raw=>bound.verify(raw,source()).kind};
}

const keys=plan.pilot.map((id,i)=>prior[i<5?'dense':'dev'].decisions.find(r=>r.id===id));
const positive=k=>['duplicate','conflict'].includes(k);
function gate(votes) {
 assert(votes.length<=keys.length);
 for(const [i,v] of votes.entries()){
  const {reason,label}=keys[i];
  if(reason==='local-veto'){
   if(v!=='veto')return 'stop-veto';
  } else if((i<5 || (i>=18 && i<21)) && v!==label)return i<5?'stop-dense':'stop-control';
  if(i>=5 && positive(v) && v!==label)return 'stop-false-positive';
 }
 for(const [kind,target] of [['duplicate',4],['conflict',1]]){
  const possible=keys.filter(({label,reason},i)=>i>=5 && i<18 && reason!=='local-veto' && label===kind &&
        (i>=votes.length || votes[i]===kind)).length;
  if(possible<target)return 'stop-unreachable';
 }
 return votes.length===24?'pilot-only':votes.length===5?'recheck-budget':'continue';
}
function replay(rows){
 const votes=[], tickets=new Set();
 const details=rows.map(({ticket,hash,content,finish,usable},i)=>{
  assert(['continue','recheck-budget'].includes(gate(votes)));
  assert(!tickets.has(ticket)); tickets.add(ticket);
  const x=build(i,ticket);
  assert.equal(x.hash,hash);
  let vote='technical';
  if(usable && finish==='stop'){
   try{vote=x.check(content);}
   catch(e){
    // checkedPairVote alone throws a plain empty Error. Syntax/assertion failures never count as a veto.
    vote=e.constructor===Error && e.message===''?'veto':'invalid';
   }
  }
  votes.push(vote);
  return {id:x.id,previous:keys[i].reason,expected:keys[i].label,vote,gate:gate(votes)};
 });
 return {details,gate:gate(votes)};
}
const mode=process.argv[2];
if(mode==='preview'){
 const rows=plan.pilot.map((_,i)=>{const {body,ticket,hash,input}=build(i);return {body,ticket,hash,input};});
 assert.equal(new Set(rows.map(r=>r.ticket)).size,24);
 process.stdout.write(JSON.stringify(rows));
} else if(mode==='score'){
 process.stdout.write(JSON.stringify(replay(JSON.parse(readFileSync(0,'utf8')))));
} else if(mode==='test'){
 const ok=keys.map(({reason,label})=>reason==='local-veto'?'veto':positive(label)?label:'abstain');
 assert.equal(gate(ok),'pilot-only');
 assert.equal(gate(ok.slice(0,5)),'recheck-budget');
 for(let i=0;i<5;i++)assert.match(gate([...ok.slice(0,i),'invalid']),/^stop-/);
 assert.equal(gate(ok.map((x,i)=>i===21?'duplicate':x)),'stop-false-positive');
 assert.equal(gate(ok.map((x,i)=>i===19?'abstain':x)),'stop-control');
 assert.equal(gate(ok.map((x,i)=>i>=5&&i<18&&x==='duplicate'?'invalid':x)),'stop-unreachable');
 const sample=[0,1].map(i=>{
  const {body,ticket,hash}=build(i);
  const ids=JSON.parse(body.messages[1].content).fields.map(g=>g.map(row=>row[0]));
  const content=JSON.stringify({check:[ticket,...Array(4).fill('same'),'no','no','fixed','exclusive','no',...ids]});
  return {ticket,hash,content,usable:true,finish:'stop'};
 });
 assert.deepEqual(replay(sample).details.map(r=>r.vote),['conflict','veto']);
 assert.equal(replay([{...sample[0],content:'{}'}]).gate,'stop-dense');
 assert.throws(()=>replay([{...sample[0],finish:'length'},sample[1]]));
 assert.throws(()=>replay([{...sample[0],hash:'wrong'}]));
 console.log('Prefix checks, veto, stop, tamper and denial of expansion OK');
} else {
 assert.equal(mode,undefined);
 const result=json('research/r258/pilot.json');
 assert.deepEqual(result.outcome,replay(result.rows));
 console.log(result.outcome.gate,result.rows.length);
}
