/** After observing the component gap, replay with exactly one changed variable, the product chunk text. */
import fs from 'node:fs';
import {buildSync} from 'esbuild';
import assert from 'node:assert/strict';
import {sha,write} from '../r25/api.mjs';
const path='research/r25c/',read=f=>JSON.parse(fs.readFileSync(path+f));
const script='scripts/r25c/search.mjs';
const original=fs.readFileSync(script,'utf8');
assert.equal(sha(original),read('free-plan.json').assets[script]);
const {MarkdownChunker}=await import('data:text/javascript;base64,'+Buffer.from(buildSync({
  entryPoints:['chunking/markdownChunker.ts'],bundle:true,format:'esm',platform:'node',write:false
}).outputFiles[0].contents).toString('base64'));
const chunker=new MarkdownChunker();
const folder=fs.readFileSync(process.env.BASE+'/runs/extra-candidate.log','utf8').split('\n')[0];
const manifest=fs.readFileSync(folder+'/veynrel-control/vault/.obsidian/plugins/ai-knowledge-hub/semantic-index/vector-manifest.json');
const byPath=new Map(JSON.parse(manifest).records.map(r=>[r.path,r]));
assert.equal(byPath.size,72);
globalThis.chunk=(path,content)=>{
  const chunks=chunker.chunk({path,content});
  assert.equal(chunks.length,1);
  assert.equal(chunks[0].contentHash,byPath.get(path).contentHash);
  return chunks[0].text;
};
const runner=original.replace("'../r25/api.mjs'",JSON.stringify(new URL('../r25/api.mjs',import.meta.url).href))
  .replace("'esbuild'",JSON.stringify(import.meta.resolve('esbuild')))
  .replace("fs.readFileSync(dir+'vault/'+path,'utf8').trim()", "globalThis.chunk(path,fs.readFileSync(dir+'vault/'+path,'utf8'))")
  .replace("write('research/r25c/search.json',","globalThis.capture=(");
await import('data:text/javascript;base64,'+Buffer.from(runner).toString('base64'));
const native=read('free.json').ranks['candidate-full'];
const matches=globalThis.capture.rows.filter(r=>!r.pool&&JSON.stringify(r.paths)===JSON.stringify(native.find(x=>x.id===r.id).paths)).length;
assert.equal(globalThis.capture.engine,read('search.json').engine);
console.log('Full ranking agreement',matches,'/32');
write(path+'chunk-control.json',{...globalThis.capture,matches,manifest:sha(manifest),hashMatches:byPath.size});
