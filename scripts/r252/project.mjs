import fs from 'node:fs';
import {write} from '../r25/api.mjs';
import {vectors,runs} from './ranking.mjs';
import assert from 'node:assert/strict';
const dir=process.env.BASE+'/';
const raw=p=>fs.readFileSync(dir+p,'utf8');
const read=p=>JSON.parse(raw(p));
const cases=raw('assets/RET/cases.jsonl').trim().split('\n').map(s=>JSON.parse(s));
const pools=Object.fromEntries(cases.map(q=>[q.id,q.pool.map(p=>p+'.md')]));
const {queries,fragments}=read('ret-chunks.json').product;
assert.equal(queries.length,32);
const all={};
for(const engine of ['mini','bge']){
  const grouped=read('ret-'+engine+'-ranks.json');
  const restricted=runs(queries,fragments,vectors('ret',engine),pools);
  for(const [key,method] of [['hybrid','rrf10x0.5'],['dense','dense'],['lexical','bm25']]){
    all[engine+'-'+key]=grouped.product[method];
    all[engine+'-'+key+'-pool']=restricted[method];
  }
  all[engine+'-body']=grouped.body.dense;
}
const clips=rows=>rows.map(r=>({...r,paths:r.paths.slice(0,10)}));
const folder=p=>raw('runs/'+p+'.log').split('\n')[0]+'/veynrel-control/observation.json';
for(const system of ['bge','mini','smart-lookup','smart-connections','host']){
  const file=folder(system==='host'?'free-RET-host':'control-'+system);
  const x=JSON.parse(fs.readFileSync(file));
  assert(!x.failure && !x.modified.length && x.readyMs>0,system);
  if(system==='smart-connections')continue;
  assert.equal(x.queries.length,32);
  all['native-'+system]=clips(x.queries.map(({id,paths,ms})=>({id,paths,ms})));
  if(system==='bge')all['native-bge-pool']=x.queries.map(({id,limited})=>({id,paths:limited}));
}
for(const system of ['miyo','miyo-pool']){
  const x=JSON.parse(raw('runs/control-'+(system==='miyo-pool'?'miyo-filter':system)+'.log').trim().split('\n').at(-1));
  assert.equal(x.queries.length,32);
  all[system]=x.queries;
}
for(const [arm,rows] of Object.entries(all)){
  assert.equal(rows.length,32);
  if(arm.endsWith('-pool'))assert(rows.every(r=>r.paths.every(p=>pools[r.id].includes(p))));
}
write('research/r252/retrieval.json',all);
