import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const [tool,phase]=process.argv.slice(2);const vault='/tmp/vault',out='/out/';const write=(k,v)=>fs.writeFileSync(out+k,JSON.stringify(v,null,2));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,ms=20000){const t=Date.now(); let last;while(Date.now()-t<ms){try{const v=await fn();if(v)return v;}catch(e){last=e;}await delay(100);}throw Error(label+(last?' '+String(last).slice(0,200):''));}
fs.rmSync('/tmp/profile/DevToolsActivePort',{force:true});
const assetFlags=process.env.SMART_ASSETS?['--host-resolver-rules=MAP cdn.jsdelivr.net 127.0.0.1:18443, MAP huggingface.co 127.0.0.1:18443','--ignore-certificate-errors-spki-list='+fs.readFileSync('/assets/spki','utf8').trim()]:[];
const measuredStart=performance.now();
const electron=spawn('electron43',['/usr/lib/obsidian/app.asar',...assetFlags,'--user-data-dir=/tmp/profile','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--disable-gpu','--disable-dev-shm-usage','--no-sandbox','--ozone-platform=x11','--disable-background-networking','--password-store=basic'],{stdio:'ignore'});

let ws; const result={sha256:crypto.createHash("sha256").update(fs.readFileSync("/plugin/main.js")).digest("hex"),cold:{},warm:[],httpRequests:[]}; const save=()=>write("result.json",result);
try{
 const port=await until(()=>fs.readFileSync('/tmp/profile/DevToolsActivePort','utf8').split('\n')[0],'DevTools',45000);
 const target=await until(async()=>(await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page' && x.url.includes('obsidian')),'Obsidian target',30000);
 ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((ok,bad)=>{ws.onopen=ok;ws.onerror=bad;});
 let seq=0,pending=new Map();ws.onmessage=({data})=>{const x=JSON.parse(data);if(x.method==="Network.requestWillBeSent" && /^https?:/.test(x.params.request.url)){const u=new URL(x.params.request.url);result.httpRequests.push({host:u.hostname,port:u.port});}if(x.id&&pending.has(x.id)){pending.get(x.id)(x);pending.delete(x.id);}};
 const rpc=(method,params={})=>new Promise((ok,bad)=>{let n=++seq;const timer=setTimeout(()=>{pending.delete(n);bad(Error(method+' timeout'));},120000);pending.set(n,x=>{clearTimeout(timer);x.error?bad(Error(x.error.message)):ok(x.result);});ws.send(JSON.stringify({id:n,method,params}));});
 const ev=async expression=>{const r=await rpc('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error((r.exceptionDetails.exception?.description??r.exceptionDetails.text).split('\n')[0]);return r.result.value;};
 const shot=async n=>fs.writeFileSync(out+n+'.png',Buffer.from((await rpc('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await rpc('Network.enable');
 await until(()=>ev("!!app?.workspace?.layoutReady"),'layout ready',60000);
 result.cold.layoutMs=performance.now()-measuredStart;
 await until(()=>ev("!!app.plugins.plugins['ai-knowledge-hub']||!!document.querySelector('.mod-trust-folder')"),'trust',60000);
 result.trustPrompt=await ev("!!document.querySelector('.mod-trust-folder')");
 if(result.trustPrompt)await ev("[...document.querySelectorAll('.mod-trust-folder button')].find(x=>x.textContent.includes('Trust author')).click();void 0");
 await until(()=>ev("!!app.plugins.plugins['ai-knowledge-hub']?.batch"),'ready plugin',60000);
 result.cold.pluginReadyMs=performance.now()-measuredStart;
 await until(()=>ev("app.vault.getMarkdownFiles().length===93&&app.vault.getMarkdownFiles().every(f=>!!app.metadataCache.getFileCache(f))"),'metadata',60000);
 result.cold.metadataReadyMs=performance.now()-measuredStart;save();
 await ev(`window.prod=app.plugins.plugins['ai-knowledge-hub'];window.readCount=0;window.readPaths={};const oldRead=app.vault.cachedRead.bind(app.vault);app.vault.cachedRead=f=>{readCount++;readPaths[f.path]=(readPaths[f.path]??0)+1;return oldRead(f)};window.frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));window.waitFor=async(condition)=>{const end=performance.now()+40000;while(!condition()){if(performance.now()>end)throw new Error('render wait expired');await new Promise(r=>setTimeout(r,10))}};void 0`);
 result.environment=await ev("({obsidian:document.title,electron:process.versions.electron,platform:process.platform,navigatorCores:navigator.hardwareConcurrency,notes:app.vault.getMarkdownFiles().length})");
 for(let k=0;k<6;k++){
  const row=await ev(`(async()=>{const loop=${k},r={iteration:loop};for(const leaf of app.workspace.getLeavesOfType('veynrel-health'))await leaf.detach();await frame();readCount=0;readPaths={};let t=performance.now();if(!app.commands.executeCommandById('ai-knowledge-hub:veynrel-open-inbox'))throw Error('inbox command disabled');await waitFor(()=>app.workspace.getLeavesOfType('veynrel-health').some(l=>l.view.incoming)&&prod.getInbox().state==='ready'&&document.querySelectorAll('.inbox-row').length===32&&prod.getInbox().inventory.rows.size===64);await frame();r.inboxFirstPageMs=performance.now()-t;r.inboxReadCalls=readCount;r.inboxReadPaths=readPaths;r.visible=document.querySelectorAll('.inbox-row').length;r.inboxSize=prod.getInbox().inventory.rows.size;const v=app.workspace.getLeavesOfType('veynrel-health').find(l=>l.view.incoming).view;const controller=v.controller;t=performance.now();await controller.runLocalScan();r.healthScanMs=performance.now()-t;const hs=controller.getState();r.health={running:hs.snapshot.localScanRunning,last:hs.snapshot.lastLocalScan,reconciled:hs.snapshot.lastLocalScanReconciled,openFindings:hs.snapshot.openFindings};if(!r.health.last||r.health.running||!r.health.reconciled)throw Error('health scan did not complete '+JSON.stringify(r.health));await v.recall.initialize();t=performance.now();await v.recall.refreshCards();r.recallInventoryMs=performance.now()-t;const initial=v.recall.getSnapshot();if(initial.totalActive!==32 || initial.summary.due!==32-loop || !initial.inventoryResult?.complete)throw Error('unexpected recall inventory '+JSON.stringify(initial).slice(0,600));t=performance.now();await v.recall.startSession();await v.recall.revealAnswer();await v.recall.rate('good');await v.recall.endSession();r.recallReviewMs=performance.now()-t;const final=v.recall.getSnapshot();r.active=final.totalActive;r.dueBefore=initial.summary.due;r.dueAfter=final.summary.due;if(r.dueAfter!==r.dueBefore-1)throw Error('rating not committed');return r})()`);
  if(k===0)result.cold.firstOperations=row;else result.warm.push(row);save();
 }
 result.complete=true;save();
}catch(e){result.error=String(e);save();process.exitCode=1;}finally{ws?.close();electron.kill('SIGTERM');}
