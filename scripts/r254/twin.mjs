import {setup} from './linked.mjs';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
export async function run(ctx) {
  const {ev,wait,result}=ctx,q=JSON.stringify;
  const {decisions,snapshot}=await setup(ctx);
  const {path,fields}=decisions.find(x=>x.status==='resolved');
  const a='Design/Twin.md',b='Music/Twin.md',body=snapshot()[path];
  await ev(`(async()=>{window.firstTwin=await app.vault.create("${a}","# Atlas twin\\nDistinct original A.");
    window.secondTwin=await app.vault.create("${b}","# Beacon twin\\nDistinct original B.")})()`);
  const edit=async text=>{
    await ev('app.vault.modify(app.vault.getFileByPath('+q(path)+'),'+q(body+'\n'+text)+' )');
    await delay(500);
  };
  const prepare=async()=>ev(`(async()=>{
    const s=window.material=iq.session();
    try{
      await s.selectNote(${q(path)});await s.prepareCatalog();
      const p=await s.resolveProposal(${q(fields)});
      window.ticket=await sa.review({label:${q(path)},read:async()=>({proposal:await s.organizationProposal()})},false,()=>true);
      return {to:p.route.path,targets:ticket.plan.links};
    }catch(e){iq.release(s);return {error:e.reason??e.message}}
  })()`);
  await edit('[[Twin]]\n[[Music/Twin#Beacon twin|Explicit B]]');
  const initial=snapshot();
  result.short=await prepare();
  assert.equal(result.short.error,'links');
  assert.deepEqual(snapshot(),initial);
  await edit('[[Design/Twin#Atlas twin|A]]\n![[Music/Twin#Beacon twin]]');
  const before=snapshot();
  result.explicit=await prepare();
  assert.deepEqual(result.explicit.targets,[a,b]);
  await ev('sa.apply([ticket],()=>false,()=>{}).finally(()=>iq.release(material))');
  const to=result.explicit.to;
  await wait(`app.metadataCache.resolvedLinks[${q(to)}]?.["${a}"]===1&&app.metadataCache.resolvedLinks[${q(to)}]?.["${b}"]===1`);
  result.same=await ev(`app.vault.getFileByPath("${a}")===firstTwin && app.vault.getFileByPath("${b}")===secondTwin`);
  assert(result.same);
  assert.equal(snapshot()[to],before[path]);
  await ev('(async()=>{const r=(await sa.history()).find(x=>x.undo);await sa.undo(await sa.undoReview(r.id,()=>true))})()');
  assert.deepEqual(snapshot(),before);
  result.restored=true;
}
