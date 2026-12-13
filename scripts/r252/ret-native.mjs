import fs from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
export async function run({vault,ev,result,wait,click}){
  const sha=f=>createHash('sha256').update(fs.readFileSync(vault+'/'+f)).digest('hex');
  result.input=fs.readdirSync(vault).filter(f=>f.endsWith('.md'));
  const before=result.input.map(sha);
  assert.equal(before.length,48);
  await wait('app.vault.getMarkdownFiles().length===48&&app.vault.getMarkdownFiles().every(f=>!!app.metadataCache.getFileCache(f))');
  result.model='paraphrase-multilingual-MiniLM-L12-v2';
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
  result.queries=[];
  for(const {id,query} of fs.readFileSync('/assets/RET/cases.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s))){
    const t=Date.now();
    const paths=await ev('sc.search('+JSON.stringify(query)+').then(h=>h.map(x=>x.path))');
    assert(paths.every(p=>result.input.includes(p)));
    result.queries.push({id,paths,ms:Date.now()-t});
  }
  result.modified=result.input.filter((f,i)=>sha(f)!==before[i]);
  assert.deepEqual(result.modified,[]);
}
