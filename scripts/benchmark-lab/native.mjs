import { collection, measure } from "./measure.mjs";
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { assertNativeRoot, launchObsidian, nativeEndpoint } from '../../scripts/native/session.mjs';
import sources from '../../research/benchmark-lab/runs/R16/sources.json' with { type: 'json' };

const [, , root, arm, size] = process.argv;
const count=Number(size ?? 0);
const hashes={};
assertNativeRoot(root);
assert.deepEqual(fs.readFileSync('/proc/net/dev','utf8').trim().split('\n').slice(2).map(row=>row.split(':')[0].trim()), ['lo']);
assert(!fs.existsSync(root));
const vault = root + '/vault', profile = root + '/profile';
const sha = p => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const json = (p, obj) => fs.writeFileSync(p, JSON.stringify(obj, null, 2) + '\n');
const plugins = [];
for (const name of arm === 'ai-flashcard-generator' ? [arm, 'obsidian-spaced-repetition'] : [arm]) {
  const source = sources.find(s => s.id === (name==="candidate"?"redesign":name));
  const id = source.manifest.id;
  plugins.push(id);
  const path = vault + '/.obsidian/plugins/' + id;
  fs.mkdirSync(path, {recursive:true});
  for (const file of ['manifest.json','main.js','styles.css']) {
    fs.copyFileSync((name==='candidate'?'/work':'/assets/'+name)+'/'+file, path+'/'+file);
    hashes[name+'/'+file]=sha(path+'/'+file);
    if(name!=='candidate')assert.equal(sha(path+'/'+file), source.hashes[file]);
  }
}
fs.mkdirSync(profile);
json(profile+'/obsidian.json', {updateDisabled:true,vaults:{lab:{path:vault,ts:Date.now(),open:true}}});
json(vault+'/.obsidian/community-plugins.json', plugins);
json(vault+'/.obsidian/app.json', {checkForUpdates:false});
const question = 'What is the code of Lake Pine?', answer = 'Violet lantern';
const file = vault + (count?'/Unit0.md':'/Pine.md');
if(count)collection(vault,count);
else
fs.writeFileSync(file, arm === 'decks' ? '#decks/lakes\n\n## '+question+'\n\n'+answer+'\n' :
  '#flashcards/lakes\n\n## Flashcards\n'+question+'::'+answer+'\n');
