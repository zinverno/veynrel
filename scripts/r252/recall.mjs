import fs from 'node:fs';
import assert from 'node:assert/strict';
import {api,card,write,sha} from '../r25/api.mjs';
import {execFileSync} from 'node:child_process';
const root='research/r252/',dir=process.env.BASE+'/secure/';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p));
const audit=process.argv[2]==='audit',phase=audit?'audit':'dev';
const basePrompt=execFileSync('git',['show','638e68e:recall/pairAdvice.ts'],{encoding:'utf8'}).match(/export const advicePrompt = `([^`]+)`/)[1];
const candidate=basePrompt.replace('Interpret full claims including units and negations.', 'Separate the cause from a function, mechanism or consequence. Compare the requested relation, not the shared subject. Convert quantities to a common unit and compare exact values, direction, number of cycles and negation. A change of scale is not a change of fact. Different exact values of the same single measurement cannot coexist.');
const rows=audit?json(process.env.BASE+'/inputs/rec.json'):read(root+'development.tsv').trim().split('\n').map((r,i)=>{
  const [label,q,a,v,b]=r.split('\t');return {id:String(i),label,left:{question:q,answer:a},right:{question:v,answer:b}};
});
const queue=rows.flatMap(({id,left,right},i)=>(audit?[api.advicePrompt]:i%2?[candidate,basePrompt]:[basePrompt,candidate]).map(prompt=>{
  const content=api.pairMaterial([left,right].map(card));
  const messages=[{role:'system',content:prompt},{role:'user',content}];
  const input=Buffer.byteLength(JSON.stringify(messages))+192;
  assert(input<=2850);
  return {id,messages,input,max_tokens:256};
}));
const file=dir+phase+'.json';
assert.equal(queue.length,audit?120:40);
const upper=queue.reduce((s,r)=>s+1.25*(r.input*.00008274389131008+256*.00024823167393024),0);
if(process.argv[3]==='plan'){
  assert(upper<=(audit?48:15));
  write(file,queue);
  write(root+phase+'-plan.json',{sha:sha(read(file)),upper,n:queue.length,baseline:sha(basePrompt),candidate:sha(candidate),product:sha(api.advicePrompt)});
  console.log(upper, Math.max(...queue.map(r=>r.input)));
}else {
  assert.deepEqual(json(file),queue);
  assert.equal(sha(read(file)),json(root+phase+'-plan.json').sha);
  const out=queue.map(({id,messages},i)=>{
    const f=dir+phase+'-'+(i+1)+'.out';
    const {content,usable}=fs.existsSync(f)?json(f):{content:'',usable:false};
    let label='invalid';
    if(usable)try{label=api.readAdvice(content,messages[1].content).kind}catch{/* abstain */}
    return {id,label,arm:messages[0].content===candidate?'new':'base',sha:sha(content)};
  });
  if(audit)write(root+'predictions.json',out);
  else {
    const metrics={};
    for(const arm of ['base','new']){
      const subset=out.filter(x=>x.arm===arm);
      metrics[arm]=['duplicate','conflict'].map(k=>({tp:subset.filter(x=>x.label===k&&rows[+x.id].label===k).length,fp:subset.filter(x=>x.label===k&&rows[+x.id].label!==k).length}));
    }
    write(root+'development.json',{metrics,out});console.log(metrics);
    if(process.argv[3]==='adopt'){
      assert(metrics.new.every((x,i)=>x.tp>=metrics.base[i].tp&&x.fp<=metrics.base[i].fp));
      assert(metrics.new.some((x,i)=>x.tp>metrics.base[i].tp||x.fp<metrics.base[i].fp));
      assert.equal(basePrompt,api.advicePrompt);
      fs.writeFileSync('recall/pairAdvice.ts',read('recall/pairAdvice.ts').replace(basePrompt,candidate));
    }
  }
}
