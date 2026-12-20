import {buildSync} from 'esbuild';
import {write} from '../r25/api.mjs';
import fs from 'node:fs';
import {cos,vectors} from '../r252/ranking.mjs';
const dir=process.env.BASE+'/';
const panel=JSON.parse(fs.readFileSync(dir+'dev-chunks.json'));
if(process.argv[2]==='prepare'){
 const compiled=buildSync({entryPoints:['chunking/markdownChunker.ts'],bundle:true,format:'esm',platform:'node',write:false}).outputFiles[0].contents;
 const {MarkdownChunker}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
 const compact=new MarkdownChunker({targetChars:360,maxChars:570,overlapChars:72});
 const fragments=JSON.parse(fs.readFileSync('research/r252/panel/ret-docs.json')).flatMap(({path,text})=>compact.chunk({path,content:text}).map(c=>({p:path,t:compact.outboundText(c)})));
 write(dir+'clean/dev-chunks.json',{...panel.product,fragments:undefined,queries:undefined,standard:panel.product,clean:{fragments,queries:[]}});
}else{
 const v=vectors('dev','bge'),rank=panel.standard.queries.map(({id,query})=>{
   const best=f=>Math.max(...f.map(x=>cos(v.get(query),v.get(x.t))));
   const docs=[...new Set(panel.standard.fragments.map(f=>f.p))].map(p=>({p,c:best(panel.standard.fragments.filter(f=>f.p===p))})).sort((a,b)=>b.c-a.c).slice(0,10);
   return {id,paths:docs.map(({p,c})=>({p,c:Math.max(c,best(panel.clean.fragments.filter(f=>f.p===p)))})).sort((a,b)=>b.c-a.c).map(f=>f.p)};
 });
 write('research/r253/clean-ranks.json',rank);
}