const result = {arm, hashes, plugins, before:sha(file), steps:[], model:'none', network:'loopback only'};
const start = Date.now();
const child = launchObsidian(root);
let socket, id=0;
try {
  const endpoint = await nativeEndpoint(root, child);
  let page;
  for(let n=0;n<150 && !page;n++){
    page=(await (await fetch(endpoint+'/json/list')).json()).find(p=>p.url.startsWith('app://obsidian.md/'));
    if(!page) await delay(100);
  }
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{socket.onopen=ok;socket.onerror=fail});
  const send = (method,params={}) => new Promise((ok,fail)=>{
    socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.id===id) m.error ? fail(m.error) : ok(m.result)};
    socket.send(JSON.stringify({id:++id,method,params}));
  });
  const ev = async expression=>{
    const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    assert(!r.exceptionDetails,JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  const wait = async expr => {
    for(let i=0;i<180;i++){if(await ev(expr))return;await delay(100)}
    throw Error('Timed out: '+expr);
  };
  await wait('window.app?.workspace?.layoutReady');
  assert.equal(await ev('app.vault.adapter.basePath'),vault);
  await wait('!!document.querySelector(".mod-trust-folder")||!!app.plugins.plugins['+JSON.stringify(plugins[0])+']');
  await ev('[...document.querySelectorAll(".mod-trust-folder button")].find(b=>/Trust author/.test(b.textContent))?.click()');
  await wait(JSON.stringify(plugins)+'.every(p=>!!app.plugins.plugins[p])');
  result.readyMs=Date.now()-start;
  await delay(1400);
  result.registered=await ev('Object.values(app.commands.commands).filter(c=>'+JSON.stringify(plugins)+'.includes(c.id.split(":")[0])).map(c=>c.id)');
  if(!count)await ev('app.workspace.getLeaf().openFile(app.vault.getFileByPath("Pine.md"))');
  await delay(450);
  await ev('app.setting.close();void 0');
  await send('Page.bringToFront');
  const command = async name => {
    const key = JSON.stringify(plugins[0]+':'+name);
    await wait('!!app.commands.commands['+key+']');
    assert(await ev('app.commands.executeCommandById('+key+')'));
    result.steps.push(name);
  };
  const click = async expression => {
    await wait('!!('+expression+')');
    const pos=await ev('(()=>{const e='+expression+';e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
    for(const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent',{...pos,type,button:'left',clickCount:1});
    result.steps.push(expression);
    await delay(350);
  };
  const select = selector => 'document.querySelector('+JSON.stringify(selector)+')';
  const btn = pattern => "[...document.querySelectorAll('button,[role=button],a')].find(e=>e.offsetWidth&&/"+pattern+"/i.test(e.innerText))";
  const veynrel = plugins[0]==='ai-knowledge-hub';
  const action = id=>click(select('[data-health-action='+id+']'));
  const started=Date.now();
  if(count){assert(veynrel);result.perf=await measure(ev,count);}
  else if (veynrel) {
    await command('veynrel-open-health');
    await action('overview-recall');
    await action('recall-refresh');
    await action('recall-start');
  } else if(arm==='decks') {
    await command('open-review-modal');
    await wait(`!!document.querySelector('[title="Click to review Pine"]')`);
    await delay(1100);
    await ev(`document.querySelector('[title="Click to review Pine"]').click()`);
    result.steps.push('Pine');
  } else if(arm==='true-recall') {
    await command('add-flashcards');
    await click(select('.modal .cm-content'));
    await send('Input.insertText',{text:question+'::'+answer});
    await click(btn('Save 1 Card'));
    await wait('document.body.innerText.includes("1 card saved")');
    for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    if(await ev("!!document.querySelector('.modal .cm-content')")){
      for (const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent',{x:16,y:95,type,button:'left',clickCount:1});
    }
    await delay(500);
    await command('review-todays-cards');
  } else if(arm==='obsidian-spaced-repetition') await command('srs-review-flashcards-in-note');
  else if(arm==='flashcard-studio') await command('review-flashcards-in-note');
  if(result.steps.length){
    const show = veynrel ? select('[data-health-action=recall-reveal]') : btn('^(show|reveal) answer');
    await wait('!!('+show+')');
    await delay(750);
    result.question=await ev('document.body.innerText.includes('+JSON.stringify(question)+')');
    if(arm==='decks'){
      for(const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key:' ',code:'Space',windowsVirtualKeyCode:32});
      result.steps.push('Space');
    } else await click(show);
    const good=btn('^Good');
    await wait('!!('+good+')');
    result.answer=await ev('document.body.innerText.includes('+JSON.stringify(answer)+')');
    result.good=await ev('('+good+').innerText');
    await click(good);
    await wait('!('+good+')');
    result.automationMs=Date.now()-started;
    await delay(1400);
    result.postGrade=await ev('document.body.innerText.slice(-450)');
  }
  result.after=sha(file);

  fs.writeFileSync(root+'/end.png',Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  result.loaded=true;
} finally {
  if(socket?.readyState===1) {
    const req={id:++id,method:'Runtime.evaluate',params:{expression:'document.body.innerText.slice(-600)',returnByValue:true}};
    result.last=await new Promise(ok=>{socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.id===id)ok(m.result?.result?.value)};socket.send(JSON.stringify(req))});
  }
  json(root+'/observation.json',result);
  socket?.close();child.kill('SIGTERM');
}
