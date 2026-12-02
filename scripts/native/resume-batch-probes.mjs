import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
const sha = (s) => createHash("sha256").update(s).digest("hex");
export async function runBatchProbes({
  phase,
  ev,
  w,
  picture,
  report,
  check,
  click,
  history,
  latest,
  close,
  landing,
  main,
  pluginDir,
  connection,
  endpoint,
  focus,
  key,
  pause,
  providerUrl,
  pendingReply,
  shot,
}) {
  const count = () => report.providerRequests.length;
  if (["1000", "5000", "10000"].includes(phase)) {
    const n = Number(phase);
    await ev(
      "(async()=>{const p=plugin.getLanguageModelSettingsPort(),s=p.get();await p.update({...s,model:'batch-transform'},s);})()",
    );
    const prepared = await ev(
      `(async()=>{const files=app.vault.getMarkdownFiles();if(files.length!==${n})throw Error('wrong native inventory');window.io={enums:0,reads:0,writes:0,stats:0};const original=app.vault.getMarkdownFiles.bind(app.vault);app.vault.getMarkdownFiles=()=>{io.enums++;return original()};for(const [k,metric] of [['stat','stats'],['read','reads'],['write','writes']]){const adapter=app.vault.adapter,fn=adapter[k].bind(adapter);adapter[k]=(...a)=>{if(String(a[0]).includes('/batch-jobs/'))io[metric]++;return fn(...a)}}window.gaps=[];let last=performance.now();window.measureTimer=setInterval(()=>{let now=performance.now();gaps.push(now-last);last=now},25);const heap=performance.memory.usedJSHeapSize,at=performance.now();const p=await plugin.batch.prepare(files,'Synthetic task','batch-custom');window.perfJob=await plugin.batch.ledger.create(p.manifest);return {ms:performance.now()-at,id:perfJob.head.id,head:perfJob.head,heapChange:performance.memory.usedJSHeapSize-heap};})()`,
    );
    const root = pluginDir + "/batch-jobs";
    for (let i = 1; i < n; i++) {
      const id = 1600000000000 + i + "-" + randomUUID(),
        dir = root + "/" + id;
      const text = JSON.stringify({
        ...prepared.head,
        id,
        at: 1600000000000 + i,
        files: 1,
        pages: [null],
      });
      fs.mkdirSync(dir);
      fs.writeFileSync(dir + "/head", text);
      fs.writeFileSync(dir + "/head.check", sha(text));
    }
    await ev(
      "window.passiveStart={...io,notes:uxIO.pluginRead,at:performance.now()};void 0",
    );
    await history();
    await w(
      "document.querySelectorAll('.veynrel-batch-surface .rb-row').length===32",
    );
    const passive = await ev(
      "({ms:performance.now()-passiveStart.at,dom:document.querySelectorAll('.veynrel-batch-surface *').length,notes:uxIO.pluginRead-passiveStart.notes,enums:io.enums-passiveStart.enums,reads:io.reads-passiveStart.reads,writes:io.writes-passiveStart.writes})",
    );
    assert.equal(passive.notes, 0);
    assert.equal(passive.enums, 0);
    assert.equal(passive.writes, 0);
    assert(passive.dom < 480);
    await ev("window.openAt=performance.now();void 0");
    await ev("document.querySelector('[data-batch-job]').click();void 0");
    await w("!!document.querySelector('.rb-metrics')");
    const detail = await ev(
      "({ms:performance.now()-openAt,dom:document.querySelectorAll('.veynrel-batch-surface *').length,rows:document.querySelectorAll('.rb-row').length})",
    );
    assert.equal(detail.rows, 32);
    await picture("inventory-" + n);
    const page = await ev(
      "(()=>{const first=document.querySelector('.rb-row').textContent,at=performance.now();[...document.querySelectorAll('.rb-body button')].find(e=>e.textContent.trim()==='Next').click();return {ms:performance.now()-at,rows:document.querySelectorAll('.rb-row').length,changed:document.querySelector('.rb-row').textContent!==first}})()",
    );
    assert.equal(page.rows, 32);
    assert(page.changed);
    const filter = await ev(
      "(()=>{const s=document.querySelector('.rb-body input[type=search]'),at=performance.now();s.value='Note-29';s.dispatchEvent(new Event('input'));return {ms:performance.now()-at,visible:document.querySelectorAll('.rb-row').length}})()",
    );
    const one = await ev(
      "(async()=>{const at=performance.now(),io0={...io},read=uxIO.pluginRead;const plan=await plugin.batch.resume(perfJob.head.id,[0]);return {ms:performance.now()-at,notes:uxIO.pluginRead-read,ledgerReads:io.reads-io0.reads,state:plan.choices[0].state}})()",
    );
    assert.equal(one.notes, 1);
    assert.equal(count(), 0);
    assert.equal(one.state, "new");
    const timing = await ev(
      "(async()=>{const c=plugin.batch;let release;const barrier=new Promise(r=>release=r);const orig=c.source.backup.bind(c.source);let arrived;const reached=new Promise(r=>arrived=r);c.source.backup=async(...a)=>{arrived();await barrier;await orig(...a)};const p=await c.resume(perfJob.head.id,[0,1]);const run=c.run(p,p.choices.map(({index})=>({index,action:'new'})));await reached;const at=performance.now();await c.stop();const persisted=performance.now()-at;release();await run;clearInterval(measureTimer);return {stopReceiptMs:persisted,stoppedMs:performance.now()-at,maxTimerGapMs:Math.max(...gaps),final:(await c.ledger.header(perfJob.head.id)).intents}})()",
    );
    assert.equal(timing.final, 1);
    assert.equal(count(), 1);
    report.performance = {
      n,
      written: await ev("perfJob.manifest.files[0].path"),
      historyHeaderFixtures: n - 1,
      inventoryMs: prepared.ms,
      heapDelta: prepared.heapChange,
      passive,
      detail,
      page,
      filter,
      targeted: one,
      timing,
      storageBudget: 134217728,
    };
    report.checks.push(
      "Large frozen inventory and history; page has 32 rows, zero passive note reads or writes; targeted resume reads one source; stop prevents second request",
    );
    return;
  }
  const note =
    "A test note contains enough learning material.\n\n## Flashcards\nWhat is retained?::Prior schedules.\n";
  const make = async (path, text = note) =>
    ev(
      `app.vault.create(${JSON.stringify(path)},${JSON.stringify(text)}).then(()=>true)`,
    );
  if (phase === "oracle" || phase === "access") {
    const markers = {
      8: "RB_NETWORK_FAULT",
      9: "RB_HTTP_FAULT",
      10: "RB_INCOMPLETE_FAULT",
      13: "RB_NETWORK_FAULT",
    };
    for (let i = 0; i < 15; i++)
      await make(
        "Control " + (i + 1) + ".md",
        (markers[i] || "usable") + "\n" + note,
      );
    await ev(
      "(async()=>{window.b=plugin.batch;const files=Array.from({length:15},(_,i)=>app.vault.getFileByPath('Control '+(i+1)+'.md'));const p=await b.prepare(files,'Generate Recall','recall');window.oracle=(await b.ledger.create(p.manifest)).head.id;window.executeOne=async(i)=>{const p=await b.resume(oracle,[i]);await b.run(p,[{index:i,action:'new'}])};for(const i of [0,1,2,3,4,5,9,10])await executeOne(i);try{await executeOne(8)}catch{}await b.reconcileInterrupted(oracle,8);})()",
    );
    await ev(
      "(async()=>{const svc=b.recall(),refresh=svc.refreshNote.bind(svc);svc.refreshNote=async()=>'blocked';try{await executeOne(11)}catch{}svc.refreshNote=refresh;const backup=b.source.backup.bind(b.source);b.source.backup=async()=>{throw Error('backup')};try{await executeOne(12)}catch{}b.source.backup=backup;try{await executeOne(13)}catch{}await app.vault.modify(app.vault.getFileByPath('Control 15.md'),'Human revision.')})()",
    );
    const states = await ev(
      "(async()=>{const p=await b.resume(oracle);return p.choices.map(c=>c.state)})()",
    );
    assert.deepEqual(states, [
      "done",
      "done",
      "done",
      "done",
      "done",
      "done",
      "new",
      "new",
      "repeat",
      "repeat",
      "repeat",
      "import",
      "apply",
      "unknown",
      "changed",
    ]);
    await latest();
    await picture("fifteen-detail");
    const breakdown = await ev(
      "[...document.querySelectorAll('.rb-metrics strong')].map(e=>Number(e.textContent))",
    );
    assert.deepEqual(breakdown, [6, 5, 2, 2]);
    assert.deepEqual(
      await ev(
        "[...document.querySelectorAll('.rb-progress span')].map(e=>Number(getComputedStyle(e).flexGrow))",
      ),
      breakdown,
    );
    await ev(
      "{const el=document.querySelector('.rb-body select');el.value='repeat';el.dispatchEvent(new Event('change'));}void 0",
    );
    assert.equal(await ev("document.querySelectorAll('.rb-row').length"), 3);
    await picture("previous-attempts");
    await ev(
      "{const el=document.querySelector('.rb-body select');el.value='';el.dispatchEvent(new Event('change'));}void 0",
    );
    await click("Continue");
    await w("!!document.querySelector('.rb-body label')");
    const selected = await ev(
      "[...document.querySelectorAll('.rb-row input:checked')].map(e=>e.parentElement.textContent)",
    );
    assert.equal(selected.length, 3);
    assert(selected.every((t) => /Control (7|8|12)\.md/.test(t)));
    report.oracle = { states, selected, loopbackBefore: count() };
    await picture("fifteen-plan");
    if (phase === "access") {
      await ev("app.changeTheme('moonstone');void 0");
      await w("document.body.classList.contains('theme-light')");
      await picture("community-plan-light");
      await ev("app.changeTheme('obsidian');void 0");
      await w("document.body.classList.contains('theme-dark')");
    }
    await click("Review and confirm");
    await picture("fifteen-consent");
    if (phase === "oracle") {
      const before = count();
      await ev(
        "document.querySelector('.rb-body input[type=checkbox]').click();void 0",
      );
      await click("Run selected actions");
      await w("!b.active");
      assert.equal(count() - before, 2);
      assert.equal((await ev("b.ledger.header(oracle)")).done, 9);
      report.oracle.resumedCalls = count() - before;
      await ev("hv.navigate({page:'process'});void 0");
      await latest();
      const receipt = async (i) => {
        await ev(
          `[...document.querySelectorAll('.rb-row')].find(e=>e.firstElementChild.textContent==='Control ${i}.md').querySelector('button').click();void 0`,
        );
        await pause(150);
      };
      await receipt(14);
      await picture("unknown");
      await click("Review repeated request");
      await picture("repeat-warning");
      await close();
      await latest();
      await receipt(15);
      await picture("changed");
      await close();
      const head =
        pluginDir + "/batch-jobs/" + (await ev("oracle")) + "/head.check";
      fs.writeFileSync(head, "0".repeat(64));
      const calls = count();
      await history();
      await click("Open");
      await w("!!document.querySelector('.rb-error')");
      await picture("journal-error");
      assert.equal(count(), calls);
      report.checks.push(
        "15-file oracle, explicit repeated request, conflict and corrupted witness; exact two new calls and one local recovery",
      );
    } else {
      await ev("window.electronWindow.setContentSize(390,800);void 0");
      await w("innerWidth===390");
      await picture("consent-390");
      await check(
        "Consent uses native checkbox and responsive selection",
        "!document.querySelector('.rb-body input[type=checkbox]').checked && document.querySelector('.rb-body button.mod-cta').disabled && document.querySelector('.rb-body').scrollWidth<=document.querySelector('.rb-body').clientWidth+1",
      );
      await click("Back");
      await picture("plan-390");
      await ev(
        "document.querySelector('.rb-body .rb-row input:not(:disabled)').focus();void 0",
      );
      await key("Escape", "Escape", 27);
      await w("!!document.querySelector('.rb-metrics')");
      await ev("window.electronWindow.setContentSize(1280,900);void 0");
      await close();
      await main.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-motion", value: "reduce" }],
      });
      await ev(
        "app.setting.open();app.setting.openTabById('ai-knowledge-hub');void 0",
      );
      await ev(
        "{const el=[...app.setting.modalEl.querySelectorAll('select')].find(e=>[...e.options].some(o=>o.value==='ru'));el.value='ru';el.dispatchEvent(new Event('change'));}void 0",
      );
      await ev("plugin.settingsSave");
      await ev("app.setting.close();hv.navigate({page:'process'});void 0");
      await history();
      await click("Открыть");
      await picture("minimal-detail-ru");
      await check(
        "RU native layout under reduced motion",
        "document.querySelector('.rb-body').textContent.includes('Параметры запуска') && matchMedia('(prefers-reduced-motion: reduce)').matches",
      );
      await ev("window.electronWindow.setContentSize(390,800);void 0");
      await w("innerWidth===390");
      await picture("minimal-390");
      await check(
        "No 390px overflow",
        "document.querySelector('.rb-body').scrollWidth<=document.querySelector('.rb-body').clientWidth+1",
      );
      await ev(
        "(async()=>{window.rbSplit=app.workspace.getLeaf('split');await rbSplit.setViewState({type:'veynrel-health',active:true});rbSplit.view.navigate({page:'process'})})()",
      );
      await w(
        "!!rbSplit.view.contentEl.querySelector('[data-health-action=batch-history]')",
      );
      await ev(
        "rbSplit.view.contentEl.querySelector('[data-health-action=batch-history]').click();void 0",
      );
      await check(
        "Independent split shares same vault coordinator",
        "!!rbSplit.view.batchRun && !!hv.batchRun",
      );
      await ev("rbSplit.detach();void 0");
      await ev(
        "(async()=>{window.rbPop=app.workspace.getLeaf('window');await rbPop.setViewState({type:'veynrel-health',active:true});rbPop.view.navigate({page:'process'})})()",
      );
      await w("rbPop.view.contentEl.ownerDocument!==document");
      const target = (await (await fetch(endpoint + "/json/list")).json()).find(
          (t) => t.type === "page" && t.id !== main.id,
        ),
        pop = await connection(target);
      await focus(pop);
      await pop.ev(
        "document.querySelector('[data-health-action=batch-history]').click();void 0",
      );
      await waitForRows(pop, pause);
      await shot("popout-history", pop, true);
      await ev("rbPop.detach();void 0");
      await focus(main);
      report.checks.push(
        "Real split and second Electron document mount local run history; theme Minimal and RU layout",
      );
    }
    return;
  }
  if (phase === "guards") {
    await make("Capture.md", note);
    await make("Shared.md", "RB_HOLD exact material.");
    await ev(
      "(async()=>{window.b=plugin.batch;window.f=app.vault.getFileByPath('Capture.md');window.leaf=app.workspace.getLeaf('split');await leaf.openFile(f,{state:{mode:'source'}});window.base=await app.vault.read(f);leaf.view.editor.setValue(base+'Unsaved');try{await b.prepare([f],'Task','batch-custom');return false}catch(e){return e.message==='editor'}})()",
    ).then((ok) => assert(ok, "dirty editor blocks preparation"));
    await ev(
      "(async()=>{leaf.view.editor.setValue(base);await leaf.view.save();window.duplicate=app.workspace.getLeaf('split');await duplicate.openFile(f,{state:{mode:'source'}})})()",
    );
    await check(
      "Ambiguous two-editor ownership refuses preparation",
      "await b.prepare([f],'Task','batch-custom').then(()=>false,e=>e.message==='editor')",
    );
    await ev("duplicate.detach();leaf.detach();void 0");
    await ev(
      "(async()=>{window.source=app.vault.getFileByPath('Shared.md');window.plan=await b.prepare([source],'Task','batch-custom');window.running=b.run(plan,[{index:0,action:'new'}]).then(()=>false,()=>true)})()",
    );
    const release = await pendingReply();
    await check(
      "Second request while another leaf owns the vault is blocked",
      "await b.run(plan,[{index:0,action:'new'}]).then(()=>false,e=>e.message==='busy')",
    );
    await ev("app.vault.rename(source,'Moved.md')");
    await release();
    assert(await ev("running"));
    assert.equal(count(), 1);
    await check(
      "Rename while request is in flight preserves the exact file",
      "await app.vault.read(source)==='RB_HOLD exact material.' && !app.vault.getFileByPath('Shared.md')",
    );
    await make("Recreated.md", note);
    await ev(
      "(async()=>{const f=app.vault.getFileByPath('Recreated.md');window.recreatePlan=await b.prepare([f],'Task','batch-custom');const old=await app.vault.read(f);await app.vault.delete(f);await app.vault.create('Recreated.md',old)})()",
    );
    await check(
      "A new TFile with identical path and bytes is refused",
      "await b.run(recreatePlan,[{index:0,action:'new'}]).then(()=>false,()=>true)",
    );
    await ev("hv.openInstructions();void 0");
    await w("!!hv.instructions?.registry");
    await ev(
      "(async()=>{window.reg=hv.instructions.registry;await reg.create(reg.ticket('batch-custom',false),'Prompts','Prompts/Batch.md','Custom batch instruction');window.rule=app.vault.getFileByPath('Prompts/Batch.md');})()",
    );
    await check(
      "Linked instruction is excluded from Batch inventory",
      "await b.prepare([rule],'Task','batch-custom').then(()=>false,()=>true)",
    );
    await ev("app.vault.modify(rule,'Malformed file')");
    await check(
      "Malformed instruction cannot silently fall back",
      "await b.prepare([f],'Task','batch-custom').then(()=>false,()=>true)",
    );
    await ev("app.vault.delete(rule)");
    await check(
      "Missing linked instruction blocks generation",
      "await b.prepare([f],'Task','batch-custom').then(()=>false,()=>true)",
    );
    assert.equal(count(), 1);
    await picture("source-safety");
    return;
  }
  if (phase === "edges") {
    await ev(
      "(async()=>{const p=plugin.getLanguageModelSettingsPort(),s=p.get();await p.update({...s,model:'batch-transform'},s);window.b=plugin.batch;})()",
    );
    const ops = [
      "batch-style",
      "batch-examples",
      "batch-summarize",
      "batch-tags",
      "batch-conclusion",
      "batch-grammar",
      "batch-custom",
    ];
    for (const op of ops) {
      const path = op + ".md";
      await make(path, "Original sentence " + op);
      await ev(
        `(async()=>{const f=app.vault.getFileByPath('${path}'),p=await b.prepare([f],'Reviewed task','${op}');await b.run(p,[{index:0,action:'new'}]);const j=await b.ledger.load(p.manifest.id);if(j.head.done!==1 || j.head.intents!==1 || (await b.inspect(j,0)).state!=='done')throw Error('Missing receipt');})()`,
      );
      assert.equal(
        fs.readFileSync(mainVault(path), "utf8"),
        "Verified replacement.",
      );
    }
    function mainVault(path) {
      return pluginDir.slice(0, pluginDir.indexOf("/.obsidian/")) + "/" + path;
    }
    assert.equal(count(), 7);
    report.checks.push(
      "Seven ordinary legacy preset/custom entry recipes complete with verified outputs and individual dispatch receipts",
    );
    await make("Intent.md", "Ordinary content.");
    await ev(
      "(async()=>{const f=app.vault.getFileByPath('Intent.md'),p=await b.prepare([f],'Task','batch-custom');window.intent=p.manifest.id;const write=b.ledger.record.bind(b.ledger);b.ledger.record=async(...a)=>{if(a[3].phase==='saved')throw Error('cut');return write(...a)};try{await b.run(p,[{index:0,action:'new'}])}catch{}b.ledger.record=write;})()",
    );
    const before = count(),
      snap = fs.readFileSync(mainVault("Intent.md"));
    assert.equal(snap.toString(), "Verified replacement.");
    await ev(
      "(async()=>{const p=await b.resume(intent,[0],false);if(p.choices[0].state!=='verify')throw Error('Wrong local action');await b.run(p,[{index:0,action:'verify'}]);})()",
    );
    assert.equal(count(), before);
    assert.deepEqual(fs.readFileSync(mainVault("Intent.md")), snap);
    await ev(
      "app.vault.modify(app.vault.getFileByPath('Intent.md'),'Edited by human')",
    );
    await check(
      "Generic output drift blocks previous success",
      "(await b.inspect(await b.ledger.load(intent),0)).state==='changed'",
    );
    for (const marker of [
      "RB_HTTP_FAULT",
      "RB_INCOMPLETE_FAULT",
      "RB_MISSING_FINISH",
    ]) {
      const path = marker + ".md";
      await make(path, marker);
      const file = mainVault(path);
      await ev(
        `(async()=>{const p=await b.prepare([app.vault.getFileByPath('${path}')],'Task','batch-custom');await b.run(p,[{index:0,action:'new'}]);const j=await b.ledger.load(p.manifest.id);if(j.head.done || j.rows[0][0].events.at(-1).phase!=='${marker === "RB_HTTP_FAULT" ? "failed" : "incomplete"}')throw Error('Invalid effect');})()`,
      );
      assert.equal(fs.readFileSync(file, "utf8"), marker);
    }
    report.checks.push(
      "Real HTTP failure, output limit and missing finish proof preserve source bytes",
    );
    await make("Open undo.md", note);
    await ev(
      "(async()=>{window.editLeaf=app.workspace.getLeaf('split');await editLeaf.openFile(app.vault.getFileByPath('Open undo.md'),{state:{mode:'source'}});const m=plugin.getLanguageModelSettingsPort(),s=m.get();await m.update({...s,model:'batch-recall'},s);const p=await b.prepare([editLeaf.view.file],'Recall','recall');await b.run(p,[{index:0,action:'new'}]);window.editorJob=p.manifest.id;})()",
    );
    const inserted = fs.readFileSync(mainVault("Open undo.md"), "utf8");
    assert(inserted.includes("What retains work?::A journal."));
    await ev(
      "(async()=>{editLeaf.view.editor.undo();await editLeaf.view.save()})()",
    );
    assert.equal(fs.readFileSync(mainVault("Open undo.md"), "utf8"), note);
    await check(
      "Native editor Undo changes eligibility",
      "(await b.inspect(await b.ledger.load(editorJob),0)).state==='changed'",
    );
    await ev(
      "(async()=>{editLeaf.view.editor.redo();await editLeaf.view.save()})()",
    );
    assert.equal(fs.readFileSync(mainVault("Open undo.md"), "utf8"), inserted);
    await make("Conflict.md", "RB_Q_CONFLICT\n" + note);
    await ev(
      "(async()=>{const p=await b.prepare([app.vault.getFileByPath('Conflict.md')],'Recall','recall',true);await b.run(p,[{index:0,action:'new'}]);const j=await b.ledger.load(p.manifest.id);if(j.rows[0][0].events.at(-1).reason!=='question-conflict')throw Error('Expected conflict');})()",
    );
    assert.equal(
      fs.readFileSync(mainVault("Conflict.md"), "utf8"),
      "RB_Q_CONFLICT\n" + note,
    );
    for (const mode of ["ticket", "unload"]) {
      const path = mode + ".md";
      await make(path, "RB_HOLD stable material.");
      await ev(
        `(async()=>{window.b=plugin.batch;const p=await b.prepare([app.vault.getFileByPath('${path}')],'Task','batch-custom');window.heldId=p.manifest.id;window.held=b.run(p,[{index:0,action:'new'}]).then(()=>false,()=>true);})()`,
      );
      const release = await pendingReply();
      if (mode === "ticket")
        await ev(
          "(async()=>{const m=plugin.getLanguageModelSettingsPort(),a=m.get();await m.update({...a,model:'temporary'},a);await m.update(a,m.get());})()",
        );
      else await ev("app.plugins.disablePlugin('ai-knowledge-hub')");
      await release();
      assert(await ev("held"));
      assert.equal(
        fs.readFileSync(mainVault(path), "utf8"),
        "RB_HOLD stable material.",
      );
      if (mode === "unload")
        await ev("app.plugins.enablePlugin('ai-knowledge-hub')");
      await ev(
        "window.plugin=app.plugins.plugins['ai-knowledge-hub'];window.b=plugin.batch;void 0",
      );
      await check(
        "Late result suppressed after " + mode,
        "(await b.ledger.load(heldId)).rows[0][0].events.at(-1).phase==='dispatch'",
      );
    }
    report.checks.push(
      "Actual native Undo/Redo, provider A to B to A, disable while dispatch pending and supplement question conflict",
    );
    return;
  }
  throw Error("Unknown Resume Batch scenario " + phase);
}
async function waitForRows(c, pause) {
  for (let n = 0; n < 100; n++) {
    if (await c.ev("!!document.querySelector('.rb-row button')")) return;
    await pause(30);
  }
  throw Error("popout rows");
}
