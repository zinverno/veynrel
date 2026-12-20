// Rebuild the three disclosed queues. No transport or access to the blind files.
import assert from 'node:assert/strict';
import {api,sha,write} from '../r25/api.mjs';
import {panel,json} from '../r256/queue.mjs';
const read=p=>json('research/'+p+'.json');
const previous=read('r256/baseline');
const results={};
const prompt=sha(api.advicePrompt);
assert.equal(prompt,'bb9b070b3949a9f137fb592375b585dccc41efdbd67c83c2c3b417d878f50e77');
for(const [name,folder,phase,file] of [
 ['dev','r253','audit','r255/current-outputs'],['stability','r252','audit','r256/stability-responses'],['dense','r253','dense','r256/dense-responses']
]){
 const queue=panel(name).map(({id,messages})=>{
  messages[0].content=api.advicePrompt;
  return {id,messages,input:Buffer.byteLength(JSON.stringify(messages))+192,max_tokens:256};
 });
 const plan=read(folder+'/'+phase+'-plan');
 const ledger=read(folder+'/ledger').rows.filter(x=>x.phase===phase);
 const responses=read(file);
 const hashes=name==='stability'?read(folder+'/predictions'):read(folder+'/'+phase+'-outputs').out;
 const digest=sha(JSON.stringify(queue,null,2)+'\n');
 assert.equal(digest,plan.sha);
 assert.equal(plan.product??plan.prompt,prompt);
 assert.equal(new Set(queue.map(x=>x.id)).size,120);
 for(const rows of [queue,responses,hashes,ledger])assert.equal(rows.length,120);
 const votes=queue.map(({id,messages,input,max_tokens},i)=>{
  const raw=responses[i],bill=ledger[i],base=previous[name].decisions[i];
  for(const x of [hashes[i],base,raw])assert.equal(x.id,id);
  assert.equal(sha(raw.content),hashes[i].sha);
  assert.equal(bill.slot,i+1);
  assert.equal(bill.model,'deepseek/deepseek-v4-pro-0813');
  assert.equal(bill.provider,'Baidu');
  assert.equal(bill.inputLimit,input);
  assert.equal(bill.outputLimit,256);
  const body={model:bill.model,messages,temperature:0,stream:false,max_tokens,
    provider:{only:['baidu'],order:['baidu'],allow_fallbacks:false},
    reasoning:{enabled:false,exclude:true},response_format:{type:'json_object'}};
  assert.equal(sha(JSON.stringify(body)),bill.sha);
  let vote='invalid',reason='transport';
  if(raw.usable){
   try{
    vote=api.readAdvice(raw.content,messages[1].content).kind;
    reason=['duplicate','conflict'].includes(vote)?'positive':'negative';
   }catch(e){reason=e.reason??'rejected';}
  }
  if(process.argv[2]==='baseline')assert.equal(vote,base.vote);
  return {id,vote,reason};
 });
 results[name]={digest,votes};
 console.log(name,digest,votes.filter(r=>r.vote==='invalid').length);
}
const dest='research/final-tech/votes.json';
if(process.argv[2]==='save')write(dest,results);
else if(!process.argv[2])assert.deepEqual(results,json(dest));
