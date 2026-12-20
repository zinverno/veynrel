// Diagnostic copy only. Do not mix with the timed, unmodified runs.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Script} from 'node:vm';
const sha=b=>createHash("sha256").update(b).digest("hex");
const source=fs.readFileSync("main.js","utf8");
assert.equal(sha(source),'fec88d902aec4a29b9b158ad114e55b2175d91c36322e0bc7fce1988993f4701');
let s=source;
function at(text,replacement) {
  assert.equal(s.split(text).length,2,text);
  s=s.replace(text,()=>replacement);
}
at('async onload(){try{await this.loadSettings(),','async onload(){try{window.r255mark("onload");await this.loadSettings(),window.r255mark("loadedSettings"),');
for(const [name,field] of [['studio','Studio'],['health','Health']]) {
  const part='let{register'+field+':';
  at(part,'window.r255mark("'+name+'Import");'+part);
}
for (const [prefix,name] of [['this.studio=t(this,','studioReady'],['this.semanticController=new','semantic'],['this.semanticIntelligence=new','tools'],['this.recallAuthoring=c,','recallCreated'],['this.addCommand({id:"ai-hub-open-panel"','commands'],['this.addSettingTab(new Kv(this.app,this))','settingsTab']]) {
  const target='window.r255mark("'+name+'"),'+prefix;
  at(prefix,name==='settingsTab'?target+',window.r255mark("done")':target);
}
at('await Promise.resolve().then(()=>(DB(),NB))','(await Promise.resolve().then(()=>(DB(),NB)),window.r255mark("healthReady"),NB)');
s='window.r255mark("evaluate");'+s+'\n;window.r255mark("moduleReady");';
new Script(s);
fs.writeFileSync(process.env.BASE+'/probe.js',s,{flag:'wx'});
console.log(sha(s));
