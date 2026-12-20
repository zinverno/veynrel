/** Product local store and query service. One fragment per file. No gold or personal data. */
import fs from 'node:fs';
import {buildSync} from 'esbuild';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {sha,write} from '../r25/api.mjs';
const dir=process.env.BASE+'/assets/RET/';
const code=buildSync({stdin:{contents:`
  export {SemanticSearchService} from "./semantic/semanticSearchService";
  export {LocalVectorStore} from "./vectorStore/localVectorStore";
`,resolveDir:process.cwd()},bundle:true,format:'esm',platform:'node',write:false}).outputFiles[0].contents;
const {SemanticSearchService,LocalVectorStore}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const docs=fs.readdirSync(dir+'vault').sort().map(path=>({path,text:fs.readFileSync(dir+'vault/'+path,'utf8').trim()}));
const cases=fs.readFileSync(dir+'cases.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s));
assert.equal(docs.length,72);assert.equal(cases.length,32);
const embed=texts=>{
  const data=execFileSync(process.env.OLD+'/bench-venv/bin/python',['-I','-B','scripts/r25b/embed.py',process.env.LOCAL_MINILM],{
    input:JSON.stringify(texts),maxBuffer:1024*1024,
    env:{PATH:'/usr/bin:/bin',HOME:process.env.BASE+'/temp',TMPDIR:process.env.TMPDIR,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1'}});
  assert.equal(data.length,texts.length*384*4);
  return texts.map((_,i)=>new Float32Array(data.buffer,data.byteOffset+i*384*4,384));
};
const vectors=embed(docs.map(x=>x.text)),queries=embed(cases.map(x=>x.query));
const provider={id:'offline',model:'paraphrase-multilingual-MiniLM-L12-v2',dimensions:()=>384,embed:async([q])=>[queries[cases.findIndex(x=>x.query===q)]]};
async function index(paths){
  const files=new Map();
  const persistence={exists:async p=>files.has(p),readText:async p=>files.get(p),readBinary:async p=>files.get(p),
    writeText:async(p,v)=>{files.set(p,v)},writeBinary:async(p,v)=>{files.set(p,v)},createDirectory:async()=>{},
    remove:async p=>files.delete(p),rename:async(a,b)=>{files.set(b,files.get(a));files.delete(a)}};
  const store=new LocalVectorStore({dimensions:384,basePath:'search-control',persistence,embeddingSpaceId:provider.model});
  await store.initialize();
  const upserts=docs.map(({path,text},i)=>({id:'c'+i,path,ordinal:0,headingPath:[],contentHash:sha(text),preview:text,
    source:{startOffset:0,endOffset:text.length,startLine:0,endLine:0},vector:vectors[i]})).filter(x=>paths.has(x.path));
  assert.equal(upserts.length,paths.size);
  await store.applyChanges({deleteIds:[],upserts});
  return new SemanticSearchService(provider,store,384);
}
const rows=[];
async function rank(service,{id,query},pool){
  const t=performance.now();
  const matches=await service.search(query,{limit:10});
  rows.push({id,pool,paths:matches.map(m=>m.path),ms:performance.now()-t});
}
for(const row of cases)await rank(await index(new Set(row.pool.map(x=>x+'.md'))),row,true);
const all=await index(new Set(docs.map(d=>d.path)));
for(const row of cases)await rank(all,row,false);
assert.equal(rows.length,64);
write('research/r25c/search.json',{engine:sha(code),docs:docs.length,model:provider.model,rows});
