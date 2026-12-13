// No transport. Publish only bounded synthetic decisions, never the outer response or credentials.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {api,card,write,sha} from '../r25/api.mjs';
import {readNamed} from './named.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const lab='research/r254/',dev='research/r253/';
// The symbol-only quantity check was replaced *after* the first two arms.
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
const previous=execFileSync('git',['show','58fe73963ae2b11c77e2729a21a2d6c4705f858b:recall/pairEvidence.ts']);
assert.equal(sha(previous),'1c06c34054a1015bf4733bf0ed94b7fda40b3750d1bec0fb10c8691b722a1f59');
const code=(await build({entryPoints:['recall/pairAdvice.ts'],bundle:true,format:'esm',platform:'node',write:false,
  plugins:[{name:'snapshot',setup(b){b.onLoad({filter:/[/]recall[/]pairEvidence[.]ts$/},()=>({contents:previous,loader:'ts'}));}}]})).outputFiles[0].contents;
assert.equal(sha(code),'d44c9cbd017f065f3190ee67b965d4a8ce73eb93c0e3c580ab3921743ffd301c');
const initial=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const phases=['dev','glm','schema'];
if(fs.existsSync(lab+'audit-outputs.json'))phases.push('audit');
for(const phase of phases){
  const root=phase==='audit'?lab:dev;
  const panel=name=>read(root+'panel/rec-'+name+'.json');
  const cards=new Map(panel('cards').map(x=>[x.id,x]));
  const pairs=new Map(panel('pairs').map(x=>[x.id,x]));
  const labels=new Map(panel('gold').map(x=>[x.id,x.label]));
  const records=read(lab+phase+'-outputs.json');
  const name=lab+phase+'-responses.json';
  if(process.argv[2]==='export'&&!fs.existsSync(name)){
    const synthetic=records.out.map(({sha:digest},i)=>{
      const {content,usable}=read(process.env.BASE+'/secure/'+phase+'-'+(i+1)+'.out');
      assert.equal(sha(content),digest);
      assert(typeof usable==='boolean'&&content.length<4000&&!/Bearer |sk-[a-zA-Z0-9]{12}|\/home\/|api[_-]?key|gen-[0-9]{5}/i.test(content));
      return {usable,content};
    });
    write(name,synthetic);
  }
  const responses=read(name);
  assert.equal(records.out.length,responses.length);
  assert.equal(new Set(records.out.map(x=>x.id)).size,responses.length);
  let invalid=0, collapsed=0;
  records.out.forEach(({id,sha:digest,label},i)=>{
    const {content,usable}=responses[i],{leftId,rightId}=pairs.get(id);
    assert.equal(sha(content),digest);
    const material=api.pairMaterial([cards.get(leftId),cards.get(rightId)].map(card));
    let decision='invalid';
    if(usable)try{
      if(JSON.parse(content).targets?.length===1)collapsed++;
      decision=(phase==='schema'?readNamed:phase==='audit'?api.readAdvice:initial.readAdvice)(content,material).kind;
    } catch { /* Missing evidence is a refusal, never an omitted case. */ }
    assert.equal(decision,label,phase+' '+id);
    if(label==='invalid')invalid++;
  });
  const result=['duplicate','conflict'].map(k=>({
    tp:records.out.filter(r=>r.label===k&&labels.get(r.id)===k).length,
    fp:records.out.filter(r=>r.label===k&&labels.get(r.id)!==k).length,
    n:records.out.filter(r=>labels.get(r.id)===k).length,
  }));
  if(phase!=='audit'){
    assert.deepEqual(result,records.candidate);
    assert.equal(records.pass,result.every(x=>x.n===30&&x.tp/x.n>=.85&&x.tp/(x.tp+x.fp)>=.95));
  }
  console.log(phase,{invalid,collapsed},result);
}
