import fs from 'node:fs';
import {write} from '../r25/api.mjs';
import {vectors} from '../r252/ranking.mjs';
import {buildSync} from 'esbuild';
import assert from 'node:assert/strict';
const dir=process.env.BASE+'/';
const code=buildSync({entryPoints:['recall/transient.ts'],bundle:true,format:'esm',platform:'node',write:false}).outputFiles[0].contents;
const {cardNeighbors}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const groups=['rec','dense'],chunks={},results={};
for(const name of groups){
  const cards=JSON.parse(fs.readFileSync(dir+'inputs/'+name+'-cards.json'));
  const texts=cards.map(c=>c.question+' '+c.answer);
  chunks[name]={fragments:texts.map(t=>({t})),queries:[]};
  if(process.argv[2]==='prepare')continue;
  const bank=vectors('card','mini'),v=texts.map(t=>bank.get(t));
  assert(v.every(Boolean));
  const find=cardNeighbors(cards,v);
  const links=cards.map((_,i)=>find(i));
  const choices=priority=>[...new Set(links.flatMap((list,i)=>list.filter(x=>!priority||x.priority).map(x=>{
    const j=cards.indexOf(x.cards[1]);assert(j>=0&&i!==j);return Math.min(i,j)+':'+Math.max(i,j);
  })))].sort();
  results[name]={priority:choices(true),all:choices(false)};
  console.log(name,results[name].priority.length,results[name].all.length);
}
if(process.argv[2]==='prepare')write(dir+'card-chunks.json',chunks);
else write('research/r253/routes.json',results);
