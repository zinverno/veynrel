// Separate manual repair exercise after scoring. Never modify the sealed input directory.
import fs from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
export async function run({vault,ev,result,wait,root,send,click}){
  assert(vault.startsWith('/tmp/'));
  const read=p=>fs.readFileSync(vault+'/'+p,'utf8');
  const source='Ridge Spacing.md',target='Gauge log.md',before=read(source);
  const after=before.replace('[[Caliper Readings]]','[[Gauge log]]');
  assert.notEqual(after,before);
  const content='# Gauge log\n\nFull caliper readings for the ridges.\n';
  await ev('app.vault.create("Gauge log.md",'+JSON.stringify(content)+').then(()=>true)');
  await wait('app.vault.getMarkdownFiles().length===41&&app.vault.getMarkdownFiles().every(f=>!!app.metadataCache.getFileCache(f))');
  const original=JSON.parse(fs.readFileSync('/work/research/r253/panel/hlt.json'));
  const changed=()=>original.filter(r=>r.text!==read(r.path)).map(r=>r.path);
  const btn=k=>'document.querySelector("[data-local-note='+k+']")';
  async function press(k){
    await wait('!!'+btn(k)+' && !'+btn(k)+'.disabled');
    await click(btn(k));
  }
  async function confirm(x,y){
    await wait('!!'+btn('confirm'));
    assert.equal(await ev('document.querySelector("[data-local-note-text=before]").textContent'),x);
    assert.equal(await ev('document.querySelector("[data-local-note-text=after]").textContent'),y);
    assert.equal(read(source),x);
    fs.writeFileSync(root+'/'+(x===before?'repair':'undo')+'.png',Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    await press('confirm');
    await wait('!!'+btn('history'));
    assert.equal(read(source),y);
    assert.equal(read(target),content);
  }
  await delay(500);
  await ev('app.plugins.plugins["ai-knowledge-hub"].openLocalNoteAction("Ridge Spacing.md","repair_wikilink")');
  await wait('!!'+btn('occurrence'));
  result.options=await ev('Array.from('+btn('occurrence')+'.options).map(x=>x.text)');
  assert.equal(result.options.length,2);
  assert(result.options[1].includes('Caliper Readings'));
  await ev('var occurrence='+btn('occurrence')+';occurrence.value="0";occurrence.dispatchEvent(new Event("change"))');
  assert(await ev(btn('review')+'.disabled'));
  await press('target');
  await wait('!!document.querySelector(".prompt-input")');
  await send('Input.insertText',{text:target});
  const match='Array.from(document.querySelectorAll(".suggestion-item")).find(x=>x.textContent.trim()==="Gauge log.md")';
  await wait('!!'+match);
  await click(match);
  await press('review');
  await confirm(before,after);
  result.applied=changed();
  assert.deepEqual(result.applied,[source]);
  await wait('app.metadataCache.resolvedLinks["Ridge Spacing.md"]?.["Gauge log.md"]===1');
  result.resolved=true;
  await press('history');
  await press('undo');
  await confirm(after,before);
  await wait('app.metadataCache.unresolvedLinks["Ridge Spacing.md"]?.["Caliper Readings"]===1');
  result.modified=changed();
  assert.deepEqual(result.modified,[]);
  result.undo=true;
}
