import {cases,inspect,begin,others} from './references.mjs';
import fs from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
export async function setup({vault,ev,wait,track}){
 const {registry,decisions}=JSON.parse(fs.readFileSync('/assets/decisions.json'));
 const q=JSON.stringify;
 await wait('app.vault.getMarkdownFiles().length==='+64);
 await ev(`(async()=>{
   window.plugin=app.plugins.plugins['ai-knowledge-hub'];
   const reg=plugin.getOrganizationRegistry();
   await reg.confirm(await reg.prepare('create','Organization.md',${q(registry)}),new AbortController().signal);
   await reg.confirm(await reg.prepare('connect','Organization.md'),new AbortController().signal);
   app.vault.setConfig('alwaysUpdateLinks',true);
   window.sa=plugin.safeApply.organization;
   window.iq=plugin.getInbox();
   await iq.refresh();
 })()`);
 await wait('iq.state==="ready"');
 await wait("app.vault.adapter.read('.obsidian/app.json').then(t=>JSON.parse(t).alwaysUpdateLinks===true)");
 const snapshot=()=>Object.fromEntries(fs.readdirSync(vault,{recursive:true}).filter(p=>p.endsWith('.md')&&p!=='Organization.md'&&!p.startsWith('.obsidian/')).sort().map(p=>[p,fs.readFileSync(vault+'/'+p,'utf8')]));
 return {snapshot,decisions};
}
export async function run(ctx){
 const {snapshot,decisions}=await setup(ctx);
 const {ev,result}=ctx,q=JSON.stringify;
 result.records=[];
 for(const {path,id,status,fields} of decisions){
   if(status!=='resolved')continue;
   const before=snapshot();
   const entry=cases.find(x=>x.id===id);
   const row={path,id,initial:await begin(ev,entry)};
   const prep=await ev(`(async()=>{
    const s=window.material=iq.session(),path=${q(path)};
    try{
      await s.selectNote(path);await s.prepareCatalog();
      const p=await s.resolveProposal(${q(fields)});
      if(p.route.status!=='resolved')return {reason:p.route.reason};
      window.ticket=await sa.review({label:path,read:async()=>({proposal:await s.organizationProposal()})},false,()=>true);
      return {to:p.route.path,diff:ticket.plan.dependencies?.map(({path,before,after})=>({path,before,after}))};
    }catch(e){return {error:e.reason??e.message,detail:e.stack?.slice(0,200)}}
    finally{if(!window.ticket)iq.release(s)}
   })()`);
   assert.deepEqual(snapshot(),before);
   Object.assign(row,prep);
   result.records.push(row);
   if(!row.to)continue;
   row.apply=await ev('(async()=>{try{const x=await sa.apply([ticket],()=>false,()=>{});return x?.status??"returned"}catch(e){return [e.reason??e.message,e.stack?.slice(0,320)]}finally{iq.release(material);window.ticket=null}})()');
   await delay(380);
   const after=snapshot();
   row.moved=after[row.to]!==undefined&&after[path]===undefined;
   row.byteEqual=after[row.to]===before[path];
   row.after=await inspect(ev,entry,row.to);
   row.exactPlan=row.diff?.length===entry.dependencies.length&&entry.dependencies.every(p=>
     row.diff.some(d=>d.path===p&&d.before===before[p]&&d.after===after[p]&&d.before!==d.after));
   row.others=others(before,after,entry,row.to);
   if(row.moved){
     row.undo=await ev('(async()=>{try{const r=(await sa.history()).find(x=>x.undo&&x.record.plan.source.path==='+q(path)+');await sa.undo(await sa.undoReview(r.id,()=>true));return true}catch(e){return [e.reason??e.message,e.stack?.slice(0,320)]}})()');
     await delay(390);
   }
   row.exactRestore=JSON.stringify(before)===JSON.stringify(snapshot());
   row.restored=await inspect(ev,entry,path);
   fs.appendFileSync('/tmp/org.ndjson',JSON.stringify(row)+'\n');
   if(!row.exactRestore)break;
 }
}
