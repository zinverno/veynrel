import {other} from '../r25c/participant.mjs';
import {setTimeout as delay} from 'node:timers/promises';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
export async function run(ctx) {
  const {vault,arm,plugins,ev,wait,track,command,result}=ctx;
  if(track==='HLT')return other(ctx);
  const input=fs.readdirSync(vault,{recursive:true}).filter(p=>p.endsWith('.md'));
  const sha=f=>createHash('sha256').update(fs.readFileSync(vault+'/'+f)).digest('hex');
  const before=input.map(sha);
  result.count=input.length;
  await wait('app.vault.getMarkdownFiles().length==='+input.length);
  if(arm==='host'){
    result.queries=[];
    for(const {id,query} of fs.readFileSync('/assets/RET/cases.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s))){
      await ev('app.internalPlugins.plugins["global-search"].instance.openGlobalSearch('+JSON.stringify(query)+');void 0');
      await delay(1000);
      const paths=await ev('Array.from(app.workspace.getLeavesOfType("search")[0].view.dom.resultDomLookup.keys(),k=>k.path??k.file?.path??String(k))');
      assert(paths.every(p=>input.includes(p)));
      result.queries.push({id,paths});
    }
  } else {
    const file=track==='ORG'?input.find(f=>f.startsWith('Inbox/')):input[0];
    await ev('app.workspace.getLeaf().openFile(app.vault.getFileByPath('+JSON.stringify(file)+')).then(()=>true)');
    if(arm==='candidate'){
      await command('veynrel-open-inbox');
      await wait('!!app.workspace.getLeavesOfType("veynrel-health")[0]?.view?.controller');
      await delay(900);
      result.panel=await ev('app.workspace.getLeavesOfType("veynrel-health")[0].view.contentEl.innerText.slice(0,600)');
    } else {
      await ev('app.setting.open();app.setting.openTabById('+JSON.stringify(plugins[0])+');void 0');
      await delay(1800);
      result.options=await ev('[...document.querySelectorAll(".modal.mod-settings .setting-item-name")].map(e=>e.innerText).filter(Boolean).slice(0,80)');
      if(arm==='copilot'&&result.registered.includes('copilot:open-relevant-notes-view')){
        await ev('app.setting.close()');
        await command('open-relevant-notes-view');
        await delay(2400);
        result.related=await ev('document.body.innerText.slice(-450)');
      }
    }
  }
  result.modified=input.filter((p,i)=>!fs.existsSync(vault+'/'+p)||sha(p)!==before[i]);
  assert.deepEqual(result.modified,[]);
}
