// Recompute only the missing R25.2 priority mask from existing local embeddings.
import fs from 'node:fs';
import {buildSync} from 'esbuild';
import assert from 'node:assert/strict';
import {vectors} from '../r252/ranking.mjs';
import {sha,write} from '../r25/api.mjs';
import {root,json} from './queue.mjs';
const compiled=buildSync({entryPoints:['recall/transient.ts'],bundle:true,format:'esm',platform:'node',write:false}).outputFiles[0].contents;
const {cardNeighbors}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const cards=json('research/r252/panel/rec-cards.json');
const bank=vectors('card','mini');
const v=cards.map(c=>bank.get(c.question+' '+c.answer));
assert(v.every(Boolean));
const lookup=cardNeighbors(cards,v);
const priority=new Set(),all=new Set();
for(const [i,c] of cards.entries()){
 for(const hit of lookup(i)){
  const j=cards.indexOf(hit.cards[1]);
  assert(j!==i&&j>=0&&hit.cards[0]===c);
  const key=[i,j].sort((a,b)=>a-b).join(':');
  all.add(key);if(hit.priority)priority.add(key);
 }
}
const orig=json('research/r252/card-routes.json')['rec-cards'].routes;
assert.deepEqual([...all].sort(),Object.keys(orig).filter(k=>orig[k].transient).sort());
const data={priority:[...priority].sort(),all:[...all].sort(),runtime:sha(compiled),
 vectors:sha(fs.readFileSync(process.env.BASE+'/card-mini.bin'))};
if(process.argv[2]==='save')write(root+'routes.json',data);
else assert.deepEqual(json(root+'routes.json'),data);
console.log(priority.size,all.size);
