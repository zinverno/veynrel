import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const cases = JSON.parse(
  fs.readFileSync(
    new URL("./fixtures/inbox/classification-cases.json", import.meta.url),
  ),
);
const q = JSON.stringify,
  sha = (b) => createHash("sha256").update(b).digest("hex");
export async function runInbox({
  main,
  wait,
  pass,
  report,
  shot,
  phase,
  pause,
  requests,
  pendingReply,
  restartBatchHost,
  pluginDir,
  vault,
  providerUrl,
  key,
  endpoint,
  connection,
  focus,
}) {
  const ev = (s) => main.ev(s),
    paths = cases.map((c) => c.path),
    [idea, concept, task] = paths;
  const settings = () => sha(fs.readFileSync(pluginDir + "/data.json")),
    before = settings(),
    binary = vault + "/00_Входящие/Telegram/Голосовое 08-15.ogg",
    initial = sha(fs.readFileSync(binary));
  const vis = (k) =>
    wait(
      "!!document.querySelector(" + q('[data-inbox="' + k + '"]') + ")",
      main,
    );
  const click = async (k) => {
    await vis(k);
    await ev(
      "document.querySelector(" +
        q('[data-inbox="' + k + '"]') +
        ").click();void 0",
    );
  };
  const select = async (path) => {
    await ev(
      "document.querySelector(" +
        q('[data-path="' + path + '"]') +
        ").click();void 0",
    );
  };
  const set = (k, v) =>
    ev(
      "(()=>{const e=document.querySelector(" +
        q('[data-inbox="' + k + '"]') +
        ");e.value=" +
        q(v) +
        ';e.dispatchEvent(new Event(e.tagName==="SELECT"?"change":"input",{bubbles:true}))})()',
    );
  const picture = async (name) => {
    await pause(330);
    await shot(name, main, true);
  };
  const check = (name, ex) => pass(name, ex, main);
  const consent = async (list) => {
    await ev(
      "for(const p of " +
        q(list) +
        "){const e=document.querySelector('[data-path=\"'+p+'\"]').parentElement.querySelector(\"input\");if(!e.checked)e.click()};void 0",
    );
    await wait("!!document.querySelector('[data-inbox=batch]:not(:disabled)')&&!iv.working",main);
    await click("batch");
    await vis("send");
    const actual = await ev(
      "[...document.querySelectorAll('.veynrel-inbox-dialog pre')].map(e=>JSON.parse(e.textContent))",
    );
    assert.equal(actual.length, list.length);
    assert(!JSON.stringify(actual).includes("Authorization"));
    await check(
      "Sending requires an explicit unchecked confirmation",
      "document.querySelector('[data-inbox=send]').disabled",
    );
    return actual;
  };
  const agree = async () => {
    await ev(
      "document.querySelector('.veynrel-inbox-dialog input[type=checkbox]').click();void 0",
    );
    await click("send");
  };
  const open = async () => {
    await ev(
      "app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();if(!document.querySelector('.veynrel-material-inbox'))app.commands.executeCommandById('ai-knowledge-hub:veynrel-open-inbox');void 0",
    );
    await wait(
      "!!app.workspace.getLeavesOfType('veynrel-health').find(l=>l.view.incoming)?.view.incoming",
      main,
    );
    await ev(
      "window.hv=app.workspace.getLeavesOfType('veynrel-health').find(l=>l.view.incoming).view;window.iv=hv.incoming;window.iq=plugin.getInbox();void 0",
    );
    await wait(
      "!iv.working && ['ready','setup','storage-error'].includes(iq.state)",
      main,
    );
  };
  const restart = async () => {
    main = await restartBatchHost();
    await open();
  };
  const count = () => requests.filter((r) => r.path.includes("chat")).length;
  const ready = async (path) => {
    await wait(
      "!iq.progress&&!iv.working&&iq.status(" + q(path) + ")==='ready'",
      main,
    );
  };
  const recheck = (path) =>
    ev(
      "iq.recheck(" +
        q(path) +
        ",iq.store.records.get(" +
        q(path) +
        ").revision)",
    );
  const analyze = async (path) => {
    await ev(
      "(async()=>{const r=await iq.prepare([" +
        q(path) +
        "]);await iq.run(r,true)})()",
    );
  };
  const manual = async (path, type, project, title) => {
    await wait("!iv.working && !!document.querySelector("+q('[data-path="'+path+'"]')+")",main);
    await wait("!!iq.inventory.rows.get(" + q(path) + ")?.metadata", main);
    await select(path);
    await click("manual");
    await vis("typeId");
    await set("typeId", type);
    await set("projectId", project ?? "");
    await set("title", title);
    await click("route");
    await wait("!!iv.proposal&&!iv.working", main);
    await click("save");
    await wait(
      "iv.revision===iq.store.records.get(" +
        q(path) +
        ")?.revision&&!iv.working",
      main,
    );
  };
  await ev(
    "app.changeTheme('obsidian');app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();void 0",
  );
  await picture("overview");
  await ev("window.startInbox=performance.now();void 0");
  await clickOverview();
  async function clickOverview() {
    await ev(
      "document.querySelector('[data-health-action=overview-inbox]').click();void 0",
    );
  }
  await open();
  report.inventory = await ev(
    "({ms:performance.now()-startInbox,rows:iq.paths().length,folder:iq.inventory.folder,reads:uxIO.pluginRead,writes:uxIO.pluginWrite,enumerations:orEnum})",
  );
  assert.equal(requests.length, 0);
  assert.equal(report.inventory.folder, "00_Входящие");
  await picture("inbox");
  if(phase.startsWith("apply-")){
    await (await import("./organization-apply-journey.mjs")).runOrganizationApply({phase,ev,waitFor:expression=>wait(expression,main),picture,manual,click,select,restart,report,vault,paths,cases,requests,pluginDir,consent,agree});
    assert.equal(requests.length,phase==="apply-ai"?1:0); assert.equal(sha(fs.readFileSync(binary)),initial);
    return;
  }
  if (phase === "full") {
    await wait(
      "iq.paths().length===14 && [...iq.inventory.rows.values()].every(r=>r.metadata)",
      main,
    );
    const payloads = await consent([idea, concept, task]);
    await picture("batch-consent");
    await click("cancel");
    assert.equal(count(), 0);
    await consent([idea, concept, task]);
    await agree();
    const release = await pendingReply();
    await picture("running");
    await click("stop");
    await release();
    await ready(idea);
    assert.equal(count(), 1);
    assert.deepEqual(requests[0].payload, payloads[0]);
    await picture("stopped");
    await restart();
    assert.equal(count(), 1);
    await check(
      "Only the committed result survived; unstarted items are new",
      "iq.status(" +
        q(idea) +
        ")==='stale'&&iq.status(" +
        q(concept) +
        ")==='new'&&iq.status(" +
        q(task) +
        ")==='new'&&!iq.progress&&!iq.pending",
    );
    await recheck(idea);
    await select(idea);
    await click("preview");
    await wait("!!iv.proposal&&!iv.working", main);
    await picture("restored-proposal");
    await click("resume");
    await vis("send");
    const second = await ev(
      "[...document.querySelectorAll('.veynrel-inbox-dialog pre')].map(e=>JSON.parse(e.textContent))",
    );
    assert.equal(second.length, 2);
    assert.equal(count(), 1);
    await agree();
    await ready(task);
    assert.equal(count(), 3);
    assert.deepEqual(
      requests.slice(1).map((r) => r.payload),
      second,
    );
    await check(
      "All exact routes match the independent fixture",
      "(async()=>{for(const c of " +
        q(cases.slice(0, 3)) +
        "){const r=await iq.prepareHandoff(c.path,iq.store.records.get(c.path).revision);if(r.proposal.route.folder!==c.expected_folder)return false}return true})()",
    );
    await picture("resumed");
    assert.equal(settings(), before);
  } else if (["1000", "5000", "10000"].includes(phase)) {
    await wait(
      "!iq.inventory.rows.has('00_Входящие/Служебная.md') && iq.inventory.rows.get(" +
        q(idea) +
        ")?.metadata",
      main,
    );
    const warmBy = Date.now() + 480000;
    while (await ev("[...iq.inventory.rows.values()].some(r=>!r.metadata)")) {
      assert(Date.now() < warmBy, "Host metadata indexing timed out");
      await pause(500);
    }
    await ev(
      "window.im={};window.ticks=[];window.lastTick=performance.now();window.measure=setInterval(()=>{let n=performance.now();ticks.push(n-lastTick);lastTick=n},8);window.heap=performance.memory.usedJSHeapSize;window.start=performance.now();window.readBase=uxIO.pluginRead;void 0",
    );
    await ev("iq.refresh()");
    await wait("document.querySelectorAll('.inbox-row').length===32", main);
    const res = await ev(
      "({warmMissing:[...iq.inventory.rows.values()].filter(r=>!r.metadata).length,ms:performance.now()-start,reads:uxIO.pluginRead-readBase,heap:performance.memory.usedJSHeapSize-heap,visible:document.querySelectorAll('.inbox-row').length,dom:iv.element.querySelectorAll('*').length,gap:Math.max(0,...ticks),rows:iq.paths().length})",
    );
    assert.equal(res.warmMissing, 0);
    assert.equal(res.rows, Number(phase));
    assert.equal(res.reads, 0);
    assert.equal(res.visible, 32);
    const first = await ev(
      "iv.element.querySelector('[data-path]').dataset.path",
    );
    await click("next");
    await check(
      "Pagination changes the window and remains bounded",
      "iv.page===1&&iv.element.querySelectorAll('.inbox-row').length===32&&iv.element.querySelector('[data-path]').dataset.path!==" +
        q(first),
    );
    await click("prev");
    await ev(
      "window.hot=app.metadataCache.getFileCache.bind(app.metadataCache);app.metadataCache.getFileCache=f=>f.path.includes('/Nested/')?null:hot(f);void 0",
    );
    await ev("window.coldAt=performance.now();void 0");
    await ev("iq.refresh()");
    res.coldMs = await ev("performance.now()-coldAt");
    res.unknown = await ev(
      "[...iq.inventory.rows.values()].filter(r=>!r.metadata).length",
    );
    assert(res.unknown > 100);
    await ev("app.metadataCache.getFileCache=hot;void 0");
    await ev("iq.refresh()");
    await ev("window.t=performance.now();void 0");
    await ev(
      "(async()=>{const r=await iq.prepare([" +
        q(idea) +
        "]);iq.discard(r)})()",
    );
    res.prepareAndCancelMs = await ev("performance.now()-t");
    res.selectedReads = await ev("uxIO.pluginRead-readBase");
    await ev("clearInterval(measure)");
    assert.equal(count(), 0);
    assert(res.selectedReads < 32);
    res.organization = await ev("(async()=>{const path="+q(idea)+",s=iq.session();try{await iq.source(path,s);await iq.save(path,s,{typeId:'idea',projectId:'Atlas',title:'Scale fixture'})}finally{iq.release(s)}const at=performance.now(),reads=uxIO.pluginRead,r=iq.store.records.get(path),service=plugin.safeApply.organization,token=await service.review({label:path,read:async()=>({proposal:(await iq.prepareHandoff(path,r.revision)).proposal})},false,()=>true);service.discard(token);return {ms:performance.now()-at,selectedBodyReads:uxIO.pluginRead-reads}})()");
    assert(res.organization.selectedBodyReads<32);assert.equal(count(),0);
    report.scale = res;
  } else if (phase === "faults") {
    const runFault = async (where) => {
      await wait("!!iq.inventory.rows.get(" + q(idea) + ")?.metadata", main);
      const n = count();
      await ev(
        "(async()=>{const owner=iq,r=await owner.prepare([" +
          q(idea) +
          "]);const s=owner.pending.items[0].session;if(" +
          q(where) +
          "==='before-intent')s.cancel();if(" +
          q(where) +
          "==='after-intent')s.send=async()=>{throw Error('interrupted')};if(" +
          q(where) +
          "==='after-transport'){const put=owner.store.put.bind(owner.store);owner.store.put=async(...a)=>{if(a[2]?.attempts.at(-1)?.phase==='result')throw Error('interrupted');return put(...a)}}if(" +
          q(where) +
          "==='after-result')owner.resolveAndSave=async()=>{throw Error('interrupted')};try{await owner.run(r,true)}catch{} })()",
      );
      await restart();
      assert.equal(
        count(),
        n + (["after-transport", "after-result"].includes(where) ? 1 : 0),
      );
    };
    await runFault("before-intent");
    await check(
      "Before intent remains new",
      "iq.status(" + q(idea) + ')==="new"',
    );
    await runFault("after-intent");
    await check(
      "Pre-transport failure is retained as not sent",
      "iq.status(" + q(idea) + ')==="not-sent"',
    );
    await select(idea);
    await picture("not-sent");
    await runFault("after-transport");
    await check(
      "No retained response after delivery, no automatic retry",
      "iq.status(" + q(idea) + ')==="unknown-dispatch"',
    );
    await select(idea);
    await picture("unknown");
    await click("analyze");
    await vis("send");
    await picture("retry-consent");
    await ev(
      "document.querySelector('.veynrel-inbox-dialog input:not([data-inbox])').click();void 0",
    );
    await check(
      "Sending approval alone cannot authorize a repeated charge",
      "document.querySelector('[data-inbox=send]').disabled",
    );
    await click("cancel");
    await select(idea);
    await click("analyze");
    await vis("send");
    const prior = count();
    await ev(
      "for(const e of document.querySelectorAll('.veynrel-inbox-dialog input')) e.click();document.querySelector('[data-inbox=send]').click();void 0",
    );
    await ready(idea);
    assert.equal(count(), prior + 1);
    await runFault("after-result");
    await recheck(idea);
    await check(
      "Acknowledged retained response recovered before UI",
      "iq.status(" + q(idea) + ')==="ready"',
    );
    const control = ["records", "alternate"]
        .map((n) => pluginDir + "/inbox/" + n)
        .find((p) => fs.existsSync(p)),
      old = fs.readFileSync(control);
    fs.writeFileSync(control, Buffer.concat([old, Buffer.from("x")]));
    await restart();
    await check("Corrupt store fails closed", "iq.state==='storage-error'");
    await picture("corrupt");
    assert.equal(fs.readFileSync(control).at(-1), 120);
    fs.writeFileSync(control, old);
  } else if (phase === "manual" || phase === "minimal") {
    await manual(idea, "idea", "Atlas", "Ручная проверка");
    await picture("manual");
    assert.equal(count(), 0);
    await restart();
    const p = await recheck(idea);
    assert.equal(p.origin, "manual");
    assert.equal(p.route.folder, cases[0].expected_folder);
    await select(idea);
    await click("preview");
    await wait("!!iv.proposal&&!iv.working", main);
    await picture("ready");
    await ev("app.changeTheme('moonstone');void 0");
    await picture("light");
    await ev("window.electronWindow.setContentSize(390,800);void 0");
    await wait("innerWidth===390", main);
    await picture("narrow-detail");
    await click("list");
    await picture("narrow-list");
    await check(
      "Back restores keyboard focus to the selected source",
      "document.activeElement?.dataset.path===" + q(idea),
    );
    await main.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await check(
      "Reduced-motion media condition active",
      "matchMedia('(prefers-reduced-motion: reduce)').matches",
    );
    await select(idea);
    await click("analyze");
    await vis("send");
    await picture("narrow-consent");
    await key("Escape", "Escape", 27);
    assert.equal(count(), 0);
    await check(
      "No horizontal overflow at 390px",
      "iv.element.scrollWidth<=iv.element.clientWidth+1",
    );
  } else if (
    ["edges", "semantic", "gates", "rules", "lifecycle", "keyboard"].includes(phase)
  ) {
    await (
      await import("./inbox-probes.mjs")
    ).probeInbox({
      phase,
      ev,
      wait,
      pass: check,
      picture,
      analyze,
      manual,
      click,
      select,
      restart,
      count,
      paths,
      cases,
      requests,
      providerUrl,
      main,
      vault,
      pluginDir,
      ready,
      pendingReply,
      recheck,
    });
  } else if (phase.startsWith("upgrade")) {
    await wait("iq.paths().length===14", main);
    await check(
      "Upgraded plugin opens the registered folder",
      "iq.inventory.folder==='00_Входящие'&&iq.paths().length===14",
    );
    assert(report.upgrade.retained["data.json"]);
    if(phase==="upgrade-r093"){assert.equal(await ev("iq.store.records.get('00_Входящие/Telegram/Идея для Atlas.md')?.fields.title"),"Upgrade fixture");assert(Object.keys(report.upgrade.retained).some(k=>k.includes("inbox")));}
    await picture("after-upgrade");
  }
  report.inboxRequests = {
    chat: count(),
    embedding: requests.filter((r) => r.path.includes("embed")).length,
  };
  report.markdownWrites =
    (await ev("uxIO.pluginWrite")) +
    (report.inboxWriteCounts ?? []).reduce((a, b) => a + b, 0);
  assert.equal(report.markdownWrites, 0);
  assert.equal(sha(fs.readFileSync(binary)), initial);
  assert(
    !requests.some(
      (r) => !["/api/embed", "/v1/chat/completions"].includes(r.path),
    ),
  );
  report.attachmentSha256 = initial;
  report.checks.push(
    "Original binary attachment byte-identical; requests limited to synthetic loopback",
  );
}
