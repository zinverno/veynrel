import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';

export async function run({vault,ev,result,arm,wait}) {
  const sha=f=>createHash('sha256').update(fs.readFileSync(vault+'/'+f)).digest('hex');
  result.input=fs.readdirSync(vault).filter(f=>f.endsWith('.md'));
  const before=result.input.map(sha);
  assert.equal(before.length,60);
  await ev('app.workspace.getLeaf().openFile(app.vault.getFileByPath('+JSON.stringify(result.input[0])+')).then(()=>true)');
  const src='app.plugins.plugins['+JSON.stringify(arm)+'].env?.smart_sources';
  await wait('Object.keys('+src+'?.items??{}).length===60');
  result.minChars=await ev(src+'.settings.min_chars');
  for(let n=0;n<150;n++){
    result.indexed=await ev('Object.values('+src+'.items).filter(x=>x.vec?.length).length');
    if(result.indexed===60)break;
    await delay(1000);
  }
  assert.equal(result.minChars,1);
  assert.equal(result.indexed,60);
  result.model='TaylorAI/bge-micro-v2';
  if(arm==='smart-lookup'){
    const entry=await ev('Object.keys(app.commands.commands).find(id=>id.startsWith("smart-lookup:")&&id.includes("lookup-view"))??Object.entries(app.commands.commands).find(([,v])=>v.name.includes("Open: Lookup view"))?.[0]');
    assert(entry);
    await ev('app.commands.executeCommandById('+JSON.stringify(entry)+')');
    await wait('!!document.querySelector(".lookup-query-input")');
    await delay(3500);
    result.queries=[];
    const rows=fs.readFileSync('/assets/RET/cases.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s));
    for(const {id,query} of rows){
      const t=Date.now();
      await ev('(()=>{const a=document.querySelector(".lookup-query-input");a.value='+JSON.stringify(query)+';a.dispatchEvent(new Event("input",{bubbles:true}));a.closest("form").requestSubmit()})()');
      await delay(300);
      assert.equal(await ev('document.querySelector(".lookup-query-input").value'),query);
      await wait('document.querySelector(".smart-lookup-list-container")?.getAttribute("aria-busy")==="false"&&!!document.querySelector(".smart-lookup-list-container .smart-lookup-list")');
      await delay(140);
      const files=await ev('[...document.querySelectorAll("a.lookup-result-file-title")].map(x=>x.title)');
      const paths=[...new Set(files.map(x=>x.split('#')[0]))].slice(0,10);
      assert(paths.every(p=>result.input.includes(p)));
      result.queries.push({id,paths,ms:Date.now()-t});
    }
  }else{
    await ev('app.commands.executeCommandById("smart-connections:smart-connections-view")');
    await delay(1400);
    result.related=await ev('[...document.querySelectorAll(".sc-result-file-title[title]")].filter(x=>x.offsetWidth).map(x=>x.title)');
  }
  result.modified=result.input.filter((f,i)=>sha(f)!==before[i]);
  assert.deepEqual(result.modified,[]);
}
