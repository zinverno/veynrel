import fs from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
export async function run({vault,ev,result,wait,click}){
  const sha=f=>createHash('sha256').update(fs.readFileSync(vault+'/'+f)).digest('hex');
  result.input=fs.readdirSync(vault).filter(f=>f.endsWith('.md'));
  const before=result.input.map(sha);
  const dev=before.length===48;
  assert(dev||before.length===60);
  await wait('app.vault.getMarkdownFiles().length==='+before.length+'&&app.vault.getMarkdownFiles().every(f=>!!app.metadataCache.getFileCache(f))');
  result.model='BGE-M3 CPU exact input cache';
  const start=Date.now();
  await ev('window.sc=app.plugins.plugins["ai-knowledge-hub"].semanticController;void 0');
  await wait('!sc.operationBusy');
  assert.equal(await ev('app.plugins.plugins["ai-knowledge-hub"].settings.semantic.embeddingBaseUrl'),'http://127.0.0.1:18348/v1');
  await ev('window.idx=sc.indexVault();void 0');
  await wait('!!document.querySelector(".modal-button-container button.mod-cta")');
  result.confirmation=await ev('document.querySelector(".modal").innerText');
  assert(result.confirmation.includes('48'));
  await click('document.querySelector(".modal-button-container button.mod-cta")');
  await ev('idx.then(()=>true)');
  result.index=await ev('sc.getCachedIndexState()');
  assert.equal(result.index.kind,'ready');
  result.indexMs=Date.now()-start;
  result.queries=[];
  for(const {id,query,pool} of fs.readFileSync('/assets/RET/cases.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s))){
    const t=Date.now();
    const paths=await ev('window.ab=new AbortController();sc.searchDiscover('+JSON.stringify(query)+',()=>{},ab.signal).then(h=>{window.hit=h;return h.results.map(x=>x.path)})');
    const ms=Date.now()-t;
    assert(paths.every(p=>result.input.includes(p)));
    const excludePaths=result.input.filter(p=>!pool.includes(p.slice(0,-3)));
    assert.equal(excludePaths.length,before.length-12);
    const t2=Date.now();
    const limited=await ev('sc.runtimeSlot.runtime.search('+JSON.stringify(query)+','+JSON.stringify({limit:10,excludePaths})+').then(h=>h.map(x=>x.path))');
    assert(limited.every(p=>pool.includes(p.slice(0,-3))));
    const poolMs=Date.now()-t2;
    const t3=Date.now();
    const detail=await ev('(async()=>{if(!hit.session?.local)return {failure:hit.reason??hit.stage};try{const p=JSON.parse(await hit.session.local.preview());const after=await hit.session.refine();return {size:p.input.length,stage:after.stage,order:after.results.map(x=>x.path)}}catch(e){return {failure:String(e.stack).slice(0,240)}}finally{ab.abort()}})()');
    const refineMs=Date.now()-t3;
    if(detail.order)assert.deepEqual([...detail.order].sort(),[...paths].sort());
    const row={id,paths,limited,ms,poolMs,refineMs,detail};
    fs.appendFileSync('/tmp/record.ndjson',JSON.stringify(row)+'\n');
    result.queries.push(row);
    if(dev)break;
  }
  result.heap=await ev('performance.memory.usedJSHeapSize');
  result.modified=result.input.filter((f,i)=>sha(f)!==before[i]);
  assert.deepEqual(result.modified,[]);
}
