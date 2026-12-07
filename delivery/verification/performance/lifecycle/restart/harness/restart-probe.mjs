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

let ws; const result={sha256:crypto.createHash("sha256").update(fs.readFileSync("/plugin/main.js")).digest("hex"),cold:{},warm:[],httpRequests:[]}; const save=()=>write("start-"+process.argv[2]+".json",result);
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

 result.complete=true;result.environment=await ev("({obsidian:document.title,electron:process.versions.electron})");save();
}catch(e){result.error=String(e);save();process.exitCode=1;}finally{ws?.close();electron.kill('SIGTERM');}
