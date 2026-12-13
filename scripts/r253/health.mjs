import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
export async function run({arm,vault,ev,result,command,wait}){
  const sha=f=>createHash('sha256').update(fs.readFileSync(vault+'/'+f)).digest('hex');
  result.input=fs.readdirSync(vault,{recursive:true}).filter(p=>p.endsWith('.md'));
  const before=result.input.map(sha);
  assert.equal(result.input.length,40);
  await wait('app.vault.getMarkdownFiles().length===40&&app.vault.getMarkdownFiles().every(f=>!!app.metadataCache.getFileCache(f))');
  await delay(800);
  if(arm==='candidate'){
    await command('veynrel-open-health');
    await wait('!!app.workspace.getLeavesOfType("veynrel-health")[0]?.view?.controller');
    await ev('window.hc=app.workspace.getLeavesOfType("veynrel-health")[0].view.controller;void 0');
    await ev('hc.runLocalScan()');
    result.predictions=await ev('hc.listFindings().filter(x=>["broken-link","orphan-note"].includes(x.type)).map(x=>[x.type,x.notePaths[0]])');
  }else if(arm==='find-unlinked-files'){
    for(const [name,out] of [['find-unlinked-files','orphaned files output.md'],['find-unresolved-link','broken links output.md']]){
      await command(name);
      await wait('!!app.vault.getFileByPath('+JSON.stringify(out)+')');
      result[out]=fs.readFileSync(vault+'/'+out,'utf8');
    }
  }
  result.modified=result.input.filter((p,i)=>sha(p)!==before[i]);
  assert.deepEqual(result.modified,[]);
}
