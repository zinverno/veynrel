import fs from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
export async function setup({vault,ev,wait,track}){
 const {registry,decisions}=JSON.parse(fs.readFileSync('/assets/decisions.json'));
 const q=JSON.stringify;
 await wait('app.vault.getMarkdownFiles().length==='+(track==='ORGFREE'?24:44));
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
   const before=snapshot(),link='Links/'+path.split('/')[1];
   const row={path,id};
   const prep=await ev(`(async()=>{
    const s=window.material=iq.session(),path=${q(path)};
    try{
      await s.selectNote(path);await s.prepareCatalog();
      const p=await s.resolveProposal(${q(fields)});
      if(p.route.status!=='resolved')return {reason:p.route.reason};
      window.ticket=await sa.review({label:path,read:async()=>({proposal:await s.organizationProposal()})},false,()=>true);
      window.physical=app.vault.getFileByPath(path);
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
   row.resolved=await ev('!!app.metadataCache.resolvedLinks['+q(link)+']?.['+q(row.to)+']');
   row.exactPlan=row.diff?.length===1&&row.diff[0].path===link&&row.diff[0].before===before[link]&&row.diff[0].after===after[link];
   row.others=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>![link,row.to,path].includes(k)&&before[k]!==after[k]);
   row.physical=await ev('app.vault.getFileByPath('+q(row.to)+')===physical');
   row.references=await ev('app.metadataCache.resolvedLinks['+q(link)+']?.['+q(row.to)+']??0');
   if(row.moved){
     row.undo=await ev('(async()=>{try{const r=(await sa.history()).find(x=>x.undo&&x.record.plan.source.path==='+q(path)+');await sa.undo(await sa.undoReview(r.id,()=>true));return true}catch(e){return [e.reason??e.message,e.stack?.slice(0,320)]}})()');
     await delay(390);
   }
   row.exactRestore=JSON.stringify(before)===JSON.stringify(snapshot());
   row.linksRestored=await ev('app.metadataCache.resolvedLinks['+q(link)+']?.['+q(path)+']??0');
   fs.appendFileSync('/tmp/org.ndjson',JSON.stringify(row)+'\n');
   if(!row.exactRestore)break;
 }
}
