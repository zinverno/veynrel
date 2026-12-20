import fs from 'node:fs';
import assert from 'node:assert/strict';
import {api,card,write,sha} from '../r25/api.mjs';
const phase=process.argv[3]??'qualification';assert(['qualification','final-dev','property'].includes(phase));
const root='research/r25c/',dir=process.env.BASE+'/secure/';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p));
const dev=read(root+phase+'.tsv').trim().split('\n').map(r=>r.split('\t'));
const labels=['duplicate','conflict'];
const queue=dev.map(([,q,a,r,b],i)=>{
  const content=api.pairMaterial([{question:q,answer:a},{question:r,answer:b}].map(card));
  const messages=[{role:'system',content:api.advicePrompt},{role:'user',content}];
  return {id:'q'+i,messages,input:Buffer.byteLength(JSON.stringify(messages))+192,max_tokens:256};
});
assert.equal(queue.length,28);
const past=['dev','qualification','final-dev','property'];
const previous=new Set(past.slice(0,past.indexOf(phase)).flatMap(p=>json(dir+p+'.json').map(r=>r.messages[1].content)));
assert(queue.every(r=>!previous.has(r.messages[1].content)));
assert(labels.every(l=>dev.filter(r=>r[0]===l).length===8));
const upper=queue.reduce((s,r)=>s+1.25*(r.input*.00008274389131008+256*.00024823167393024),0);
const file=dir+phase+'.json';
if(process.argv[2]==='prepare'){
  assert(upper<=12);
  write(file,queue);
  write(root+phase+'-plan.json',{sha:sha(read(file)),upper,n:queue.length,prompt:sha(api.advicePrompt)});
  console.log(upper);
}else{
  assert(sha(JSON.stringify(json(file)))===sha(JSON.stringify(queue)));
  assert.equal(sha(read(file)),json(root+phase+'-plan.json').sha);
  const results=queue.map(({messages},i)=>{
    const {content,usable}=phase==='property'&&i===8?{content:'',usable:false}:json(dir+phase+'-'+(i+1)+'.out');
    let actual='invalid';
    if(usable)try{actual=api.readAdvice(content,messages[1].content).kind}catch{/* rejection */}
    return {expected:dev[i][0],actual,sha:sha(content)};
  });
  const gates=labels.map(label=>({label,tp:results.filter(r=>r.actual===label&&r.expected===label).length,
    fp:results.filter(r=>r.actual===label&&r.expected!==label).length}));
  const admit=gates.every(r=>r.tp>=7&&r.fp===0);
  write(root+(process.argv[2]==='replay'?'replay-'+phase:phase)+'.json',{results,gates,admit});
  console.log({gates,admit},results.flatMap((x,i)=>x.expected===x.actual?[]:[[i+1,x.expected,x.actual]]));
}
