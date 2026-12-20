import { spawn } from "node:child_process";
// Native Obsidian, disposable synthetic vault, loopback model transport only.
import fs from 'node:fs';
import { assertNativeRoot, launchObsidian, nativeEndpoint } from './native/session.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const root = process.argv[2];
const assets = process.argv[3] ?? ROOT, stableAssets = process.argv[4];
assertNativeRoot(root);
assert(root?.startsWith('/tmp/veynrel-recall-native-') && !root.includes('..') && !fs.existsSync(root));
for (const dir of [assets, stableAssets].filter(Boolean)) for (const name of ['main.js', 'manifest.json', 'styles.css']) assert(fs.statSync(`${dir}/${name}`).isFile());
const vault = `${root}/vault`, pluginDir = `${vault}/.obsidian/plugins/ai-knowledge-hub`;
fs.mkdirSync(pluginDir, { recursive: true }); fs.mkdirSync(`${root}/profile`);
if (process.env.UX_THEME_DIR) {
  const dir=vault+'/.obsidian/themes/Minimal';
  fs.mkdirSync(dir,{recursive:true});
  for (const f of ['theme.css','manifest.json'])fs.copyFileSync(process.env.UX_THEME_DIR+'/'+f,dir+'/'+f);
  assert.equal(createHash('sha256').update(fs.readFileSync(dir+'/theme.css')).digest('hex'),'b63ef8a162529a06a945b51a4dacf73333b1d273660be26c86def455584996a8');
  fs.writeFileSync(vault+'/.obsidian/appearance.json', JSON.stringify({cssTheme:'Minimal'}));
}
const originals = {
  'Study RU.md': '---\ntags: [flashcards/db/transactions]\n---\n# Транзакции\nАтомарность: транзакция выполняется целиком либо её изменения не сохраняются.  \nИзоляция ограничивает взаимное влияние параллельных транзакций.\n',
  'Study EN.md': '# Indexes\nAn index speeds up matching lookups but writes must update the index too.\n',
  'Words.md': '---\nveynrel-recall: vocabulary\nrecall-language: en\nrecall-translation-language: ru\nrecall-direction: both\ntags: [flashcards/languages/en/travel]\ntype: personal\n---\n\n## Vocabulary\nluggage::багаж\nboarding pass::посадочный талон\n',
  'Foreign.md': '## Flashcards\n#flashcards/db2 Foreign question::Foreign answer\n',
};
if (!stableAssets) for (const [path, text] of Object.entries(originals)) fs.writeFileSync(`${vault}/${path}`, text);
else fs.writeFileSync(`${vault}/Legacy.md`, '# Legacy study\n\n## Flashcards\nWhat does an index speed up?::Matching lookups.\nWhat does atomicity preserve?::All or none of a transaction.\n');
let mode = 'normal'; const requests = [];
const server = createServer(async (req, res) => {
  let raw = ''; for await (const chunk of req) raw += chunk;
  assert.equal(req.url, '/v1/chat/completions'); const body = JSON.parse(raw); requests.push(body);
  if (mode === 'delay') await new Promise(resolve => setTimeout(resolve, 700));
  const content = mode === 'evidence' ? JSON.stringify({version:1,cards:[
    {question:'Which lake?',answer:'Pine',quote:'Lake Pine'},
    {question:'Which colour?',answer:'Violet',quote:'Violet lantern'}
  ]}) : body.messages[1].content.includes('Атомарность')
    ? 'Что означает атомарность транзакции?::Транзакция выполняется целиком либо её изменения не сохраняются.\nЧто ограничивает изоляция транзакций?::Взаимное влияние параллельных транзакций.'
    : 'Why can an index slow down writes?::Writes must update the index too.';
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ choices: [{ message: { content: mode === 'malformed' ? 'Bad response' : content }, finish_reason: mode === 'length' ? 'length' : 'stop' }] }));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const testSettings = { language: 'en', provider: 'ollama', model: 'synthetic-recall', baseUrl: `http://127.0.0.1:${server.address().port}/v1`, apiKey: '', temperature: 0.23, notifyOnCopy: false, recallPrompt: 'Synthetic upgrade custom instruction.', semanticAutoSyncSuspended: true, semantic: { enabled: false }, companion: { enabled: false }, decisions: { enabled: false }, health: { onboardingCompleted: true, profileChosen: true } };
if(stableAssets) fs.writeFileSync(`${pluginDir}/data.json`, JSON.stringify(testSettings));
fs.writeFileSync(`${vault}/.obsidian/hotkeys.json`, '{"ai-knowledge-hub:ai-flashcards-note":[{"modifiers":["Mod","Shift"],"key":"Q"}]}');
fs.writeFileSync(`${vault}/.obsidian/community-plugins.json`, '["ai-knowledge-hub"]');
fs.writeFileSync(`${vault}/.obsidian/app.json`, '{"checkForUpdates":false}');
fs.writeFileSync(`${root}/profile/obsidian.json`, JSON.stringify({ updateDisabled: true, vaults: { recall: { path: vault, ts: Date.now(), open: true } } }));
const report = { scenario: stableAssets ? 'published-stable-upgrade' : 'fresh-install', checks: [], screenshots: [], versions: {}, artifacts: {}, modelQuality: 'NOT TESTED: synthetic transport', limits: 'Linux desktop only; no physical mobile, screen reader, custom theme or offline/Sync rename inference.', exceptions: [] };
for (const name of ['main.js', 'manifest.json', 'styles.css']) { fs.copyFileSync(`${stableAssets ?? assets}/${name}`, `${pluginDir}/${name}`); report.artifacts[name] = createHash('sha256').update(fs.readFileSync(`${assets}/${name}`)).digest('hex'); }
let child, socket, sequence = 0; const pending = new Map();
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const cdp = (method, params = {}) => new Promise((resolve, reject) => { pending.set(++sequence, { resolve, reject }); socket.send(JSON.stringify({ id: sequence, method, params })); });
const ev = async expression => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); assert(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result.value; };
const wait = async expression => { for (let n = 0; n < 250; n++) { if (await ev(expression)) return; await pause(80); } throw Error(`Timeout: ${expression}; ${await ev('document.body.innerText.slice(-1800)')}`); };
const pass = async (name, expression) => { assert(await ev(expression), name); report.checks.push(name); console.log(name); };
const start = () => launchObsidian(root);
async function stop() {
  socket?.close();
  if (child && child.exitCode === null) { const exited = new Promise(resolve => child.once('exit', resolve)); child.kill('SIGTERM'); const timer=setTimeout(()=>child.kill('SIGKILL'),3000);await exited;clearTimeout(timer); }
}
async function connect() {
  const endpoint = await nativeEndpoint(root, child);
  let page; for (let n = 0; n < 250; n++) { try { page = (await (await fetch(`${endpoint}/json/list`)).json()).find(p => p.url.startsWith('app://obsidian.md/')); } catch {} if (page) break; await pause(100); }
  assert(page, 'native ready'); socket = new WebSocket(page.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  socket.onmessage = e => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') report.exceptions.push(m.params); if (m.id) { const p = pending.get(m.id); pending.delete(m.id); if (p) m.error ? p.reject(m.error) : p.resolve(m.result); } };
  await cdp('Runtime.enable'); await cdp('Network.enable'); await cdp('Network.setBlockedURLs', { urls: ['https://*'] });
  await wait('!!window.app?.workspace?.layoutReady'); assert.equal(await ev('app.vault.adapter.basePath'), vault);
  await wait("!!app.plugins.plugins['ai-knowledge-hub']?.recallAuthoring || !!document.querySelector('.mod-trust-folder')");
  if (await ev("!!document.querySelector('.mod-trust-folder')")) await ev("[...document.querySelectorAll('.mod-trust-folder button')].find(e=>/Trust author/.test(e.textContent)).click();void 0");
  await wait("!!app.plugins.plugins['ai-knowledge-hub']?.recallAuthoring && !!app.commands.commands['ai-knowledge-hub:ai-flashcards-note']");
  await ev("window.plugin=app.plugins.plugins['ai-knowledge-hub'];window.author=plugin.recallAuthoring;window.recall=author.recall;void 0");
  await cdp('Page.bringToFront');
}
async function openNote(path) {
  await ev(`(async()=>{const leaf=app.workspace.getLeavesOfType('markdown')[0]??app.workspace.getLeaf('split');await leaf.openFile(app.vault.getFileByPath(${JSON.stringify(path)}));await leaf.view.setState({...leaf.view.getState(),mode:'source',source:true},{history:false});app.workspace.setActiveLeaf(leaf,{focus:true});window.md=leaf.view;window.editor=md.editor;editor.focus();})()`);
  await wait('!!editor.cm');
}
async function key(key, modifiers = 2) {
  await ev('editor.focus();void 0'); await cdp('Page.bringToFront');
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: modifiers & 8 ? key.toUpperCase() : key, code: `Key${key.toUpperCase()}`, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0), modifiers });
  await pause(150); await ev('md.save()'); await pause(450);
}
async function openRecall(loadState = 'ready') {
  await ev("app.commands.executeCommandById('ai-knowledge-hub:veynrel-open-health');void 0");
  await wait("!!document.querySelector('[data-health-action=nav-home], [data-health-action=overview-recall]')");
  if (!(await ev("!!document.querySelector('[data-health-action=overview-recall]')"))) await click("nav-home");
  await click("overview-recall");
  await wait(`recall.getSnapshot().loadState===${JSON.stringify(loadState)}`);
}
async function click(action) {
  // A debounced note refresh can replace the element between two separate CDP calls.
  await wait("(()=>{const e=document.querySelector('[data-health-action="+action+"]');if(!e||e.disabled)return false;e.click();return true})()");
}
function retainedBytes() {
  return Object.fromEntries(['Native.excalidraw.md', '.obsidian/hotkeys.json', ...['semantic-index/vector-index.bin', 'semantic-index/vector-manifest.json', 'studio/recipes.json', 'studio/diagrams/synthetic/intent.json', 'studio/diagrams/synthetic/receipt.json'].map(p => '.obsidian/plugins/ai-knowledge-hub/' + p)].map(p => [p, createHash('sha256').update(fs.readFileSync(vault + '/' + p)).digest('hex')]));
}
async function acceptPreview() {
  await wait("!!document.querySelector('[data-recall-preview=apply]')");
  await wait("!!document.querySelector('[data-recall-preview=apply]')");
  await ev("document.querySelectorAll('[data-recall-include]:not(:checked)').forEach(e=>e.click());void 0");
  await wait("!!document.querySelector('[data-recall-preview=apply]:enabled')");
  assert((await ev("document.querySelector('[data-recall-preview=content]').textContent")).includes('::'));
  await ev("document.querySelector('[data-recall-preview=apply]').click();void 0");
}
async function generateAndInsert(call) {
  await ev('window.generation=' + call + ';void 0');
  await acceptPreview();
  await ev('generation');
}
async function shot(name) { fs.writeFileSync(`${root}/${name}.png`, Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64')); report.screenshots.push(`${name}.png`); }
async function upgradeCurrent() {
  const sha = path => createHash('sha256').update(fs.readFileSync(path)).digest('hex');
  const runtime = ['main.js','manifest.json','styles.css'];
  const store = pluginDir+'/recall/cards.json';
  await ev("app.vault.create('Words.md',"+JSON.stringify(originals['Words.md'])+").then(()=>undefined)");
  await ev('recall.initialize()'); await ev('recall.refreshCards()');
  for(const path of ['Legacy.md','Words.md']){
    await ev('recall.setScope({path:'+JSON.stringify(path)+'});recall.startSession()');
    await ev("recall.revealAnswer();recall.rate('good')"); await ev('recall.endSession();void 0');
  }
  await ev("app.vault.process(app.vault.getFileByPath('Legacy.md'),s=>s.replace('What does atomicity preserve?::All or none of a transaction.\\n',''))");
  await pause(900); await ev('recall.refreshCards()'); await ev('plugin.saveSettings()');
  await pass('Both old study and vocabulary progress, including a retired identity', "recall.service.listCards().length===6 && recall.service.listCards().some(c=>c.state==='retired') && recall.service.listCards().filter(c=>c.schedule.reviewCount===1).length===2");
  const original=await ev('recall.service.listCards()');
  await stop();
  fs.cpSync(ROOT+'tests/fixtures/upgrade-1.9.0/semantic-index',pluginDir+'/semantic-index',{recursive:true});
  const protectedPaths=['Legacy.md','Words.md','.obsidian/hotkeys.json',...['data.json','semantic-index/vector-index.bin','semantic-index/vector-manifest.json'].map(f=>'.obsidian/plugins/ai-knowledge-hub/'+f)];
  const protectedHashes=()=>Object.fromEntries(protectedPaths.map(f=>[f,sha(vault+'/'+f)]));
  const before=protectedHashes(),prior=sha(store);
  assert.equal(JSON.parse(fs.readFileSync(store)).version,4);
  const old=Object.fromEntries(runtime.map(f=>[f,sha(pluginDir+'/'+f)]));
  const pin=JSON.parse(fs.readFileSync(ROOT+'research/benchmark-lab/runs/R16/sources.json')).find(s=>s.hashes?.['main.js']===old['main.js']);
  assert(['stable','redesign'].includes(pin?.id));
  for (const f of runtime) assert.equal(pin.hashes[f],old[f]);
  report.scenario='upgrade-'+pin.id;
  report.upgrade={source:pin.sha,old,prior,before};
  fs.cpSync(vault,root+'/pre-upgrade-vault',{recursive:true});
  for (const f of runtime) {
    fs.copyFileSync(assets+'/'+f,pluginDir+'/'+f);
    assert.equal(sha(pluginDir+'/'+f),report.artifacts[f]);
  }
  child=start();await connect();await ev('recall.initialize()');
  assert.equal(sha(store),prior);assert.deepEqual(protectedHashes(),before);
  assert.deepEqual(await ev('recall.service.listCards()'),original);
  await pass('V4 opens without a write, invented events or changed settings', "recall.history().memory.events.length===0 && plugin.settings.temperature===0.23 && plugin.settings.recallPrompt==='Synthetic upgrade custom instruction.'");
  await ev("recall.setScope({path:'Words.md'});recall.startSession()");
  await ev("recall.revealAnswer();recall.rate('easy')");await ev("recall.endSession();void 0");
  assert.equal(JSON.parse(fs.readFileSync(store)).version,5);
  const copies=fs.readdirSync(pluginDir+'/recall').filter(f=>f.startsWith('cards.pre-v5-'));
  assert.equal(copies.length,1);assert.equal(sha(pluginDir+'/recall/'+copies[0]),prior);
  await ev("recall.undoRating(recall.getSnapshot().undoId)");
  assert.deepEqual(await ev('recall.service.listCards()'),original);
  const v5=sha(store);
  await stop();
  child=start();await connect();await ev('recall.initialize()');
  await pass('Verified backup and inverse survive a complete process restart', "recall.history().memory.events.length===2 && recall.history().memory.events[1].mode==='undo'");
  assert.equal(sha(store),v5);assert.deepEqual(await ev('recall.service.listCards()'),original);
  assert.deepEqual(protectedHashes(),before);
  report.upgrade.after=protectedHashes();report.upgrade.v5=v5;
  await stop();
  for(const f of runtime)fs.copyFileSync(stableAssets+'/'+f,pluginDir+'/'+f);
  child=start();await connect();await ev('recall.initialize()');
  await pass('Old reader refuses v5 without overwriting schedules', "recall.getSnapshot().loadState==='unsupported'");
  assert.equal(sha(store),v5);
  await stop();
  fs.renameSync(vault,root+'/post-upgrade-vault');
  fs.cpSync(root+'/pre-upgrade-vault',vault,{recursive:true});
  child=start();await connect();await ev('recall.initialize()');
  assert.deepEqual(await ev('recall.service.listCards()'),original);
  assert.equal(sha(store),prior);assert.deepEqual(protectedHashes(),before);
  report.upgrade.rollback=sha(store);
  assert.equal(requests.length,0);
  assert.deepEqual(report.exceptions,[]);
  report.checks.push('Complete rollback restores all six identities, settings, indexes, hotkeys and Markdown without transport');
}

// The native worker owns this private Xvfb display. Never record the operator desktop.
const capture = process.env.RECALL_VIDEO === "1";
if (capture) {
  assert(process.env.VEYNREL_NATIVE_CONTROL && process.env.DISPLAY);
  const env = JSON.parse(fs.readFileSync(process.env.VEYNREL_NATIVE_CONTROL+'/environment.json'));
  assert(env.backend === 'xvfb-openbox' && env.privateDisplay === true && env.display === process.env.DISPLAY);
}
const recorder = capture && spawn('ffmpeg',['-hide_banner','-loglevel','error','-f','x11grab','-draw_mouse','0','-framerate','12','-video_size','1600x1000','-i',process.env.DISPLAY+'+0,0','-c:v','libx264','-preset','veryfast','-threads','2','-pix_fmt','yuv420p','-movflags','+faststart',root+'/recall.mp4'],{stdio:['pipe','ignore','inherit']});
const recording = recorder && new Promise(resolve=>recorder.once('exit',resolve));
try {
  child = start(); await connect();
  report.versions = await ev("({obsidian:document.title.match(/Obsidian ([0-9.]+)/)?.[1],electron:process.versions.electron})");
  if (stableAssets && JSON.parse(fs.readFileSync(stableAssets+'/manifest.json')).version==='2.5.0') {
    await upgradeCurrent();
  } else {
  if(!stableAssets) {
    assert(!fs.existsSync(`${pluginDir}/recall/cards.json`));
    await pass('Fresh install loads default settings without keys or a Recall store', "!author.getSnapshot().configured && recall.getSnapshot().loadState==='uninitialized'");
    const { health, semantic, companion, decisions, ...general } = testSettings;
    await ev(`Object.assign(plugin.settings,${JSON.stringify(general)});plugin.saveSettings()`);
    for (const [key, patch] of Object.entries({ health, semantic, companion, decisions })) {
      await ev(`Object.assign(plugin.settings[${JSON.stringify(key)}],${JSON.stringify(patch)});plugin.saveSettings()`);
    }
  }
  if (stableAssets) {
    assert.equal(await ev('plugin.manifest.version'), '2.3.1');
    await ev('plugin.studio.registry.add(plugin.studio.registry.duplicate(plugin.studio.registry.list()[0]))');
    await ev("app.workspace.getLeaf('tab').setViewState({type:'veynrel-studio',active:true})");
    await wait("app.workspace.getLeavesOfType('veynrel-studio').length===1");
    await ev("app.workspace.saveLayout()");
    await ev('recall.initialize()'); await ev('recall.refreshCards()');
    await ev('recall.startSession()'); await ev("recall.revealAnswer();recall.rate('good')"); await ev('recall.endSession();void 0');
    await ev("app.vault.process(app.vault.getFileByPath('Legacy.md'),s=>s.replace('What does atomicity preserve?::All or none of a transaction.\\n',''))");
    await ev('recall.refreshCards()'); await ev('plugin.saveSettings()');
    await pass('Published 2.3.1 creates real v3 data with reviewed and retired cards', "recall.service.listCards().length===2 && recall.service.listCards().some(c=>c.state==='retired') && recall.service.listCards().some(c=>c.schedule.reviewCount===1)");
    await stop();
    fs.cpSync(ROOT + 'tests/fixtures/upgrade-1.9.0/semantic-index', pluginDir + '/semantic-index', { recursive: true });
    const legacy = ROOT + 'scripts/studio-first-open-legacy/';
    fs.mkdirSync(pluginDir + '/studio/diagrams/synthetic', { recursive: true });
    for (const file of ['receipt.json', 'intent.json']) fs.copyFileSync(legacy + file, pluginDir + '/studio/diagrams/synthetic/' + file);
    fs.copyFileSync(legacy + 'Native.excalidraw.md', vault + '/Native.excalidraw.md');
    fs.cpSync(vault, `${root}/pre-upgrade-vault`, { recursive: true });
    const oldRaw=fs.readFileSync(`${pluginDir}/recall/cards.json`,'utf8'), oldSettings=fs.readFileSync(`${pluginDir}/data.json`,'utf8');
    const oldCards=JSON.parse(oldRaw).cards; assert.equal(JSON.parse(oldRaw).version,3);
    report.upgrade={ stableVersion:'2.3.1', stableSource:fs.readFileSync(`${stableAssets}/SOURCE_COMMIT`,'utf8').trim(), stableArtifacts:Object.fromEntries(['main.js','manifest.json','styles.css'].map(n=>[n,createHash('sha256').update(fs.readFileSync(`${stableAssets}/${n}`)).digest('hex')])), originalStoreSha256:createHash('sha256').update(oldRaw).digest('hex'), originalCardCount:Object.keys(oldCards).length };
    report.upgrade.retained = { stable: retainedBytes() };
    assert(fs.readFileSync(vault + '/.obsidian/workspace.json', 'utf8').includes('veynrel-studio'));
    for (const name of ['main.js','manifest.json','styles.css']) fs.copyFileSync(`${assets}/${name}`,`${pluginDir}/${name}`);
    child=start(); await connect(); await ev('recall.initialize()');
    assert.equal(fs.readFileSync(`${pluginDir}/recall/cards.json`,'utf8'),oldRaw);
    assert.equal(fs.readFileSync(`${pluginDir}/data.json`,'utf8'),oldSettings);
    assert.equal(fs.readFileSync(`${vault}/.obsidian/hotkeys.json`,'utf8'),fs.readFileSync(`${root}/pre-upgrade-vault/.obsidian/hotkeys.json`,'utf8'));
    assert.equal(fs.readFileSync(`${vault}/Legacy.md`,'utf8'),fs.readFileSync(`${root}/pre-upgrade-vault/Legacy.md`,'utf8'));
    await pass('Restored Studio leaves have no view, command or runtime owner', "plugin.studio===undefined && !app.workspace.getLeavesOfType('veynrel-studio').length && !Object.keys(app.commands.commands).some(k=>k.startsWith('ai-knowledge-hub:') && /studio|community/i.test(k))");
    report.upgrade.retained.upgrade = retainedBytes();
    assert.deepEqual(report.upgrade.retained.upgrade, report.upgrade.retained.stable);
    const loaded=await ev('recall.service.listCards()');
    for(const old of Object.values(oldCards)) for(const [key,value] of Object.entries(old)) assert.deepEqual(loaded.find(c=>c.id===old.id)[key],value);
    await pass('Upgrade loads legacy cards without writing settings/store or losing preferences', "plugin.settings.temperature===0.23 && plugin.settings.notifyOnCopy===false && plugin.settings.recallPrompt==='Synthetic upgrade custom instruction.'");
    await ev("window.originalWrite=app.vault.adapter.write;app.vault.adapter.write=async function(path,...args){if(path.includes('/cards.pre-v4-'))throw Error('synthetic backup failure');return originalWrite.call(this,path,...args)};void 0");
    await ev("app.vault.process(app.vault.getFileByPath('Legacy.md'),s=>'---\\ntags: [flashcards/import]\\n---\\n'+s)");
    await ev('recall.refreshCards()');
    assert.equal(fs.readFileSync(`${pluginDir}/recall/cards.json`,'utf8'),oldRaw);
    await pass('Migration backup failure blocks the store and preserves stable bytes', "recall.getSnapshot().loadState==='unavailable'");
    await ev('app.vault.adapter.write=originalWrite;recall.retryLoad()'); await ev('recall.refreshCards()');
    const backups=fs.readdirSync(`${pluginDir}/recall`).filter(n=>n.startsWith('cards.pre-v4-'));
    assert.equal(backups.length,1); assert.equal(fs.readFileSync(`${pluginDir}/recall/${backups[0]}`,'utf8'),oldRaw);
    assert.equal(JSON.parse(fs.readFileSync(`${pluginDir}/recall/cards.json`,'utf8')).version,4);
    for(const old of Object.values(oldCards)) assert.deepEqual((await ev('recall.service.listCards()')).find(c=>c.id===old.id).schedule,old.schedule);
    await pass('First successful mutation verifies an exact stable backup before v4 persistence', "recall.getSnapshot().loadState==='ready'");
    report.upgrade.backupSha256=createHash('sha256').update(fs.readFileSync(`${pluginDir}/recall/${backups[0]}`)).digest('hex');
    await ev("app.vault.rename(app.vault.getFileByPath('Legacy.md'),'Moved Legacy.md')"); await pause(750);
    await ev("app.vault.process(app.vault.getFileByPath('Moved Legacy.md'),s=>s.replace('What does an index','#flashcards/legacy What does an index'))"); await pause(750);
    for(const old of Object.values(oldCards)) assert.deepEqual((await ev('recall.service.listCards()')).find(c=>c.id===old.id).schedule,old.schedule);
    await pass('Migrated schedules and identities survive observed move and retag', "recall.service.listCards().every(c=>c.path==='Moved Legacy.md')");
    await ev("app.vault.modify(app.vault.getFileByPath('Moved Legacy.md'),'# Intentionally removed questions\\n')"); await pause(750);
    assert.equal(requests.length,0);
    await ev("app.plugins.disablePlugin('ai-knowledge-hub')");
    for(const [path,text] of Object.entries(originals)) await ev(`app.vault.create(${JSON.stringify(path)},${JSON.stringify(text)}).then(()=>undefined)`);
    await ev("app.plugins.enablePlugin('ai-knowledge-hub')"); await wait("!!app.plugins.plugins['ai-knowledge-hub']?.recallAuthoring");
    await ev("window.plugin=app.plugins.plugins['ai-knowledge-hub'];window.author=plugin.recallAuthoring;window.recall=author.recall;void 0");
  }
  assert.equal(await ev('plugin.manifest.version'), JSON.parse(fs.readFileSync(`${assets}/manifest.json`)).version);
  await openNote('Study RU.md');
  await ev("editor.setCursor({line:editor.lastLine(),ch:editor.getLine(editor.lastLine()).length});void 0");
  await cdp('Input.insertText', { text: '\nManual before generation.  ' }); await ev('md.save()');
  await ev("window.before=editor.getValue();author.requestGeneration();author.configure({tag:'flashcards/db/transactions'});void 0");
  await generateAndInsert('author.generate()');
  await pass('RU generation uses the captured editor and admits two questions', "author.getSnapshot().result?.status==='success' && recall.getSnapshot().summary.active===2 && editor.getValue().includes('#flashcards/db/transactions Что')");
  assert.equal(fs.readFileSync(`${vault}/Study RU.md`,'utf8'),await ev('editor.getValue()'));
  await ev('window.generated=editor.getValue();void 0'); await shot('ru-generated');
  await key('z'); await pass('One native Ctrl+Z removes generation and preserves earlier manual typing', 'editor.getValue()===before && recall.getSnapshot().summary.active===0');
  assert.equal(fs.readFileSync(`${vault}/Study RU.md`,'utf8'),await ev('before'));
  await key('z', 10); await wait('recall.getSnapshot().summary.active===2'); await pass('Native Ctrl+Shift+Z restores the identical block and active cards', 'editor.getValue()===generated && recall.getSnapshot().summary.active===2');
  assert.equal(fs.readFileSync(`${vault}/Study RU.md`,'utf8'),await ev('generated'));
  await ev("editor.setCursor({line:editor.lastLine(),ch:editor.getLine(editor.lastLine()).length});void 0"); await cdp('Input.insertText', { text: 'Manual after generation.' }); await ev('md.save()');
  await key('z'); await pass('A later manual edit has its own Undo step', 'editor.getValue()===generated');
  await openNote('Study EN.md'); await ev("app.commands.executeCommandById('ai-knowledge-hub:ai-flashcards-note');void 0"); await acceptPreview(); await wait("author.getSnapshot().result?.status==='success'");
  await pass('Existing command appends EN questions through the same generator', "editor.getValue().includes('Why can an index slow down writes?::')");
  await ev("app.vault.create('Reading.md','# Indexes\\nAn index speeds up matching lookups but writes must update the index too.\\n').then(()=>undefined)");
  await openNote('Reading.md'); await ev("editor.setCursor({line:editor.lastLine(),ch:0});void 0");
  await cdp('Input.insertText',{text:'Manual neighbor before.\n'}); await ev('md.save()');
  await ev("window.readingBefore=editor.getValue();md.setState({...md.getState(),mode:'preview'},{history:false})");
  await generateAndInsert('author.generateForNote(md.file)');
  await pass('Reading-view generation activates the editor, saves the actual file and admits the queue', "author.getSnapshot().result?.status==='success' && md.getMode()==='source' && recall.service.listCards({path:'Reading.md',state:'active'}).length===1");
  assert.equal(fs.readFileSync(`${vault}/Reading.md`,'utf8'),await ev('editor.getValue()'));
  await ev("window.readingGenerated=editor.getValue();recall.setScope({path:'Reading.md'});recall.startSession()");
  await key('z'); await pass('Reading-view Undo invalidates the active queue and preserves adjacent typing', "editor.getValue()===readingBefore && !recall.getSnapshot().session && recall.service.listCards({path:'Reading.md',state:'active'}).length===0");
  assert.equal(fs.readFileSync(`${vault}/Reading.md`,'utf8'),await ev('readingBefore'));
  await key('z',10); await pass('Reading-view Redo restores the exact saved block and queue', "editor.getValue()===readingGenerated && recall.service.listCards({path:'Reading.md',state:'active'}).length===1");
  await ev("editor.setCursor({line:editor.lastLine(),ch:0});void 0"); await cdp('Input.insertText',{text:'Manual neighbor after.'}); await ev('md.save()');
  await key('z'); await pass('Typing after Reading-view generation remains a separate Undo step', 'editor.getValue()===readingGenerated');
  await ev('recall.setScope({});void 0');
  await ev("app.vault.create('Partial.md','# Index cost\\nWrites must maintain indexes too.\\n').then(()=>undefined)"); await openNote('Partial.md');
  await ev(`window.beforePartial=recall.service.listCards();window.savedMetadataMethods={};
    for (const method of ['write','process']) {
      const original=app.vault.adapter[method];
      savedMetadataMethods[method]=original;
      app.vault.adapter[method]=async function(path,...args) {
        if(path.endsWith('/recall/cards.json'))throw Error('synthetic store failure');
        return original.call(this,path,...args);
      };
    }void 0`);
  const beforePartialRequests=requests.length; await generateAndInsert('author.generateForNote(md.file)');
  await pass('Metadata failure reports a partial result while keeping the saved questions', "author.getSnapshot().result?.status==='partial' && author.getSnapshot().result?.reason==='recall-update-failed' && recall.getSnapshot().loadState==='unavailable'");
  assert(fs.readFileSync(`${vault}/Partial.md`,'utf8').includes('Why can an index slow down writes?::'));
  await openRecall('unavailable'); await shot('partial-metadata-failure');
  await ev('Object.assign(app.vault.adapter,savedMetadataMethods);recall.retryLoad()'); await ev('recall.refreshCards()');
  const afterPartial=await ev('recall.service.listCards()');
  for(const old of await ev('beforePartial')) assert.deepEqual(afterPartial.find(c=>c.id===old.id).schedule,old.schedule);
  await pass('Retry-load and Refresh recover saved questions and exact schedules without regenerating', "recall.getSnapshot().loadState==='ready' && recall.service.listCards({path:'Partial.md',state:'active'}).length===1");
  assert.equal(requests.length,beforePartialRequests+1);
  const count = requests.length;
  await openRecall(); await pause(500); await wait('!recall.getSnapshot().ingesting'); await ev('recall.refreshCards()');
  await pass('Vocabulary imports locally with two independent directions', "recall.service.listCards({state:'active'}).filter(c=>c.kind==='vocabulary').length===4"); assert.equal(requests.length, count);
  await ev("(async()=>{window.beforeBadVocabulary=recall.service.listCards({path:'Words.md'});await app.vault.process(app.vault.getFileByPath('Words.md'),s=>s.replace('## Vocabulary','## Words'));})()"); await pause(750);
  await pass('An unrecognized vocabulary heading reports the note and preserves existing cards', "recall.getSnapshot().sourceIssue?.path==='Words.md' && JSON.stringify(recall.service.listCards({path:'Words.md'}))===JSON.stringify(beforeBadVocabulary)");
  await shot('invalid-vocabulary-heading');
  await ev(`app.vault.modify(app.vault.getFileByPath('Words.md'),${JSON.stringify(originals['Words.md'])})`); await pause(750);
  await ev("app.vault.process(app.vault.getFileByPath('Words.md'),s=>s.replace('luggage::багаж','luggage багаж'))"); await pause(750);
  await pass('Malformed vocabulary entry reports the exact line without a model request', "recall.getSnapshot().sourceIssue?.path==='Words.md' && recall.getSnapshot().sourceIssue?.line===11 && document.querySelector('.veynrel-recall-source')?.textContent.includes('Words.md:11')");
  assert.equal(requests.length, count); await shot('invalid-vocabulary-line');
  await ev(`app.vault.modify(app.vault.getFileByPath('Words.md'),${JSON.stringify(originals['Words.md'])})`); await pause(750);
  await ev("recall.setScope({kind:'study',tag:'flashcards/db'});recall.startSession()");
  await pass('Parent scope excludes db2 from counters and question', "recall.getSnapshot().summary.active===2 && recall.getSnapshot().session.card.path==='Study RU.md'");
  await click('recall-reveal'); await ev("document.querySelector('[data-health-action=recall-good]').focus();void 0");
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: '3', code: 'Digit3', windowsVirtualKeyCode: 51 });
  await wait('!recall.getSnapshot().reviewSaving && recall.getSnapshot().session.reviewed===1');
  await pass('Native rating key 3 commits one review in the selected topic', 'recall.getSnapshot().session.reviewed===1'); await ev('recall.endSession();void 0');
  await ev("window.graded=recall.history().memory.events.at(-1);void 0");
  await click('recall-undo');
  await wait("!recall.getSnapshot().reviewSaving");
  await pass('Undo appends an inverse and restores exact previous schedule', "recall.history().memory.events.at(-1).reverses===graded.id && JSON.stringify(recall.service.getCard(graded.card).schedule)===JSON.stringify(graded.before)");
  await ev("document.querySelector('.veynrel-recall-draft').open=true;void 0");
  await wait("!!document.querySelector('[data-health-action=recall-save-policy]')");
  await shot('progress');
  await ev("recall.startSession()"); await click('recall-reveal'); await click('recall-good'); await wait('!recall.getSnapshot().reviewSaving'); await ev('recall.endSession();void 0');
  await ev("recall.setScope({kind:'vocabulary',language:'en',path:'Words.md'});recall.startSession()");
  await pass('Vocabulary hides translation until reveal and shows language direction', "!recall.getSnapshot().session.card.answer && !!document.querySelector('.veynrel-recall-review').textContent.match(/en → ru|ru → en/)");
  await shot('vocabulary-question');
  await click('recall-reveal'); await click('recall-easy'); await wait('!recall.getSnapshot().reviewSaving'); await ev('recall.endSession();window.wordHistory=recall.service.listCards({path:"Words.md"}).map(c=>[c.id,c.schedule]);void 0');
  await ev("app.vault.rename(app.vault.getFileByPath('Words.md'),'Moved Words.md')"); await pause(700);
  await ev("app.vault.process(app.vault.getFileByPath('Moved Words.md'),s=>s.replace('flashcards/languages/en/travel','flashcards/languages/en/airport').replace('luggage::багаж\\nboarding pass::посадочный талон','boarding pass::посадочный талон\\nluggage::багаж'))"); await pause(750);
  await pass('Rename, reorder and retag preserve IDs and schedules', "JSON.stringify(recall.service.listCards({path:'Moved Words.md'}).map(c=>[c.id,c.schedule]))===JSON.stringify(wordHistory)");
  await ev("app.vault.process(app.vault.getFileByPath('Moved Words.md'),s=>s.replace('recall-direction: both','recall-direction: forward'))"); await pause(750);
  await pass('Disabling reverse direction retires its cards without deleting progress', "recall.service.listCards({path:'Moved Words.md',state:'active'}).length===2 && recall.service.listCards({path:'Moved Words.md'}).length===4");
  await ev("app.vault.process(app.vault.getFileByPath('Moved Words.md'),s=>s.replace('recall-direction: forward','recall-direction: both'))"); await pause(750);
  await pass('Re-enabling reverse restores exact histories', "JSON.stringify(recall.service.listCards({path:'Moved Words.md'}).map(c=>[c.id,c.schedule]))===JSON.stringify(wordHistory)");
  fs.writeFileSync(`${root}/word-history.json`, JSON.stringify(await ev('wordHistory')));
  await ev(`app.vault.create('Words.md',${JSON.stringify(originals['Words.md'])}).then(()=>undefined)`); await pause(700);
  assert.equal(await ev("recall.refreshNote('Words.md')"), 'updated', 'Reused path must import independently');
  await pass('A new dictionary on the renamed source path imports independent cards', "recall.service.listCards({path:'Words.md',state:'active'}).length===4 && recall.service.listCards({path:'Words.md'}).every(c=>c.schedule.reviewCount===0 && !wordHistory.some(([id])=>id===c.id))");
  await ev("recall.setScope({kind:'vocabulary',path:'Words.md'});recall.startSession()"); await click('recall-reveal'); await click('recall-easy');
  await wait('!recall.getSnapshot().reviewSaving && recall.getSnapshot().session.reviewed===1'); await ev('recall.endSession();void 0');
  assert.deepEqual(await ev("recall.service.listCards({path:'Moved Words.md'}).map(c=>[c.id,c.schedule])"), await ev('wordHistory'));
  await pass('Reviewing the reused path leaves the moved dictionary history unchanged', "recall.service.listCards({path:'Words.md'}).filter(c=>c.schedule.reviewCount===1).length===1");
  fs.writeFileSync(`${root}/reused-word-history.json`, JSON.stringify(await ev("recall.service.listCards({path:'Words.md'}).map(c=>[c.id,c.schedule])")));
  await ev("app.vault.rename(app.vault.getFileByPath('Words.md'),'Reused Words.md')"); await pause(700);
  await ev("app.vault.rename(app.vault.getFileByPath('Moved Words.md'),'Words.md')"); await pause(700);
  assert.deepEqual(await ev("recall.service.listCards({path:'Words.md'}).map(c=>[c.id,c.schedule])"), await ev('wordHistory'));
  await ev("app.vault.rename(app.vault.getFileByPath('Words.md'),'Moved Words.md')"); await pause(700);
  await ev('recall.refreshCards()');
  await pass('Full refresh and repeated moves retain both independent dictionaries', "recall.getSnapshot().inventoryResult.committed && recall.service.listCards().filter(c=>['Moved Words.md','Reused Words.md'].includes(c.path)&&c.state==='active').length===8");
  await ev("app.vault.create('Plain.md','Only prose.').then(()=>undefined)"); await pause(700);
  await ev(`window.recallWrites=0;window.savedCounters={};
    for (const method of ['write','process']) {
      const original=app.vault.adapter[method];
      savedCounters[method]=original;
      app.vault.adapter[method]=async function(path,...args) {
        if(path.endsWith('/recall/cards.json'))recallWrites++;
        return original.call(this,path,...args);
      };
    }void 0`);
  const beforeProse = fs.readFileSync(`${pluginDir}/recall/cards.json`, 'utf8');
  for (let i=0;i<3;i++) { await ev(`app.vault.modify(app.vault.getFileByPath('Plain.md'),'Only prose ${i}.')`); await pause(700); }
  await pass('Three saved prose edits issue zero cards.json writes in native Obsidian', 'recallWrites===0');
  assert.equal(fs.readFileSync(`${pluginDir}/recall/cards.json`, 'utf8'), beforeProse);
  await ev('Object.assign(app.vault.adapter,savedCounters);void 0');
  await openNote('Study EN.md'); mode = 'length'; const original = await ev('editor.getValue()'); await ev('author.generateForNote(md.file)');
  assert.equal(await ev('editor.getValue()'), original); await pass('Length completion makes no insertion', "author.getSnapshot().result?.status==='error'"); mode = 'normal';
  mode = 'malformed'; await ev('author.generateForNote(md.file)');
  assert.equal(await ev('editor.getValue()'), original); await pass('Malformed output makes no insertion and no repair request', "author.getSnapshot().result?.reason==='invalid-output'");
  mode = 'delay'; await ev('window.pendingGeneration=author.generateForNote(md.file);void 0'); await pause(100);
  await ev("editor.replaceRange('Concurrent user edit.\\n',{line:0,ch:0});md.save()"); await ev('pendingGeneration');
  await pass('Source edits while the model waits are preserved and block generation apply', "author.getSnapshot().result?.reason==='conflict' && editor.getValue().startsWith('Concurrent user edit.')"); mode = 'normal';
  await ev("app.vault.create('Long.md','Selected fact.\\n'+'x'.repeat(32001)).then(()=>undefined)"); await openNote('Long.md');
  const beforeLong = requests.length; await ev('author.generateForNote(md.file)');
  await pass('Long input is rejected before transport', "author.getSnapshot().result?.reason==='source-too-long'"); assert.equal(requests.length, beforeLong);
  await ev("editor.setSelection({line:0,ch:0},{line:0,ch:14});author.requestGeneration();void 0"); await generateAndInsert('author.generate()');
  assert.equal(requests.at(-1).messages[1].content, 'Selected fact.'); await pass('Explicit selection bounds long-note generation', "author.getSnapshot().result?.status==='success'");
  mode = 'evidence';
  await ev("app.vault.create('Pine.md','Lake Pine uses a Violet lantern.').then(()=>undefined)");
  await openNote('Pine.md');
  for(const choice of ['cancel','apply']){
    await ev("window.pendingDraft=author.generateForNote(md.file);void 0");
    await wait("!!document.querySelector('[data-recall-preview=apply]:enabled')");
    await ev("{document.querySelector('[data-recall-include]').click();const field=document.querySelectorAll('.modal .veynrel-recall-draft textarea')[3];field.value='Violet lantern';field.dispatchEvent(new Event('input',{bubbles:true}));}void 0");
    await wait("!!document.querySelector('[data-recall-preview=apply]:enabled')");
    await shot('draft-'+choice);
    await ev(`document.querySelector('[data-recall-preview=${choice}]').click();pendingDraft`);
    const bytes=fs.readFileSync(vault+'/Pine.md','utf8');
    if(choice==='cancel')assert.equal(bytes,'Lake Pine uses a Violet lantern.');
    else assert(bytes.includes('Which colour?::Violet lantern')&&bytes.includes('veynrel-evidence:1')&&bytes.includes('"edited"')&&!bytes.includes('Which lake?'));
  }
  report.checks.push('Quoted draft cancel preserves bytes, Apply saves only the edited selection with provenance');
  mode='normal';
  const noTransport = requests.length;
  await pause(750); await wait("!recall.getSnapshot().ingesting");
  await openRecall();
  await ev("recall.setScope({path:'Pine.md'});void 0");
  const library = () => ev("document.querySelector('[data-recall-panel=library]').open=true;void 0");
  await library();await click('recall-library');
  await click('recall-suspend'); await wait("!recall.getSnapshot().reviewSaving");
  await pass('Suspend excludes the current identity without deleting it', "recall.history().memory.suspended.length===1 && recall.library().length===1 && !recall.service.listDue(Date.now(),1,{path:'Pine.md'}).length");
  await library(); await click('recall-suspend');await wait("!recall.getSnapshot().reviewSaving");
  await pass('Resume leaves the card eligible for study', "recall.history().memory.suspended.length===0 && recall.service.listDue(Date.now(),1,{path:'Pine.md'}).length===1");
  await ev("app.vault.process(app.vault.getFileByPath('Pine.md'),s=>s.replace('uses a Violet lantern','uses a Blue lantern'))");
  await pause(900);
  await pass('Source-only change produces a stale quote lead', "recall.inspect('Pine.md','',new AbortController().signal).then(f=>f.some(x=>x.kind==='stale'))");
  await library();await click('recall-inspect');await wait("!!document.querySelector('[data-health-action=recall-defer]')");
  await shot('changed-source');
  await openNote('Pine.md');
  await ev("window.manual=author.addManual('Pine.md','Local manual?::Local answer');void 0");
  await wait("!!document.querySelector('[data-recall-preview=apply]:enabled')");
  await ev("document.querySelector('[data-recall-preview=apply]').click();manual");
  assert(fs.readFileSync(vault+'/Pine.md','utf8').includes('Local manual?::Local answer'));
  const exercises = [
    {type:'typed',prompt:'Colour?',answers:['Violet','Purple'],example:'Hidden-example'},
    {type:'cloze',prompt:'The […] lantern',answers:['violet']},
    {type:'choice',prompt:'Which lake?',answers:['Pine'],options:['Pine','Cedar']},
    {type:'practice',prompt:'Explain a lake code',answers:['Rubric-'+ 'example '.repeat(120).trim()]}
  ];
  const sample = '## Flashcards\n'+exercises.map(x=>'@veynrel-card-v1 '+JSON.stringify(x)).join('\n')+'\n';
  await ev("app.vault.create('Exercise.md',"+JSON.stringify(sample)+").then(()=>undefined)");
  await pause(600); await ev("recall.refreshNote('Exercise.md')");
  await openRecall();
  await ev("recall.setScope({path:'Exercise.md'});void 0");
  await pass('Manual Apply and versioned exercise ingestion work offline', "recall.library().length===4");
  await ev("recall.startSession()");
  await ev("for(const type of ['markdown','empty'])for(const leaf of app.workspace.getLeavesOfType(type))leaf.detach();app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();void 0");
  const types = new Set();
  for (let i=0;i<4;i++) {
    await wait("!!document.querySelector('[data-health-action=recall-reveal]')");
    const type = await ev("recall.getSnapshot().session.card.exercise.type");
    types.add(type);
    await pass(type+' answer absent until explicit reveal', "(()=>{const s=recall.getSnapshot().session.card;return !('answer' in s)&&!('matched' in s.exercise)&&!('example' in s.exercise)&& !/Hidden-example|Rubric-|@veynrel-card-v1/.test(document.querySelector('.veynrel-recall-review').outerHTML)})()");
    if(type==='choice') await ev("document.querySelector('.veynrel-recall-review input[type=radio]').click();void 0");
    else await ev("{const f=document.querySelector('.veynrel-recall-review textarea');f.value=' Purple ';f.dispatchEvent(new Event('input'))}void 0");
    if(capture) await pause(800);
    await click('recall-reveal');
    if(capture) await pause(800);
    if(type==='typed') await pass('Explicit alternate answer is accepted', 'recall.getSnapshot().session.card.exercise.matched===true');
    if(type==='practice'){
      await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:false});
      await pause(300);
      await pass('Long rubric wraps in a narrow review', "(()=>{const e=document.querySelector('.veynrel-recall-answer');return e.textContent.includes('Rubric-')&&e.scrollWidth<=e.clientWidth+1&&recall.getSnapshot().session.card.exercise.matched===undefined})()");
      await shot('practice-390');
      await cdp('Emulation.clearDeviceMetricsOverride');
    }
    await click('recall-good');await wait('!recall.getSnapshot().reviewSaving');
  }
  assert.equal(types.size,4);
  await ev('recall.endSession();void 0');
  await ev("document.querySelector('[data-recall-panel=library]').open=true;void 0");
  await click('recall-library');
  await pass('Library filters to four exercises', "!!document.querySelector('[data-health-action=recall-inspect]')");
  await ev("document.querySelector('[data-health-action=recall-library]').closest('details').open=false;void 0");
  const openExam = () => ev("document.querySelector('[data-recall-panel=exam]').open=true;void 0");
  await openExam(); await click('exam-start'); await wait("!!document.querySelector('[data-health-action=exam-check]')");
  const examRaw = fs.readFileSync(pluginDir+'/recall/cards.json','utf8');
  await ev("{const f=document.querySelector('[data-health-action=exam-check]').closest('details').querySelector('select,textarea');f.value=f.options?f.options[1].value:'Sample attempt'}void 0");
  await click('exam-check');await click('exam-next');await wait("!!document.querySelector('[data-health-action=exam-check]')");
  await pass('Exam saves fixed IDs and progress without answer text', "(()=>{const e=app.loadLocalStorage('ai-knowledge-hub:exam-v1');return e.index===1 && e.ids.length===4 && !JSON.stringify(e).includes('Sample attempt')})()");
  await shot('exam-progress');
  assert.equal(requests.length,noTransport);
  // Persist the override through an actual plugin reload; no inference is made by these checks.
  await ev("author.savePrompt('CUSTOM RECALL INSTRUCTION')");
  await ev("app.plugins.disablePlugin('ai-knowledge-hub')"); await ev("app.plugins.enablePlugin('ai-knowledge-hub')");
  await wait("!!app.plugins.plugins['ai-knowledge-hub']?.recallAuthoring");
  await ev("window.plugin=app.plugins.plugins['ai-knowledge-hub'];window.author=plugin.recallAuthoring;window.recall=author.recall;recall.initialize()");
  assert.deepEqual(await ev("recall.service.listCards({path:'Moved Words.md'}).map(c=>[c.id,c.schedule])"), JSON.parse(fs.readFileSync(`${root}/word-history.json`)));
  await pass('Owner restart preserves prompt and exact vocabulary schedules', "plugin.settings.recallPrompt==='CUSTOM RECALL INSTRUCTION'");
  await stop();
  child = start(); await connect(); await ev('recall.initialize()');
  assert.deepEqual(await ev("recall.service.listCards({path:'Moved Words.md'}).map(c=>[c.id,c.schedule])"), JSON.parse(fs.readFileSync(`${root}/word-history.json`)));
  if (stableAssets) {
    report.upgrade.retained.restart = retainedBytes();
    assert.deepEqual(report.upgrade.retained.restart, report.upgrade.retained.stable);
  }
  await pass('Full Obsidian process restart preserves vocabulary history and prompt', "plugin.settings.recallPrompt==='CUSTOM RECALL INSTRUCTION'");
  assert.deepEqual(await ev("recall.service.listCards({path:'Reused Words.md'}).map(c=>[c.id,c.schedule])"), JSON.parse(fs.readFileSync(`${root}/reused-word-history.json`)));
  await pass('Reused-path dictionary history survives full process restart independently', "recall.service.listCards({path:'Reused Words.md',state:'active'}).length===4");
  await openRecall();
  await ev("recall.setScope({path:'Exercise.md'});void 0");
  await openExam(); await click('exam-resume'); await wait("!!document.querySelector('[data-health-action=exam-check]')");
  await pass('Exam resumes after process restart on the second prompt', "document.querySelector('[data-health-action=exam-check]').closest('details').textContent.includes('2/4')");
  assert.equal(fs.readFileSync(pluginDir+'/recall/cards.json','utf8'),examRaw);
  await ev("recall.setScope({kind:'vocabulary',tag:'flashcards/languages/en'});void 0");
  await ev("for(const type of ['markdown','empty'])for(const leaf of app.workspace.getLeavesOfType(type))leaf.detach();app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();void 0");
  if (process.env.UX_THEME_DIR) await pass('Minimal 9.1.4 loaded', "app.customCss.theme==='Minimal'");
  for (const language of ['en', 'ru']) {
    await ev("app.setting.open();app.setting.openTabById('ai-knowledge-hub');void 0");
    await ev(`{const s=[...app.setting.modalEl.querySelectorAll('select')].find(e=>[...e.options].some(o=>o.value==='ru'));s.value='${language}';s.dispatchEvent(new Event('change'));}void 0`);
    await ev('plugin.settingsSave'); await ev('app.setting.close();void 0'); await openRecall();
    for (const theme of ['light', 'dark']) for (const width of [320, 390, 768, 1280]) {
      await cdp('Emulation.setDeviceMetricsOverride', { width, height: 950, deviceScaleFactor: 1, mobile: false });
      await ev(`app.changeTheme('${theme === 'light' ? 'moonstone' : 'obsidian'}');void 0`); await pause(300);
      await pass(`${language}/${theme}/${width}: localized Recall without horizontal overflow`, `(()=>{const e=document.querySelector('.veynrel-recall');return e && !e.textContent.includes('@recall.') && e.scrollWidth<=e.clientWidth+1 && document.body.classList.contains('theme-${theme}')})()`);
      await shot(`recall-${language}-${theme}-${width}`);
    }
  }
  for(const name of ['main.js','manifest.json','styles.css']) assert.equal(createHash('sha256').update(fs.readFileSync(`${pluginDir}/${name}`)).digest('hex'),report.artifacts[name]);
  if(stableAssets) {
    await stop();
    const v4=fs.readFileSync(`${pluginDir}/recall/cards.json`,'utf8');
    for(const name of ['main.js','manifest.json','styles.css']) fs.copyFileSync(`${stableAssets}/${name}`,`${pluginDir}/${name}`);
    child=start(); await connect(); await ev('recall.initialize()');
    await pass('Old stable runtime refuses the newer Recall schema without overwriting it', "recall.getSnapshot().loadState==='unsupported'");
    assert.equal(fs.readFileSync(`${pluginDir}/recall/cards.json`,'utf8'),v4);
    await stop();
    fs.renameSync(vault,`${root}/post-upgrade-vault`);
    fs.cpSync(`${root}/pre-upgrade-vault`,vault,{recursive:true});
    child=start();await connect();await ev('recall.initialize()');
    assert.equal(fs.readFileSync(`${pluginDir}/recall/cards.json`,'utf8'),fs.readFileSync(`${root}/pre-upgrade-vault/.obsidian/plugins/ai-knowledge-hub/recall/cards.json`,'utf8'));
    assert.deepEqual(Object.fromEntries((await ev('recall.service.listCards()')).map(c=>[c.id,c])),JSON.parse(fs.readFileSync(`${pluginDir}/recall/cards.json`,'utf8')).cards);
    assert.equal(fs.readFileSync(`${pluginDir}/data.json`,'utf8'),fs.readFileSync(`${root}/pre-upgrade-vault/.obsidian/plugins/ai-knowledge-hub/data.json`,'utf8'));
    report.upgrade.retained.rollback = retainedBytes();
    assert.deepEqual(report.upgrade.retained.rollback, report.upgrade.retained.stable);
    await pass('Restoring the complete stable snapshot recovers reviewed and retired histories', "plugin.manifest.version==='2.3.1' && recall.getSnapshot().loadState==='ready' && recall.service.listCards().length===2 && recall.service.listCards().some(c=>c.schedule.reviewCount===1)");
  }
  }
  report.providerRequests = requests.length; report.passed = true;
} catch (error) { try { await shot("failure"); report.failureState = await ev('({layout:[...document.querySelectorAll(".veynrel-recall,.veynrel-recall *")].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>({tag:e.tagName,cls:e.className,w:e.clientWidth,scroll:e.scrollWidth})),snapshot:recall.getSnapshot(),author:author.getSnapshot(),editor:window.editor?.getValue(),before:window.before,generated:window.generated})'); } catch {} report.passed = false; report.error = String(error); console.error(error); process.exitCode = 1; }
finally {
  fs.writeFileSync(`${root}/report.json`, JSON.stringify(report, null, 2));
  await stop();
  server.close();
  if (recorder) {
    recorder.stdin.end('q');
    assert.equal(await recording,0);
  }
}
