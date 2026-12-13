import fs from 'node:fs';
import {write} from '../r25/api.mjs';
import {cos} from '../r252/ranking.mjs';
import assert from 'node:assert/strict';
const prior=process.env.PREV,pc=process.env.PC+'/independent/';
const read=f=>JSON.parse(fs.readFileSync(f+'.json'));
const base=process.env.BASE;
process.env.BASE=prior;
const {vectors:bank}=await import('../r252/ranking.mjs?prior');
process.env.BASE=base;
const {buildSync}=await import('esbuild');
const code=buildSync({entryPoints:['recall/transient.ts'],bundle:true,format:'esm',platform:'node',write:false}).outputFiles[0].contents;
const {cardNeighbors}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const results={};
for(const name of ['dense','mixed','collection','rec']){
  const last=name==='rec',p=last?'research/r252/panel/':pc;
  const cards=read(p+(last?'rec-cards':name)),vec=bank(last?'card':'carddev','mini');
  let gold=read(p+(last?'rec-gold':name==='collection'?'gold':name+'-gold'));
  if(last||name==='collection'){
    const byId=new Map(gold.map(g=>[g.id,g]));
    gold=read(p+(last?'rec-pairs':'links')).map(r=>({...r,label:byId.get(r.id).label}));
  }
  const route=([i,j])=>Math.min(i,j)+':'+Math.max(i,j);
  const known=new Map(gold.map(g=>[route([g.leftId,g.rightId].map(id=>cards.findIndex(c=>c.id===id))),g.label]));
  const v=cards.map(c=>vec.get(c.question+' '+c.answer));
  assert(v.every(Boolean));
  const neighbors=v.map((a,i)=>v.map((b,j)=>({j,s:cos(a,b)})).filter(x=>x.j!==i).sort((a,b)=>b.s-a.s).slice(0,8));
  const report=results[name]={};
  for(const [label,k,gap] of [['fixed8',8,0],['fixed5',5,0],['fixed3',3,0],['gap03',3,.03],['gap06',3,.06],['gap10',3,.10],['k5gap06',5,.06]]){
    const choices=new Set(neighbors.flatMap((list,i)=>list.filter((x,t)=>t<k||gap&&x.s>=list[0].s-gap).map(x=>route([i,x.j]))));
    report[label]=[choices.size,...['duplicate','conflict'].map(c=>[...known].filter(([key,y])=>y===c&&choices.has(key)).length)];
  }
  const find=cardNeighbors(cards,v);
  const primary=new Set(cards.flatMap((_,i)=>find(i).filter(f=>f.priority).map(x=>route([i,cards.indexOf(x.cards[1])]))));
  report.product=[primary.size,...['duplicate','conflict'].map(c=>[...known].filter(([key,y])=>y===c&&primary.has(key)).length)];
  assert.deepEqual(report.product,report.fixed8.map((n,i)=>i?n:report.product[0]));
  console.log(name,report.product);
}
write('research/r253/depth.json',results);
