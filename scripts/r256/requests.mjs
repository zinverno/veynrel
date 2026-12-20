// Rebuild the precise synthetic POST digests without credentials or network access.
import assert from 'node:assert/strict';
import {sha} from '../r25/api.mjs';
import {json,root,batch} from './queue.mjs';
const catalog=json(root+'catalog.json');
const ledger=json(root+(process.argv[2]??'ledger')+'.json');
const unique=new Set();
for(const [phase,receipt] of Object.entries(ledger.phases)){
 const plan=json(root+phase+'-plan.json');
 const {rows}=batch(phase);
 const [endpoint]=catalog[plan.model];
 const tag=endpoint.tag;
 assert.equal(receipt.sha,sha(JSON.stringify(rows,null,2)+'\n'));
 const debits=ledger.rows.filter(r=>r.phase===phase);
 const outputs=json(root+phase+'-responses.json');
 assert.equal(rows.length,debits.length);
 assert.equal(rows.length,outputs.length);
 rows.forEach(({id,messages,input,max_tokens},i)=>{
  const body=JSON.stringify({model:plan.model,messages,temperature:0,stream:false,max_tokens,
    provider:{only:[tag],order:[tag],allow_fallbacks:false},reasoning:{enabled:false,exclude:true},response_format:{type:'json_object'}});
  const sent=debits[i];
  assert.equal(sha(body),sent.sha);
  assert(!unique.has(sent.sha));
  unique.add(sent.sha);
  assert.equal(sent.inputLimit,input);
  assert.equal(sent.outputLimit,max_tokens);
  assert.equal(outputs[i].id,id);
  const fields=JSON.parse(messages[1].content);
  assert.equal(fields.length,2);
  for(const card of fields)assert.deepEqual(Object.keys(card).sort(),['answers','question']);
  if(sent.unresolved)assert.deepEqual(outputs[i],{id,content:'',usable:false,finish:'error'});
 });
}
assert.equal(unique.size,ledger.singleWrites);
console.log('Synthetic pair requests verified:',unique.size);
