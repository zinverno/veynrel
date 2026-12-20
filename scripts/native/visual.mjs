import { runSemanticFloating } from './semantic-floating-journey.mjs';
const semanticFloating = process.argv[5] === 'semantic-floating';
import { runVisualUX } from './visual-journey.mjs';
import { runFollowupUX } from './followup-journey.mjs';
const followup = process.argv[5] === 'followup';
// Real Obsidian/Electron smoke with synthetic loopback embeddings; no personal vault.
import fs from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {build as bundle} from 'esbuild';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertNativeRoot, launchObsidian, nativeEndpoint } from './session.mjs';

const inbox=process.argv[5]==="inbox";
const classify=inbox || process.argv[5]==="classify";
const organizationRules = process.argv[5] === 'organization-rules';
const resumeBatch=process.argv[5]==='resume-batch';
const instructions=process.argv[5]==='instructions';
const portrait = process.argv[5] === 'portrait';
const noteCount = (instructions || resumeBatch || organizationRules || classify) && ["1000","5000","10000"].includes(process.argv[3]) ? Number(process.argv[3]) : semanticFloating && process.argv[3] === "cap" ? 502 : 154;
assert([154,502,1000,5000,10000].includes(noteCount));
const root = process.argv[2], phase = process.argv[3] ?? 'baseline', build = process.argv[4] ?? fileURLToPath(new URL('../../', import.meta.url));
assertNativeRoot(root); assert(!fs.existsSync(root));
const vault = `${root}/vault`, pluginDir = `${vault}/.obsidian/plugins/ai-knowledge-hub`;
fs.mkdirSync(pluginDir, { recursive: true }); fs.mkdirSync(`${root}/profile`); fs.mkdirSync(`${root}/frames`);
let originals = { 'Source.md': '# Synthetic source\n\nTwo facts stay unchanged. Два факта сохранены.\n\n## Flashcards\n\nWhat links notes?::Ideas and references\n', 'Other.md': '# Synthetic second note\n\n[[Source]]\n' };
for(let i=2;i<noteCount;i++) originals[`Note-${i}.md`]=`# Synthetic material ${i}\n\nDistinct explanation ${i} about ${['containers','databases','architecture','learning'][i%4]}.\n\n[[${i%7===0?'Missing-'+i:'Source'}]]\n`;
if (semanticFloating && phase === "recall-pair") {
  originals["Source.md"] = "# SOURCE_PRIVATE\n\n## Flashcards\nTimeout for Atlas?::1 minute\nWhat is the timeout for Atlas?::60 seconds\nAtlas timeout?::90 seconds\nTimeout for Atlas v2?::4 seconds\n";
}
if (semanticFloating && phase === "recall-safety") {
  originals["Other.md"] += "\n## Flashcards\n\nWhat links notes?::Ideas and references\n";
  originals["Note-2.md"] += "\n## Flashcards\n\nWhat links notes?::A footnote\n";
}
if(resumeBatch && !["1000","5000","10000"].includes(phase)) originals['AI Batch Report 2026-01-03.md']='# Historical report\n\nSynthetic completed count 17.\n';
if(followup) originals['Long source — '+ 'material and references '.repeat(6) + '.md'] = '# Long synthetic source\n\n[[Missing target with a deliberately long explanation about relationships and organisation across many different notes]]\n';
if (portrait && phase !== "families") originals = (await import('./portrait-fixture.mjs')).portraitNotes(phase);
if(inbox && noteCount!==154){
  for(const key of Object.keys(originals))if(key.startsWith('Note-')){const i=Number(key.slice(5,-3));if(i<noteCount-12) originals['00_Входящие/Nested/'+key]=originals[key];if(i%50===0) originals['00_Входящие2/'+key]=originals[key];delete originals[key];}
}
for (const [name, text] of Object.entries(originals)) {
  fs.mkdirSync(`${vault}/${name.substring(0,name.lastIndexOf('/')+1)}`, {recursive:true});
  fs.writeFileSync(`${vault}/${name}`, text);
}
if(organizationRules && !["1000","5000","10000","empty"].includes(phase)) {
  const fixtures=new URL('./fixtures/organization/',import.meta.url);
  fs.cpSync(fileURLToPath(new URL('vault/',fixtures)),vault,{recursive:true});
  for(const name of ["organization-v2","organization-conflict","organization-duplicate-keys","organization-unsupported"])
    fs.copyFileSync(new URL("expected/"+name+".md",fixtures),vault+"/Служебное/"+name+".md");
  fs.writeFileSync(vault+"/.obsidian/templates.json",JSON.stringify({folder:"Шаблоны"}));
  for(const name of fs.readdirSync(vault,{recursive:true}).map(String).filter(name=>name.endsWith('.md') && !name.startsWith('.obsidian/'))) originals[name]=fs.readFileSync(vault+'/'+name,'utf8');
}
const classFixtures=new URL(inbox?'./fixtures/inbox/':'./fixtures/classification/',import.meta.url);
if(classify){
  if(!inbox && ["1000","5000","10000"].includes(phase)){
    const fixtureCount=fs.readdirSync(new URL('vault/',classFixtures),{recursive:true}).filter(n=>String(n).endsWith('.md')).length+1;
    for(let i=noteCount-fixtureCount;i<noteCount;i++){const name='Note-'+i+'.md';delete originals[name];fs.unlinkSync(vault+'/'+name);}
  }
  fs.cpSync(fileURLToPath(new URL('vault/',classFixtures)),vault,{recursive:true});
  const ruleText=fs.readFileSync(vault+'/Служебное/Правила.md','utf8');
  const definitions=JSON.parse(ruleText.split('```veynrel-organization')[1].split('```')[0]);
  if(phase.startsWith("apply-in-place")){
    const rule=definitions.routing.rules.find(r=>r.match.typeId==="idea"&&r.match.projectId==="Atlas");
    rule.destination.folder='00_Входящие/Telegram';
    if(phase==='apply-in-place-template')rule.destination.templatePath='Шаблоны/Понятие.md';
    fs.writeFileSync(vault+'/Служебное/Правила.md',ruleText.replace(/(\x60{3}veynrel-organization\n)[\s\S]*?(\n\x60{3})/u,(_m,a,b)=>a+JSON.stringify(definitions,null,2)+b));
  }
  for(const {destination} of definitions.routing.rules)fs.mkdirSync(vault+'/'+destination.folder,{recursive:true});
  fs.copyFileSync(new URL('organization-conflict.md',classFixtures),vault+'/Служебное/Conflict.md');
  fs.writeFileSync(vault+'/.obsidian/templates.json',JSON.stringify({folder:'Шаблоны'}));
  for(const name of fs.readdirSync(vault,{recursive:true}).map(String).filter(n=>n.endsWith('.md') && !n.startsWith('.obsidian/')))originals[name]=fs.readFileSync(vault+'/'+name,'utf8');
}
if(organizationRules && phase==="empty"){for(const name of Object.keys(originals))fs.unlinkSync(vault+"/"+name); originals={};}
if (portrait && phase==='edges') fs.writeFileSync(vault+'/.obsidian/templates.json',JSON.stringify({folder:'Custom Templates'}));
fs.writeFileSync(`${vault}/.obsidian/community-plugins.json`, '["ai-knowledge-hub"]');
fs.writeFileSync(`${vault}/.obsidian/app.json`, '{"checkForUpdates":false}');
fs.writeFileSync(`${root}/profile/obsidian.json`, JSON.stringify({ updateDisabled: true, vaults: { smoke: { path: vault, open: true, ts: Date.now() } } }));
if (!((portrait || instructions) && phase === 'fresh')) fs.writeFileSync(`${pluginDir}/data.json`, JSON.stringify({ language: 'en', apiKey: '', provider: 'ollama', baseUrl: 'http://127.0.0.1:1/v1', model: 'unused', semanticAutoSyncSuspended: true, semantic: { enabled: false }, decisions: { enabled: false }, companion: { enabled: false }, health: { onboardingCompleted: false, profileChosen: false } }));
const sha = value => createHash('sha256').update(value).digest('hex');
const source = { commit: spawnSync('git',['rev-parse','HEAD'],{cwd:build,encoding:'utf8'}).stdout.trim(), diffSha256: sha(spawnSync('git',['diff','HEAD','--','*.ts','*.mjs','*.py','styles.css'],{cwd:build,encoding:'utf8'}).stdout) };
const baselineReceipt=fs.existsSync(`${build}/source-receipt.json`)?JSON.parse(fs.readFileSync(`${build}/source-receipt.json`,'utf8')):undefined;
const report = { source: baselineReceipt ? {...baselineReceipt.source, provenance:'pinned baseline assets', originalReceipt:baselineReceipt.nativeBaseline+'/report.json'} : source, scenario: (inbox?"inbox-":classify?"classify-":organizationRules?"organization-rules-":resumeBatch?'resume-batch-':instructions?'instructions-':portrait?'portrait-':semanticFloating?'semantic-floating-':followup?'followup-':'visual-')+phase, checks: [], exceptions: [], actions: [], screenshots: [], assets: {}, externalRequests: [], recording: null };
report.harnessHashes = Object.fromEntries(['visual.mjs',...(phase==='recall-pair'?['recall-pair-journey.mjs']:[]),...(phase==='recall-safety'?['recall-safety-journey.mjs']:[]),'visual-journey.mjs','followup.mjs','followup-journey.mjs','overview-fixture.ts','session.mjs','run.py',...(phase.startsWith('apply-')?['organization-apply-journey.mjs']:[]),...(inbox?['inbox.mjs','inbox-journey.mjs','inbox-probes.mjs']:[]),...(classify?['classify.mjs','classify-journey.mjs','classify-sources.mjs']:[]),...(organizationRules?['organization-rules.mjs','organization-rules-journey.mjs']:[]),...(resumeBatch?['resume-batch.mjs','resume-batch-journey.mjs','resume-batch-probes.mjs']:[]),...(instructions?['instructions.mjs','instructions-journey.mjs','instructions-probes.mjs']:[]),...(portrait?['portrait.mjs','portrait-journey.mjs','portrait-fixture.mjs']:[]),...(semanticFloating?['semantic-floating.mjs','semantic-floating-journey.mjs','floating-actions-journey.mjs','semantic-limits-journey.mjs','semantic-state-journey.mjs','floating-source-journey.mjs']:[])].map(name=>[name,sha(fs.readFileSync(new URL(name,import.meta.url)))]));
for (const name of ['main.js', 'styles.css', 'manifest.json']) { const bytes = fs.readFileSync(`${build}/${name}`); fs.writeFileSync(`${pluginDir}/${name}`, bytes); report.assets[name] = sha(bytes); if(baselineReceipt)assert.equal(report.assets[name],baselineReceipt.assets[name]); }
if ((portrait || instructions || resumeBatch || organizationRules || classify) && phase === 'upgrade' || organizationRules && phase==='upgrade-main' || classify && (['upgrade-r091','upgrade-r092','upgrade-r093'].includes(phase)) || instructions && phase==='upgrade-r07' || resumeBatch && phase==='upgrade-r08') {
  const expected = phase==='upgrade-r093'?{'main.js':'e04f5c366f0ee70dbff2d6f3b6a4eadde29edd42e1712aac6bddf61591da9443','manifest.json':'9f9cb4e095ecc9f0cb67bf62ebf0539cfe57795744b846a3dfe90a12fc713bc3','styles.css':'b2f084a3b67a54020befb75b56f77258c140933f186fc2029b0f6d2a8d648939'}:inbox && phase==='upgrade-r092'?{'main.js':'649370a9a95013c8d9d2cb9db72096255b57ec59b89eddde4fb4d3bbd23da4ca','styles.css':'d256dfb95f1c247fbca61fa1d92c8f8a863821dd6351d7df0cd91f8310c98c2c','manifest.json':'9f9cb4e095ecc9f0cb67bf62ebf0539cfe57795744b846a3dfe90a12fc713bc3'}:phase==='upgrade-r091' ? {'main.js':'158a1ddb98baa6720ba2a94123d18aca4a3bba44dd5ef0b05cae3a3bad7df592','styles.css':'0f24ba1d7e03761bdd8a7d8fd640a00facc4fbe937bcc1eb916bf0e08bb26ff2','manifest.json':'9f9cb4e095ecc9f0cb67bf62ebf0539cfe57795744b846a3dfe90a12fc713bc3'} : phase==='upgrade-main' ? {'main.js':'c9aca6c69a4a37c069721214f4117c040ef36bd8961d24911a1e57a67ae9077f','styles.css':'de8d9c6fa889c66056192a0415adc238b961a2a64e78fbce649a84981a101a49','manifest.json':'9f9cb4e095ecc9f0cb67bf62ebf0539cfe57795744b846a3dfe90a12fc713bc3'} : phase==='upgrade-r08' ? {'main.js':'f11d3a3e52c8d8e269beb60d1df993d637f61c973924f30c020646030ed9afdc','styles.css':'c212111d655c99f2889275519ce89e573fab061598d0c8ff8fec78d0c25f40e1','manifest.json':'9f9cb4e095ecc9f0cb67bf62ebf0539cfe57795744b846a3dfe90a12fc713bc3'} : phase==='upgrade-r07' ? {'main.js':'6cbbcbfcb9ec0e70bceac1655b18066dccec02bb7fc9212e090bc2a5538a2240','styles.css':'006cd2fa3a56e2d3d532bfdb890a0c2df26d19b1bbb87ba3e1920cb75b910bc5','manifest.json':'9f9cb4e095ecc9f0cb67bf62ebf0539cfe57795744b846a3dfe90a12fc713bc3'} : {'main.js':'71315bb01e5c0b004656b3a81ee622150f5bd656f63618ff7b5b153d1d05652d','styles.css':'8a3830bc7fd836989e233055c8d30351ee6ea393f9612795115884c11d37b945','manifest.json':'9f9cb4e095ecc9f0cb67bf62ebf0539cfe57795744b846a3dfe90a12fc713bc3'};
  for(const [name,hash] of Object.entries(expected)) {
    const asset=fs.readFileSync(process.env.UX_PUBLISHED_ASSETS+'/'+name);assert.equal(sha(asset),hash);fs.writeFileSync(pluginDir+'/'+name,asset);
  }
  if(instructions || resumeBatch || organizationRules || classify){
    const fixture=JSON.parse(fs.readFileSync(new URL('../../studio/community/fixtures/recipe.json',import.meta.url),'utf8'));
    const id='00000000-0000-4000-8000-000000000008', journal=pluginDir+'/studio/runs/'+id;
    fs.mkdirSync(journal,{recursive:true});
    fs.writeFileSync(pluginDir+'/studio/recipes.json',JSON.stringify({schemaVersion:1,recipes:[fixture]}));
    fs.writeFileSync(journal+'/start.json',JSON.stringify({schemaVersion:1,id,recipeId:fixture.id,provider:'ollama',model:'synthetic',paths:['Source.md'],createdAt:1700000000000}));
  }
  if(resumeBatch){fs.mkdirSync(vault+'/.ai-backup-historical',{recursive:true});fs.writeFileSync(vault+'/.ai-backup-historical/Source.md','Historical backup, retained exactly.');}
  report.upgrade={published:phase==='upgrade-r093'?'main after #167':phase==='upgrade-r092'?'main after #166':phase==='upgrade-r091'?'main after #165':phase==='upgrade-main'?'main after #164':phase==='upgrade-r08'?'main after #163':phase==='upgrade-r07'?'main after #162':'2.4.0',assets:expected};
}
if(process.env.UX_THEME_DIR){
  const theme=JSON.parse(fs.readFileSync(`${process.env.UX_THEME_DIR}/manifest.json`,'utf8'));assert.equal(theme.name,'Minimal');
  const dir=`${vault}/.obsidian/themes/Minimal`;fs.mkdirSync(dir,{recursive:true});
  for(const name of ['manifest.json','theme.css'])fs.copyFileSync(`${process.env.UX_THEME_DIR}/${name}`,`${dir}/${name}`);
  fs.writeFileSync(`${vault}/.obsidian/appearance.json`,JSON.stringify({cssTheme:'Minimal'}));
  report.communityTheme={name:'Minimal',cssSha256:sha(fs.readFileSync(`${dir}/theme.css`)),source:JSON.parse(fs.readFileSync(`${process.env.UX_THEME_DIR}/source.json`,'utf8'))};
}
const requests = []; report.providerRequests = requests;
let releasePending;
async function pendingReply() {
  for (let i = 0; i < 200 && !releasePending; i++) await pause(50);
  assert(releasePending, 'The delayed loopback request reached the server');
  const release = releasePending;
  releasePending = undefined;
  return release;
}
const server = createServer(async (req,res) => {
  if(instructions){res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}}
  let body='';for await(const part of req)body+=part;
  const data=JSON.parse(body||'{}');requests.push({path:req.url, model:data.model,...(instructions ? {roles:data.messages?.map(m=>m.role),legacyRecall:data.messages?.[0]?.content.includes('R08_LEGACY_RECALL'),linkedMarker:data.messages?.some(m=>m.content.includes("R08_STYLE_VALID_17")),controlInUser:data.messages?.at(-1)?.content.includes("R08_SCOPE_CONTROL_EXCLUDE"),workflowMarkers:(data.messages??[]).flatMap(m=>m.content.match(/R08_PROBE_[A-Za-z0-9_-]+/g)??[]),digest:sha(JSON.stringify(data.messages??[]))}: {})});
  if(semanticFloating && phase==="recall-pair" && req.url==="/v1/chat/completions"){
    requests.at(-1).digest=sha(data.messages.map(m=>m.content).join("\n"));
    res.setHeader("content-type","application/json");
    res.end(JSON.stringify({choices:[{message:{content:"R"},finish_reason:"stop"}]}));
    return;
  }
  if(classify)requests.at(-1).payload=data;
  if(classify && req.url==='/v1/chat/completions'){
    const {material}=JSON.parse(data.messages[1].content), cases=JSON.parse(fs.readFileSync(new URL('classification-cases.json',classFixtures)));
    const sample=inbox?cases.find(v=>v.source_sha256===sha(material)):cases.find(v=>v.input===material);requests.at(-1).payload=data;
    if(material==="HTTP"){res.writeHead(503);res.end();return;}
    if(material==="TIMEOUT")await new Promise(resolve=>res.once('close',resolve));
    if((inbox && phase==="full" && requests.length===1) || material==="HOLD")await new Promise(resolve=>{releasePending=async()=>resolve();});
    res.setHeader("content-type","application/json");res.end(JSON.stringify({choices:[{finish_reason:material==="PARTIAL"?"length":"stop",message:{content:JSON.stringify(inbox && material==="ABSTAIN"?{version:1,status:"unclassified",primary:null,alternatives:[],limitations:["Insufficient information"]}:sample?.response??sample?.mockResponse??{})}}]}));return;
  }
  if(resumeBatch && req.url==='/v1/chat/completions') {
    const user=data.messages[1].content;
    if (requests.length===1 && phase==='full' || ['edges','guards'].includes(phase) && user.includes('RB_HOLD')) await new Promise(resolve=>{releasePending=async()=>{resolve();};});
    if(user.includes("RB_HTTP_FAULT")){res.writeHead(503);res.end("fixture");return;}
    if(user.includes("RB_NETWORK_FAULT")){req.socket.destroy();return;}
    const finish=user.includes("RB_INCOMPLETE_FAULT")?"length":user.includes("RB_MISSING_FINISH")?undefined:"stop";
    const answer=user.includes("RB_INVALID_CARDS")?"unstructured answer":user.includes("RB_Q_CONFLICT")?"What is retained?::Changed answer.":user.includes('Existing cards.') ? 'What retains work?::A journal.\nWhich effect is local?::Import.' :
      data.model==='batch-recall' ? 'What retains work?::A journal.' : 'Verified replacement.';
    res.setHeader('content-type','application/json'); res.end(JSON.stringify({choices:[{message:{content:answer},finish_reason:finish}]}));return;
  }
  if((instructions || semanticFloating) && req.url==='/v1/chat/completions') {
    if(instructions && !data.stream && data.model==='fixture-deep'){
      const id=data.messages[0].content.match(/R08_PROBE_(deep-[a-z]+)/)?.[1];
      const paths=[...data.messages[1].content.matchAll(/^PATH: (.+)$/gm)].map(m=>m[1]);
      const clusters=Array.from({length:3},(_,i)=>({name:"Synthetic cluster "+i,description:"",filePaths:["Source.md","Other.md"],fileCount:2,suggestedMOC:"Control"}));
      const answer=id==="deep-map"?JSON.stringify(paths.map(path=>({path,topics:["example"],keyIdeas:"Synthetic evidence. ".repeat(20),entities:[],quality:"draft",suggestedTags:[],suggestedLinks:[]}))):id==="deep-final"?"## 🔍 Insights\nExamples.\n## 🎯 Action plan\nReview.":id==="deep-single"?JSON.stringify({mainIdea:"Synthetic idea",keyPoints:["test"],entities:[],quality:"draft",suggestedTags:[],suggestedLinks:[]}):JSON.stringify({clusters});
      res.setHeader("content-type","application/json");res.end(JSON.stringify({choices:[{message:{content:answer},finish_reason:"stop"}]}));return;
    }
    if(instructions && data.stream && data.model==='fixture-sse-hold'){
      const chunk=content=>'data: '+JSON.stringify({choices:[{delta:{content}}]})+'\n\n';
      res.setHeader('content-type','text/event-stream');res.write(chunk('FIRST_R08'));
      await new Promise(resolve=>{releasePending=()=>{resolve();return Promise.resolve()};});
      res.end(chunk('LATE_R08')+'data: [DONE]\n\n');return;
    }
    if(instructions && data.stream){res.setHeader("content-type","text/event-stream");res.end('data: '+JSON.stringify({choices:[{delta:{content:"Synthetic streamed answer [S1]."}}]})+'\n\ndata: [DONE]\n\n');return;}
    const user=data.messages?.at(-1)?.content??'';
    requests.at(-1).inputSha256=sha(user); requests.at(-1).inputLength=user.length;
    if(data.model==='fixture-error'){res.writeHead(503);res.end('synthetic failure');return;}
    if (data.model==='fixture-delay' || data.model==='fixture-recall-delay') {
      await new Promise(resolve => {
        releasePending = () => {
          const sent = new Promise(done => { res.once('finish', done); res.once('close', done); if (res.destroyed) done(); });
          resolve();
          return sent;
        };
      });
    }
    if(data.model==='fixture-timeout')await new Promise(r=>setTimeout(r,35000));
    const content=data.model==='fixture-probe'?'Synthetic transformed sentence.':data.model?.startsWith('fixture-recall')?'What connects notes?::Shared ideas\nWhat protects edits?::Explicit review\nWhat restores text?::Editor undo':user.split('\n\n').slice(1).join('\n\n').replace('Two facts stay unchanged.','Two facts remain unchanged.');
    res.setHeader('content-type','application/json');res.end(JSON.stringify({choices:[{message:{content},finish_reason:'stop'}]}));return;
  }
  if(!['/api/embed','/api/embeddings'].includes(req.url)){res.writeHead(404);res.end();return;}
  const vector=Array.from({length:32},(_,i)=>i===0?1:0);
  const inputs=Array.isArray(data.input)?data.input:[data.input??data.prompt];
  res.setHeader('content-type','application/json');res.end(JSON.stringify({embeddings:inputs.map(()=>vector),embedding:vector}));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const providerUrl=`http://127.0.0.1:${server.address().port}`;
if(semanticFloating && phase==="recall-pair"){
  const cfg=JSON.parse(fs.readFileSync(pluginDir+'/data.json'));
  Object.assign(cfg,{baseUrl:providerUrl+'/v1',model:'fixture-pair'});
  fs.writeFileSync(pluginDir+'/data.json',JSON.stringify(cfg));
}
if ((!portrait && !instructions && !resumeBatch) || phase === 'families' || resumeBatch && phase.startsWith('upgrade')) {
if(classify){
  const cfg=JSON.parse(fs.readFileSync(pluginDir+'/data.json'));
  Object.assign(cfg,{language:phase==='ru' || phase==='apply-single' || inbox && phase==='full'?'ru':'en',provider:'ollama',baseUrl:providerUrl+'/v1',model:'fixture-classify',
    organizationAudit:{version:2,registryPath:phase==='guards'?null:'Служебное/Правила.md',decisions:[],dismissed:[]},
    workflowInstructions:{folders:['Veynrel Instructions'],bindings:{'material-classify':{kind:'file',folder:'Veynrel Instructions',path:'Veynrel Instructions/material-classify.md'}}}});
  fs.writeFileSync(pluginDir+'/data.json',JSON.stringify(cfg));
}
await bundle({entryPoints:[fileURLToPath(new URL('./overview-fixture.ts',import.meta.url))],bundle:true,platform:'node',format:'cjs',outfile:`${root}/fixture.cjs`,plugins:[{name:"fixture-host",setup(b){b.onResolve({filter:/^obsidian$/},()=>({path:"obsidian",namespace:"fixture"}));b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:'export const getLanguage=()=>"en";'}));}}]});
const index=await createRequire(import.meta.url)(`${root}/fixture.cjs`).overviewIndex(originals,providerUrl,semanticFloating || portrait,classify && ["semantic","1000","5000","10000"].includes(phase));
fs.mkdirSync(`${pluginDir}/semantic-index`);
for(const [name,value]of index)fs.writeFileSync(`${pluginDir}/semantic-index/${name.split('/').pop()}`,typeof value==='string'?value:Buffer.from(value));
}
const pause = ms => new Promise(r => setTimeout(r, ms));
// Private display capture continues through intervals where neither Electron renderer exists.
const desktopRecorder=(resumeBatch || organizationRules || classify) && (phase==='full' || phase.startsWith('apply-')) ? spawn('ffmpeg',['-hide_banner','-loglevel','error','-f','x11grab','-draw_mouse','0','-framerate','12','-video_size','1600x1000','-i',process.env.DISPLAY+'+0,0','-c:v','libx264','-preset','veryfast','-threads','2','-pix_fmt','yuv420p','-movflags','+faststart',root+'/restart-journey.mp4'],{stdio:['pipe','ignore','inherit']}) : undefined;
const recordedDesktop=desktopRecorder && new Promise(resolve=>desktopRecorder.once('exit',resolve));
let child = launchObsidian(root);
const connections = [], frames = [];
let main, endpoint, recording = false;
async function connection(target) {
  const socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r,j) => { socket.onopen = r; socket.onerror = j; });
  let next = 0; const pending = new Map();
  const send = (method, params = {}) => new Promise((resolve,reject) => {
    const id = ++next, timer = setTimeout(() => { pending.delete(id); reject(Error(`CDP timeout: ${method}`)); }, resumeBatch || instructions && phase==="analysis" ? 90000 : 15000);
    pending.set(id, { resolve: r => { clearTimeout(timer); resolve(r); }, reject: e => { clearTimeout(timer); reject(Error(JSON.stringify(e))); } }); socket.send(JSON.stringify({ id, method, params }));
  });
  socket.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); if (p) m.error ? p.reject(m.error) : p.resolve(m.result); }
    if(m.method==='Fetch.requestPaused'){const {requestId,request}=m.params;const local=request.url===providerUrl+'/v1/chat/completions';void send(local?'Fetch.continueRequest':'Fetch.failRequest',local?{requestId}:{requestId,errorReason:'BlockedByClient'});}
    if (m.method === 'Runtime.exceptionThrown') report.exceptions.push({ target: target.id, ...m.params });
    if (m.method === 'Network.requestWillBeSent' && /^https?:/.test(m.params.request.url)) report.externalRequests.push(m.params.request.url);
    if (m.method === 'Page.screencastFrame') {
      const file = `frame-${String(frames.length).padStart(5,'0')}.jpg`; fs.writeFileSync(`${root}/frames/${file}`, Buffer.from(m.params.data,'base64'));
      frames.push({ file, time: m.params.metadata.timestamp }); void send('Page.screencastFrameAck', { sessionId: m.params.sessionId }).catch(() => {});
    }
  };
  const c = { socket, send, id: target.id, ev: async expression => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    assert(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result.value;
  } }; connections.push(c);
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  if(instructions && ['probes','analysis','held'].includes(phase))await send('Fetch.enable',{patterns:[{urlPattern:'http://*'},{urlPattern:'https://*'}]});
  else await send('Network.setBlockedURLs', { urls: ['https://*', 'http://*'] }); return c;
}
async function wait(expression, c = main) { for (let i = 0; i < 200; i++) { if (await c.ev(expression)) return; await pause(50); } throw Error(`Readiness: ${expression}`); }
async function pass(name, expression, c = main) { assert(await c.ev(expression), name); report.checks.push(name); }
async function shot(name, c = main, fullWindow = false) {
  await c.ev("Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})))");
  const rect=await c.ev(fullWindow ? "({x:0,y:0,width:innerWidth,height:innerHeight,scale:1})" : "(()=>{const r=document.querySelector('.veynrel-health-view').getBoundingClientRect();return{x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height),scale:1}})()");
  const png=Buffer.from((await c.send('Page.captureScreenshot',{format:'png',clip:rect,captureBeyondViewport:true})).data,'base64');
  assert.equal(png.readUInt32BE(16),rect.width);assert.equal(png.readUInt32BE(20),rect.height);
  fs.writeFileSync(`${root}/${name}.png`,png);
  report.screenshots.push(name+'.png'); (report.screenshotGeometry??=[]).push({name,rect,fullWindow,...(semanticFloating && recording && frames.length ? {videoSeconds:frames.at(-1).time-frames[0].time}: {})});
}

