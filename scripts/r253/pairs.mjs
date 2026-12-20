import fs from 'node:fs';
import assert from 'node:assert/strict';
import {api,card,write,sha} from '../r25/api.mjs';
const [phase,mode]=process.argv.slice(2);
assert(['dev','slot','audit','dense'].includes(phase));
const root='research/r253/',dir=process.env.BASE+'/secure/';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p));
const dev=phase==='dev'||phase==='slot',panel=dev?'research/r252/panel/':process.env.BASE+'/inputs/';
const prefix=phase==='dense'?'dense':'rec';
const cards=new Map(json(panel+prefix+'-cards.json').map(c=>[c.id,c]));
const pairs=json(panel+prefix+'-pairs.json');
const candidate=read('scripts/r253/'+(phase==='slot'?'slot':'contract')+'.txt').trim();
const prompt=dev?candidate:api.advicePrompt;
const queue=pairs.map(({id,leftId,rightId})=>{
  const content=api.pairMaterial([cards.get(leftId),cards.get(rightId)].map(card));
  const messages=[{role:'system',content:prompt},{role:'user',content}];
  const input=Buffer.byteLength(JSON.stringify(messages))+192;
  assert(input<=2850);
  return {id,messages,input,max_tokens:256};
});
assert.equal(queue.length,120);
const file=dir+phase+'.json',plan=root+phase+'-plan.json';
if(mode==='plan'){
  if(dev){
    assert.notEqual(prompt,api.advicePrompt);
    const previous=json(process.env.PREV+'/secure/audit.json');
    assert(queue.every((q,i)=>previous[i].id===q.id&&q.messages[1].content===previous[i].messages[1].content));
  }
  write(file,queue);
  const upper=queue.reduce((s,r)=>s+1.25*(r.input*.00008274389131008+256*.00024823167393024),0);
  assert(upper<=48);
  write(plan,{n:queue.length,upper,sha:sha(read(file)),model:'deepseek/deepseek-v4-pro-0813',route:'Baidu',prompt:sha(prompt),baseline:sha(api.advicePrompt)});
  console.log(phase,queue.length,upper,Math.max(...queue.map(r=>r.input)));
}else{
  assert.equal(sha(read(file)),json(plan).sha);
  assert.deepEqual(json(file),queue);
  const out=queue.map(({id,messages},i)=>{
    const f=dir+phase+'-'+(i+1)+'.out';
    const {content,usable}=fs.existsSync(f)?json(f):{content:'',usable:false};
    let label='invalid';
    if(usable)try{label=api.readAdvice(content,messages[1].content).kind}catch{/* keep abstentions */}
    return {id,label,sha:sha(content)};
  });
  const result={out};
  if(dev){
    const labels=new Map(json(panel+'rec-gold.json').map(r=>[r.id,r.label]));
    const summarize=rows=>['duplicate','conflict'].map(k=>({tp:rows.filter(r=>r.label===k&&labels.get(r.id)===k).length,fp:rows.filter(r=>r.label===k&&labels.get(r.id)!==k).length}));
    const prior=json('research/r252/predictions.json');
    result.base=summarize(prior);result.candidate=summarize(out);
    const delta=result.candidate.map((x,i)=>x.tp-result.base[i].tp+result.base[i].fp-x.fp);
    result.adopt=delta[0]+delta[1]>=2&&result.candidate.every((x,i)=>x.fp<=result.base[i].fp&&x.tp>=result.base[i].tp);
    console.log(result.base,result.candidate,result.adopt);
  }
  write(root+phase+'-outputs.json',result);
}
