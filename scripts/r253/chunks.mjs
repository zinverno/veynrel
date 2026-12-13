import fs from 'node:fs';
import {buildSync} from 'esbuild';
import assert from 'node:assert/strict';
import {write} from '../r25/api.mjs';
const compiled=buildSync({entryPoints:['chunking/markdownChunker.ts'],bundle:true,format:'esm',platform:'node',write:false}).outputFiles[0].contents;
const {MarkdownChunker}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const dir=process.env.BASE+'/',name=process.argv[2]??'dev';
const panel=name==='dev'?'research/r252/panel/':dir+'inputs/';
const read=id=>JSON.parse(fs.readFileSync(panel+id+'.json'));
const docs=read('ret-docs'),queries=read('ret-queries');
const data={};
const standard=new MarkdownChunker();
const compact=new MarkdownChunker({targetChars:360,maxChars:570,overlapChars:72});
function split(group,engine,mode){
  const fragments=docs.flatMap(({path,text})=>{
    const md=engine??(text.length>1400?compact:standard);
    if(mode==='title')return [{p:path,t:path.slice(0,-3)}];
    return md.chunk({path,content:text}).map(c=>({p:path,t:mode==='body'?md.outboundText(c):c.text,offset:c.source.startOffset}));
  });
  assert.equal(new Set(fragments.map(d=>d.p)).size,docs.length);
  assert(fragments.every(f=>f.t));
  data[group]={fragments,queries};
}
split('product',standard);
if(name==='dev'){
  split('body',standard,'body');split('title',standard,'title');
  split('compact',compact);split('adaptive',null);
}
write(dir+name+'-chunks.json',data);
console.log(Object.entries(data).map(([k,v])=>[k,v.fragments.length]));
