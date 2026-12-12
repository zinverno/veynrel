import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {portability} from './native-portability.mjs';

export async function runScenario(ctx) {
  const {ev,wait,pass,click,openRecall,report,pluginDir,pause,restart,scenario}=ctx;
  const shot=async label=>{await pause(320);await ctx.shot(label);await pause(process.env.RECALL_VIDEO==="1"?1200:100);};
  const store=pluginDir+'/recall/cards.json';
  const sha=f=>createHash("sha256").update(fs.readFileSync(f)).digest("hex");
  const ready=async()=>wait("recall.getSnapshot().loadState==='ready' && !recall.getSnapshot().reviewSaving && !recall.getSnapshot().ingesting");
  report.scenario="r24-"+scenario;
  if(scenario!=="workshop") {
    const n=Number(scenario);
    report.checkpointBytes=fs.statSync(store).size;
    const init=await ev(`(async()=>{
      const io=window.metrics={n:0,units:0};
      const a=app.vault.adapter,read=a.read.bind(a);
      a.read=async p=>{const data=await read(p);if(p.includes("/recall/")){io.n++;io.units+=data.length;}return data};
      const t=performance.now();await recall.initialize();return {ms:performance.now()-t,...io};
    })()`);
    report.initialization=init;
    assert(init.n<=19);
    await pass("Bounded real DataAdapter restart at "+n,"recall.history().journal.segmented && recall.history().journal.events==="+n+" && recall.library().length===100");
    await ev("window.keyBefore=recall.library().map(c=>c.id);window.planBefore=JSON.stringify(recall.library().map(c=>c.schedule));void 0");
    await ev("recall.startSession()");await ev("recall.revealAnswer();void 0");
    report.gradeMs=await ev("(async()=>{const t=performance.now();await recall.rate('good');return performance.now()-t})()");
    await pass("Real write is acknowledged once","recall.history().journal.events==="+(n+1)+" && recall.getSnapshot().session.reviewed===1");
    const id=await ev("recall.getSnapshot().undoId");
    const before=await ev("planBefore");
    assert.equal(sha(store),sha(pluginDir+"/recall/log-confirmed.json"));
    await restart();await ev("recall.initialize()");
    await pass("Grade survives full application restart","recall.getSnapshot().undoId==="+JSON.stringify(id));
    await ev("recall.undoRating("+JSON.stringify(id)+")");
    assert.deepEqual(JSON.parse(await ev("JSON.stringify(recall.library().map(c=>c.schedule))")),JSON.parse(before));
    await pass("Inverse restores every schedule without truncating the journal","!recall.getSnapshot().undoId && recall.history().journal.events==="+(n+2));
    report.storeSha256=sha(store);
    return;
  }
  await ev("app.setting.close();void 0");
  await openRecall();await ready();
  await ev("recall.refreshCards()");await ready();
  await pass("Fresh inventory is complete and ungraded","recall.getSnapshot().inventoryEstablished && recall.library().length===5 && recall.history().memory.events.length===0");
  await ev("recall.setScope({kind:'study'});void 0");
  await click("recall-start");
  await wait("!!document.querySelector('[data-health-action=recall-answer-pause]')");
  await shot("01-review");
  await click("recall-answer-pause");
  await pass("Pausing prevents an accidental reveal","document.querySelector('[data-health-action=recall-reveal]').disabled");
  await pause(450);await click("recall-answer-pause");await pause(420);
  await click("recall-reveal");await click("recall-easy");await ready();
  await pass("Active time stored only with confirmed grade","recall.history().memory.events.length===1 && recall.history().memory.events[0].activeMs>0");
  report.measuredMs=await ev("recall.history().memory.events[0].activeMs");
  await ev("recall.endSession();recall.setScope({});void 0");await ready();
  const panel=async()=>{
    await ev("document.querySelector('.veynrel-recall-draft').open=true;void 0");
    await wait("!!document.querySelector('[data-health-action=recall-save-policy],[data-health-action=recall-open-history]')");
    if(await ev("!!document.querySelector('[data-health-action=recall-open-history]')"))await click("recall-open-history");
    await wait("!!document.querySelector('[data-health-action=recall-save-policy]')");
  };
  const show=async name=>{
    await ev(`(()=>{const e=document.querySelector('[data-recall-planning=${name}]');e.open=true;e.scrollIntoView({block:'start'})})()`);
    await pause(170);
  };
  const set=async(name,value)=>ev(`(()=>{const e=document.querySelector('[data-study-field=${name}]');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  const rootBefore=sha(store);
  await panel();await show("journal");await shot("02-journal");
  await ev("document.querySelector('[data-recall-backup]').click();void 0");await click("recall-migrate");await ready();
  await pass("Explicit v5 transfer is complete","recall.history().journal.segmented && recall.history().journal.events===1");
  assert(fs.readdirSync(pluginDir+"/recall").some(f=>f.startsWith("cards.pre-v5-") && sha(pluginDir+"/recall/"+f)===rootBefore));
  assert.equal(sha(store),sha(pluginDir+"/recall/log-confirmed.json"));
  const stateBefore=await ev("recall.library().map(c=>[c.id,c.schedule])");
  await panel();await show("policy");
  await set("dailyMinutes","15");await set("sessionMinutes","5");await set("learningMinutes","1, 5, 15");await set("relearningMinutes","3, 10");
  await set("retention","0.8");await shot("03-policy");
  const original=sha(store);
  await show("forecast");
  for (const n of [7,30,90]) {
    await ev(`(()=>{const s=document.querySelector('[data-recall-horizon]');s.value='${n}';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await click("recall-forecast");
    await wait("document.querySelectorAll('[data-recall-planning=forecast] tr').length==="+(n+1));
    await pass("Forecast "+n+" days with separate current and scenario columns","document.querySelectorAll('[data-recall-planning=forecast] th').length===4");
    if(n===7)await shot("04-forecast");
  }
  await ev("document.querySelector('[data-recall-planning=forecast]').open=false;void 0");
  await show("fit");await click("recall-fit");
  await wait("document.querySelector('[data-recall-planning=fit]').textContent.includes('Insufficient')");
  await pass("Insufficient data cannot activate personal weights","!document.querySelector('[data-health-action=recall-accept-weights]') && !recall.history().memory.policy.weights");
  await shot("05-fallback");
  await show("dates");await click("recall-plan-dates");
  await wait("!!document.querySelector('[data-health-action=recall-confirm-dates]')");
  assert.equal(sha(store),original);
  await shot("06-dates");
  await click("recall-confirm-dates");await ready();
  await pass("Approved dates and policy changed with no new review","recall.history().journal.events===1 && recall.history().memory.policy.retention===.8 && recall.history().memory.policy.learningMinutes.length===3");
  assert.notDeepEqual(await ev("recall.library().map(c=>[c.id,c.schedule])"),stateBefore);
  await restart();await ev("app.setting.close();void 0");await openRecall();await ready();
  await panel();await show("dates");await click("recall-plan-rollback");await wait("!!document.querySelector('[data-health-action=recall-confirm-dates]')");
  await shot("07-restore");
  await click("recall-confirm-dates");await ready();
  assert.deepEqual(await ev("recall.library().map(c=>[c.id,c.schedule])"),stateBefore);
  await pass("Exact policy and schedules restored after application restart","recall.history().memory.policy.retention===.9 && !recall.history().journal.rollback && recall.history().journal.events===1");
  await portability({ev,wait,shot,pass,click});
  await ready();
  await pass("Full chronological export retains both administrative operations","recall.fullHistory().then(x=>x.adjustments.length===2 && x.memory.events.length===2)");
  report.storeSha256=sha(store);
  report.fullLog=await ev("recall.history().journal.events");
}
