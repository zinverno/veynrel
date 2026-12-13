import fs from 'node:fs';
import {write} from '../r25/api.mjs';
import {vectors,cos,runs} from '../r252/ranking.mjs';
const dir=process.env.BASE+'/';
const panel=JSON.parse(fs.readFileSync(dir+'dev-chunks.json'));
for(const engine of process.argv.slice(2)){
  const vec=vectors('dev',engine),out={};
  for(const [group,{fragments,queries}] of Object.entries(panel)){
    if(fragments.some(f=>!vec.has(f.t)))continue;
    const methods=runs(queries,fragments,vec);
    for(const key of ['dense','bm25','rrf10x0.5'])out[group+'-'+key]=methods[key];
  }
  const texts=panel.product.fragments;
  const title=new Map(panel.title.fragments.map(f=>[f.p,f.t]));
  const rerank=[];
  for(const {id,query} of panel.product.queries){
    const similarities=vec.get(query);
    const rank=fragments=>fragments.map(f=>({...f,c:cos(similarities,vec.get(f.t))})).sort((a,b)=>b.c-a.c);
    const best=fragments=>[...new Map(rank(fragments).reverse().map(f=>[f.p,f])).values()].sort((a,b)=>b.c-a.c);
    const docs=best(texts);
    const push=(name,rows)=>(out[name]??=[]).push({id,paths:rows.slice(0,30).map(f=>f.p),top:rows[0].c,margin:rows[0].c-rows[1].c});
    push('dense',docs);
    if(engine==='bge')rerank.push({id,query,documents:docs.slice(0,10).map(f=>f.t)});
    if(engine!=='qwen'){
      for(const w of [.2,.5])push('title'+w,best(panel.body.fragments).map(f=>({...f,c:f.c*(1-w)+w*cos(similarities,vec.get(title.get(f.p)))})).sort((a,b)=>b.c-a.c));
      const split=best(panel.compact.fragments);
      for(const size of [10,30]){
        const pool=docs.slice(0,size);
        push('localMax'+size,pool.map(f=>({...f,c:Math.max(f.c,split.find(x=>x.p===f.p).c)})).sort((a,b)=>b.c-a.c));
      }
    }
  }
  write(dir+'dev-'+engine+'-ranks.json',out);
  if(rerank.length)write(dir+'rerank-input.json',rerank);
}