async function focus(c = main) { await c.send('Page.bringToFront'); await c.ev('window.electronWindow.focus();void 0'); await wait('document.hasFocus() && window.electronWindow.isFocused()', c); }
async function key(key, code, number, text, modifiers = 0) {
  for (const type of ['keyDown','keyUp']) await main.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode:number, modifiers, ...(type==='keyDown' && text ? {text,unmodifiedText:text}: {}) });
}
async function stopVideo() {
  if (!recording) return; recording = false; await main.send('Page.stopScreencast'); assert(frames.length > 5, 'Native video contains frames');
  const list = frames.map((f,i) => `file '${f.file}'\nduration ${Math.max(.001,(frames[i+1]?.time ?? f.time+.2)-f.time)}`).join('\n') + `\nfile '${frames.at(-1).file}'\n`;
  fs.writeFileSync(`${root}/frames/frames.txt`, list);
  const result = spawnSync('ffmpeg', ['-hide_banner','-loglevel','error','-f','concat','-safe','0','-i',`${root}/frames/frames.txt`,'-vf','pad=1600:1000:0:0','-fps_mode','vfr','-c:v','libx264','-threads','2','-pix_fmt','yuv420p','-movflags','+faststart',`${root}/journey.mp4`], { encoding:'utf8' });
  assert.equal(result.status, 0, result.stderr); report.recording = { file:'journey.mp4', frames:frames.length, seconds:frames.at(-1).time-frames[0].time, source:'Native CDP frames and timestamps; main client area, no cuts' };
}
try {
  endpoint = await nativeEndpoint(root, child);
  let target; for (let i=0;i<200;i++) { target=(await(await fetch(`${endpoint}/json/list`)).json()).find(t=>t.url.startsWith('app://obsidian.md/')); if(target)break; await pause(50); }
  assert(target); main = await connection(target); await wait('!!window.app?.workspace?.layoutReady');
  assert.equal(await main.ev('app.vault.adapter.basePath'), vault);
  await wait("!!app.plugins.plugins['ai-knowledge-hub'] || !!document.querySelector('.mod-trust-folder')");
  if (await main.ev("!!document.querySelector('.mod-trust-folder')")) await main.ev("[...document.querySelectorAll('.mod-trust-folder button')].find(e=>/Trust author/.test(e.textContent)).click();void 0");
  await wait("!!app.commands.commands['ai-knowledge-hub:veynrel-open-health']");
  await main.ev("window.plugin=app.plugins.plugins['ai-knowledge-hub'];window.resizeTrace=[];window.addEventListener('resize',()=>resizeTrace.push({at:Date.now(),width:innerWidth,height:innerHeight}));void 0");
  report.versions = await main.ev('({obsidian:plugin.app.getVersion?.()??document.title.match(/Obsidian ([0-9.]+)/)?.[1],electron:process.versions.electron,chrome:process.versions.chrome,plugin:plugin.manifest.version})');
  if ((portrait || instructions || resumeBatch || organizationRules || classify) && phase === 'upgrade' || organizationRules && phase==='upgrade-main' || classify && (['upgrade-r091','upgrade-r092','upgrade-r093'].includes(phase)) || instructions && phase==='upgrade-r07' || resumeBatch && phase==='upgrade-r08') {
    await pass('Previous build loaded before upgrade',phase==='upgrade-r093'?"!!plugin.getInbox && !plugin.safeApply?.organization":inbox?"!app.commands.commands['ai-knowledge-hub:veynrel-open-inbox']":classify?"!app.commands.commands['ai-knowledge-hub:veynrel-classify-material']":organizationRules?"!app.commands.commands['ai-knowledge-hub:veynrel-open-vault-rules']":resumeBatch?"!plugin.batch":instructions?"!app.commands.commands['ai-knowledge-hub:veynrel-open-instructions']":"!app.commands.commands['ai-knowledge-hub:veynrel-open-portrait']");
    if(instructions || resumeBatch || organizationRules || classify){
      await main.ev("Object.assign(plugin.settings,{recallPrompt:'R08_LEGACY_RECALL',mocFolder:'Synthetic MOCs'});plugin.saveSettings()");
      await main.ev("app.commands.executeCommandById('ai-knowledge-hub:veynrel-open-health');void 0");
      await wait("!!app.workspace.getLeavesOfType('veynrel-health')[0]?.view.recall");
      await main.ev("(async()=>{const product=app.workspace.getLeavesOfType('veynrel-health')[0].view.recall;await product.initialize();await product.refreshCards();await product.startSession();product.revealAnswer();await product.rate('good');product.endSession();const index=await plugin.getIndex();index.setClusters([{name:'Synthetic cluster',description:'Original description',filePaths:['Source.md']}]);await index.save()})()");
    }
    if(classify){
      await main.ev("app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();app.workspace.getLeavesOfType('veynrel-health')[0].view.navigate({page:'tools'});void 0");
      await wait("!!document.querySelector('[data-health-action=tool-chooser]')");await shot('before-tools',main,true);
      if(['upgrade-r091','upgrade-r092','upgrade-r093'].includes(phase))await main.ev("(async()=>{const p=await plugin.batch.prepare([app.vault.getFileByPath('Other.md')],'Synthetic migration','batch-custom');await plugin.batch.ledger.create(p.manifest);})()");
    }
    if(phase==="upgrade-r093"){
      await main.ev("(async()=>{const iq=plugin.getInbox();await iq.refresh();const path='00_Входящие/Telegram/Идея для Atlas.md',s=iq.session();try{await iq.source(path,s);await iq.save(path,s,{typeId:'idea',projectId:'Atlas',title:'Upgrade fixture'})}finally{iq.release(s)}})()");
    }
    if(organizationRules && phase==="upgrade-main"){
      await main.ev("app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();app.changeTheme('obsidian');app.workspace.getLeavesOfType('veynrel-health')[0].view.navigate({page:'tools'});void 0");
      await wait("!!document.querySelector('[data-health-action=tool-chooser]')");await shot('before-tools',main,true);
      await focus();await main.ev("plugin.getToolsPort().openTagTaxonomy();void 0");await wait("!!document.querySelector('.ai-taxonomy')");await shot('before-taxonomy',main,true);await key('Escape','Escape',27);
    }
    await main.ev("app.plugins.disablePlugin('ai-knowledge-hub')");
    if(inbox && process.env.UX_PRIOR_R05)fs.cpSync(process.env.UX_PRIOR_R05,pluginDir+'/consolidation-operations',{recursive:true});
    const previous=fs.readFileSync(pluginDir+'/data.json');report.upgrade.previousDataSha256=sha(previous);
    const stored=()=>Object.fromEntries(fs.readdirSync(pluginDir,{recursive:true}).map(String).filter(n=>!['main.js','manifest.json','styles.css'].includes(n) && fs.statSync(pluginDir+'/'+n).isFile()).sort().map(n=>[n,sha(fs.readFileSync(pluginDir+'/'+n))]));
    const retained=instructions || resumeBatch || organizationRules || classify ? stored():{};
    for(const name of Object.keys(report.assets))fs.copyFileSync(build+'/'+name,pluginDir+'/'+name);
    await main.ev("app.plugins.enablePlugin('ai-knowledge-hub')");await wait(classify?"!!app.commands.commands['ai-knowledge-hub:veynrel-classify-material']":organizationRules?"!!app.commands.commands['ai-knowledge-hub:veynrel-open-vault-rules']":resumeBatch?"!!app.plugins.plugins['ai-knowledge-hub']?.batch":instructions?"!!app.commands.commands['ai-knowledge-hub:veynrel-open-instructions']":"!!app.commands.commands['ai-knowledge-hub:veynrel-open-portrait']");
    assert.deepEqual(fs.readFileSync(pluginDir+'/data.json'),previous);
    if(instructions || resumeBatch || organizationRules || classify){assert.deepEqual(stored(),retained);report.upgrade.retained=retained;}
    if(resumeBatch)assert.equal(fs.readFileSync(vault+'/.ai-backup-historical/Source.md','utf8'),'Historical backup, retained exactly.');
    report.checks.push('Loading the upgrade preserves published synthetic settings bytes');
    await main.ev("window.plugin=app.plugins.plugins['ai-knowledge-hub'];void 0");
  }
  if(report.communityTheme)await pass('Actual installed Minimal theme is active',"app.customCss.theme==='Minimal'");
  await pass('Native frame applies only to the disposable host', "window.titlebarStyle==='native' && !window.frameDom");
  if (!organizationRules || phase!=="empty") await main.ev("app.workspace.getLeaf(false).openFile(app.vault.getFileByPath('Source.md'),{state:{mode:'preview'}})");
  await focus(); await main.ev('window.electronWindow.setContentSize(1100,800);void 0'); await wait('innerWidth===1100&&innerHeight===800');
  await main.send('Page.startScreencast', { format:'jpeg',quality:70,maxWidth:1600,maxHeight:1000,everyNthFrame:1 }); recording=true;

  const trackVaultIO=()=>main.ev(`window.uxIO={read:0,write:0,process:0,pluginRead:0,pluginWrite:0};for(const k of ['read','cachedRead','modify','create','process']){const old=app.vault[k].bind(app.vault);app.vault[k]=(...a)=>{if(String(a[0]?.path??a[0]).endsWith('.md')){uxIO[k==='read'||k==='cachedRead'?'read':k==='process'?'process':'write']++;if(new Error().stack.includes('plugin:ai-knowledge-hub'))uxIO[k==='read'||k==='cachedRead'?'pluginRead':'pluginWrite']++;}return old(...a)}};void 0`);
  await trackVaultIO();
  if(semanticFloating || instructions || resumeBatch || organizationRules || classify)await main.ev(`window.stageIO={configWrite:0,semanticRead:0,semanticWrite:0,hostAdapterRead:0,hostAdapterWrite:0};for(const k of ['read','readBinary','write','writeBinary']){const old=app.vault.adapter[k].bind(app.vault.adapter);app.vault.adapter[k]=(...a)=>{const path=String(a[0]),read=k.startsWith('read');if(path.includes('/semantic-index/'))stageIO[read?'semanticRead':'semanticWrite']++;else if(path.endsWith('/ai-knowledge-hub/data.json')&&!read)stageIO.configWrite++;else stageIO[read?'hostAdapterRead':'hostAdapterWrite']++;return old(...a)}};void 0`);
  if(inbox){
    await main.ev("window.orEnum=0;window.originalList=app.vault.getMarkdownFiles.bind(app.vault);app.vault.getMarkdownFiles=(...a)=>{if(new Error().stack.includes('plugin:ai-knowledge-hub'))orEnum++;return originalList(...a)};window.ori={reads:uxIO.pluginRead,writes:uxIO.pluginWrite};app.commands.executeCommandById('ai-knowledge-hub:veynrel-open-health');void 0");
    await wait("!!document.querySelector('[data-health-action=overview-inbox]')");
    report.cold=await main.ev("({reads:uxIO.pluginRead-ori.reads,writes:uxIO.pluginWrite-ori.writes,enumerations:orEnum})");
    if(!phase.startsWith('upgrade'))assert.deepEqual(report.cold,{reads:0,writes:0,enumerations:0});
  }else if(organizationRules || classify){
    await main.ev(("window.orEnum=0;window.originalList=app.vault.getMarkdownFiles.bind(app.vault);app.vault.getMarkdownFiles=(...a)=>{if(new Error().stack.includes('plugin:ai-knowledge-hub'))orEnum++;return originalList(...a)};window.openStart=performance.now();window.orInitial={reads:uxIO.pluginRead,writes:uxIO.pluginWrite,settings:stageIO.configWrite};app.commands.executeCommandById('ai-knowledge-hub:veynrel-open-vault-rules');void 0").replace('veynrel-open-vault-rules',classify?'veynrel-classify-material':'veynrel-open-vault-rules'));
    await wait(classify?"!!document.querySelector('.veynrel-classify')":"!!document.querySelector('.veynrel-vault-rules .or-body')");
    report.cold=await main.ev("({ms:performance.now()-openStart,enumerations:orEnum,reads:uxIO.pluginRead-orInitial.reads,writes:uxIO.pluginWrite-orInitial.writes,settings:stageIO.configWrite-orInitial.settings})");
    assert.equal(report.cold.enumerations,0);assert.equal(report.cold.reads,0);assert.equal(report.cold.writes,0);assert.equal(report.cold.settings,0);
  }else if(instructions && (["1000","5000","10000","fresh"].includes(phase))){
    await main.ev("window.coldEnums=0;window.originalColdList=app.vault.getMarkdownFiles.bind(app.vault);app.vault.getMarkdownFiles=(...a)=>{if(new Error().stack.includes('plugin:ai-knowledge-hub'))coldEnums++;return originalColdList(...a)};window.coldStart=performance.now();app.commands.executeCommandById('ai-knowledge-hub:veynrel-open-instructions');void 0");
    await wait("!!document.querySelector('.vi-panel pre')");report.cold=await main.ev("({ms:performance.now()-coldStart,enumerations:coldEnums,reads:uxIO.pluginRead,writes:uxIO.pluginWrite,settings:stageIO.configWrite})");assert.equal(report.cold.enumerations,0);await main.ev("app.vault.getMarkdownFiles=originalColdList;void 0");
  } else await main.ev("app.commands.executeCommandById('ai-knowledge-hub:veynrel-open-health');void 0");
  await wait("!!app.workspace.getLeavesOfType('veynrel-health')[0]?.view.body");
  await main.ev("window.hv=app.workspace.getLeavesOfType('veynrel-health')[0].view;void 0");
  async function restartBatchHost() {
    if(inbox)(report.inboxWriteCounts??=[]).push(await main.ev('uxIO.pluginWrite'));
    await main.send('Page.stopScreencast');
    const ended=new Promise(resolve=>child.once('exit',resolve)); child.kill('SIGTERM'); await ended;
    child=launchObsidian(root);endpoint=await nativeEndpoint(root,child);
    let target;for(let i=0;i<200;i++){target=(await(await fetch(endpoint+'/json/list')).json()).find(t=>t.url.startsWith('app://obsidian.md/'));if(target)break;await pause(50);}
    assert(target);main=await connection(target);await wait("!!window.app?.plugins?.plugins['ai-knowledge-hub']?.batch");
    await wait('app.workspace.layoutReady');await main.ev("window.plugin=app.plugins.plugins['ai-knowledge-hub'];if(!app.workspace.getLeavesOfType('veynrel-health').length)app.commands.executeCommandById('ai-knowledge-hub:veynrel-open-health');void 0");
    await wait("!!app.workspace.getLeavesOfType('veynrel-health')[0]?.view.body");
    await main.ev("window.hv=app.workspace.getLeavesOfType('veynrel-health')[0].view;void 0");
    await main.send('Page.startScreencast',{format:'jpeg',quality:70,maxWidth:1600,maxHeight:1000,everyNthFrame:1});
    if(inbox)await trackVaultIO();report.restart={processRestart:true};return main;
  }
  await (inbox ? (await import('./inbox-journey.mjs')).runInbox : classify ? (await import('./classify-journey.mjs')).runClassify : organizationRules ? (await import('./organization-rules-journey.mjs')).runOrganization : resumeBatch ? (await import('./resume-batch-journey.mjs')).runBatchJourney : instructions ? (await import("./instructions-journey.mjs")).runInstructions : portrait ? (await import('./portrait-journey.mjs')).runPortrait : semanticFloating ? runSemanticFloating : followup ? runFollowupUX : runVisualUX)({main,wait,pass,shot,focus,key,report,phase,connection,endpoint,pause,providerUrl,stopVideo,pendingReply,restartBatchHost,vault,pluginDir,requests});
  if (portrait || organizationRules) {
    assert.deepEqual(requests, [], 'No provider request');
    assert.deepEqual(report.externalRequests, [], 'No HTTP(S) requests in the native renderer');
    report.checks.push('Zero provider requests and zero observed renderer HTTP(S) requests');
  }
  report.dom=await main.ev('({elements:document.querySelectorAll(".veynrel-health-view *").length,findings:hv.controller.listFindings().length})');
  await stopVideo();
  if(semanticFloating&&['panel','full'].includes(phase)) {
    await main.ev('plugin.settingsSave');
    const persisted=JSON.parse(fs.readFileSync(`${pluginDir}/data.json`,'utf8')).floatingActions;
    assert.deepEqual(Object.keys(persisted).sort(),['enabled','x','y']);
    const ended=new Promise(r=>child.once('exit',r));child.kill('SIGTERM');await ended;
    child=launchObsidian(root);endpoint=await nativeEndpoint(root,child);
    let restarted;for(let i=0;i<200;i++){restarted=(await(await fetch(`${endpoint}/json/list`)).json()).find(t=>t.url.startsWith('app://obsidian.md/'));if(restarted)break;await pause(50);}
    main=await connection(restarted);await wait("!!window.app?.plugins?.plugins['ai-knowledge-hub']&&document.querySelectorAll('.veynrel-floating').length===1");
    await main.ev("window.electronWindow.setContentSize(390,800);void 0");await wait('innerWidth===390');await pause(100);
    await pass('Actual process restart restores bounded position and one root',"(()=>{const r=document.querySelector('.veynrel-floating').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight})()");
    await shot('panel-after-process-restart',main,true);report.restart={persisted,processRestart:true};
  }
  report.markdown=Object.fromEntries(Object.entries(originals).map(([name,text])=>[name,{before:sha(text),after:sha(fs.readFileSync(`${vault}/${name}`))}]));
  if(report.performance) {
    const changed=Object.keys(report.markdown).filter(k=>report.markdown[k].before!==report.markdown[k].after);
    assert.deepEqual(changed,[report.performance.written]);assert.equal(fs.readFileSync(vault+'/'+changed[0],'utf8'),'Verified replacement.');
    report.checks.push('Exactly one confirmed selected file replaced; every other Markdown file byte-identical');
  } else {assert(Object.values(report.markdown).every(h=>h.before===h.after));report.checks.push('All Markdown byte-identical');}
  assert.equal(report.exceptions.length,0,'Unfiltered native exceptions');report.status='PASS';
} catch(error) { report.status='FAIL'; report.error=String(error.stack??error); process.exitCode=1; try { if(main) { if(inbox)report.inboxFailure=await main.ev("({inbox:document.querySelector('.veynrel-material-inbox')?.innerText?.slice(0,2000),modal:document.querySelector('.modal')?.innerText?.slice(0,700),owner:plugin.incoming?.state})");if(classify)report.failureState=await main.ev("({view:document.querySelector('.veynrel-classify')?.innerText,dialog:document.querySelector('.modal,.prompt')?.innerText,notice:document.querySelector('.notice-container')?.innerText,active:document.activeElement?.outerHTML?.slice(0,350)})"); if(organizationRules)report.failureState=await main.ev("({form:document.querySelector('.or-body')?.textContent?.slice(0,2000),modal:document.querySelector('.modal')?.textContent?.slice(0,500),width:document.querySelector('.or-body')?.clientWidth,scrollWidth:document.querySelector('.or-body')?.scrollWidth})"); if(resumeBatch)report.failureState=await main.ev("({errors:window.captureErrors,owner:window.plugin?.batch?.error,modal:document.querySelector('.modal')?.textContent?.slice(0,1800),notices:document.querySelector('.notice-container')?.textContent})"); if(semanticFloating)report.failureState=await main.ev('({recall:{state:plugin.recallAuthoring?.getSnapshot().state,result:plugin.recallAuthoring?.getSnapshot().result},style:document.querySelector("[data-style-state]")?.dataset.styleState})'); await shot('failure',main,semanticFloating); } await stopVideo(); } catch(e) {report.captureError=String(e);} }
finally {
  if(desktopRecorder){
    desktopRecorder.stdin.end('q\n');const exit=await recordedDesktop;
    const verified=spawnSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=codec_name,width,height,nb_frames,duration','-of','json',root+'/restart-journey.mp4'],{encoding:'utf8'});
    if(exit!==0 || verified.status!==0){report.status='FAIL';report.error='Continuous desktop capture failed';process.exitCode=1;}
    else report.desktopRecording={file:'restart-journey.mp4',...JSON.parse(verified.stdout).streams[0]};
  }
  report.providerRequests=requests;server.close();
  fs.writeFileSync(`${root}/report.json`, JSON.stringify(report,null,2)+'\n'); for(const c of connections)c.socket.close();
  if(child.exitCode===null&&child.signalCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill('SIGTERM');const timer=setTimeout(()=>child.kill('SIGKILL'),3000);await exited;clearTimeout(timer);}
  console.log(JSON.stringify({root,status:report.status,checks:report.checks.length,exceptions:report.exceptions.length,error:report.error}));
}
