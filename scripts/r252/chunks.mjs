import fs from 'node:fs';
import {buildSync} from 'esbuild';
import assert from 'node:assert/strict';
import {write} from '../r25/api.mjs';
const compiled=buildSync({entryPoints:['chunking/markdownChunker.ts'],bundle:true,format:'esm',platform:'node',write:false}).outputFiles[0].contents;
const {MarkdownChunker}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const dir=process.env.BASE+'/',name=process.argv[2]??'dev';
const {docs,qs,long,extra}=JSON.parse(fs.readFileSync(dir+name+'.json'));
const data={};
function panel(id,files,queries,opts,mode){
  const engine=new MarkdownChunker(opts);
  const fragments=files.flatMap(({path,text,title})=>{
    const real=mode==='named'?title+'.md':path;
    return engine.chunk({path:real,content:text}).map(c=>{
      const content=mode==='body'?engine.outboundText(c):c.text;
      assert(content);
      return {p:path,t:content,h:c.headingPath.join(' '),offset:c.source.startOffset};
    });
  });
  assert.equal(new Set(fragments.map(d=>d.p)).size,files.length);
  data[id]={fragments,queries};
}
panel('product',docs,qs);
panel('body',docs,qs,{},'body');
if(name==='dev'){
  panel('named',docs,qs,{},'named');
  panel('title',docs.map(d=>({...d,text:'# '+d.title+'\n\n'+d.text})),qs);
  panel('long',long,extra);
  panel('compact',long,extra,{targetChars:360,maxChars:570,overlapChars:72});
}
write(dir+name+'-chunks.json',data);
console.log(Object.entries(data).map(([k,v])=>[k,v.fragments.length]));
