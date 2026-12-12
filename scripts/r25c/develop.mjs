import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {api,card,write,sha} from '../r25/api.mjs';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p));
const root='research/r25c/',dir=process.env.BASE+'/secure/';
const prior=json("research/r25b/admission.json");
const old=execFileSync("git",["show","0244f71de4f8192c5985de222898d72376c00ca7:recall/pairAdvice.ts"],{encoding:"utf8"});
const prompt=old.match(/advicePrompt = '([^']+)';/)[1];
const parse=path=>read('research/'+path+'.tsv').trim().split('\n').map(r=>r.split('\t'));
const paired=[...parse('r25/selection'),...parse('r25b/challenge')],extra=parse('r25c/contrasts');
const baseline=[...prior.replay.results,...prior.challenge.results];
assert.equal(baseline.length,28);assert.equal(extra.length,12);
const rows=[],labels=[];
function add([label,q,a,r,b],current,group){
  const pair=[{question:q,answer:a},{question:r,answer:b}].map(card);
  const messages=[{role:'system',content:current?api.advicePrompt:prompt},{role:'user',content:api.pairMaterial(pair)}];
  const input=Math.max(1200,Buffer.byteLength(JSON.stringify(messages))+192);
  rows.push({id:'s'+(rows.length+1),messages,input,max_tokens:256});
  labels.push({expected:label,current,group});
}
paired.forEach((v,i)=>{assert.equal(v[0],baseline[i].expected);add(v,true,i)});
extra.forEach((v,i)=>{for(const arm of [0,1])add(v.map(s=>s.replaceAll('{x}',arm?'Merin':'Valen')),arm===i%2,28+i)});
const upper=rows.reduce((s,r)=>s+1.25*(r.input*.00008274389131008+256*.00024823167393024),0);
const path=dir+'dev.json';
if(process.argv[2]==='prepare'){
  assert.equal(new Set(rows.map(r=>r.messages[1].content)).size,rows.length);
  assert(upper<=14);
  write(path,rows);write(root+'dev-plan.json',{sha:sha(read(path)),n:rows.length,upper,prompt:sha(api.advicePrompt)});
  console.log(json(root+'dev-plan.json'));
}else{
  const {buildSync}=await import("esbuild");
  const code=buildSync({stdin:{contents:old,loader:"ts",resolveDir:process.cwd()+"/recall"},bundle:true,format:"esm",platform:"node",write:false}).outputFiles[0].contents;
  const previous=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
  assert.deepEqual(json(path),rows);assert.equal(sha(read(path)),json(root+'dev-plan.json').sha);
  const results=rows.map(({messages},i)=>{
    const {content,usable}=json(dir+'dev-'+(i+1)+'.out');
    let actual='invalid';
    if(usable)try{actual=(labels[i].current?api:previous).readAdvice(content,messages[1].content).kind}catch{/* rejection */}
    return {...labels[i],actual,sha:sha(content)};
  });
  const gates=['duplicate','conflict'].map(label=>{
    const current=results.filter(r=>r.current);
    const tp=current.filter(r=>r.group<28&&r.expected===label&&r.actual===label).length;
    const fp=current.filter(r=>r.expected!==label&&r.actual===label).length;
    return {label,tp,fp};
  });
  const admit=gates.every(r=>r.tp>=7&&!r.fp);
  write(root+'admission.json',{baseline,results,gates,admit});
  console.log({gates,admit},results.filter(x=>x.expected!==x.actual).map(x=>[x.group,x.current,x.expected,x.actual]));
}
