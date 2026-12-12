import assert from "node:assert/strict";
export async function runPortrait({
  main,
  wait,
  pass,
  shot,
  focus,
  key,
  phase,
  report,
  pause,
  providerUrl,
  stopVideo,
  connection,
  endpoint
}) {
  const ev = (expression) =>
      main.ev(
        expression.includes("await ") && !expression.startsWith("(async") ? "(async()=>{" + expression + "})()" : expression
      ),
    selector = (id) => '[data-health-action="' + id + '"]';
  const click = async (id) => {
    const css = selector(id);
    await wait("!!document.querySelector(" + JSON.stringify(css) + ")");
    await ev("document.querySelector(" + JSON.stringify(css) + ").click();void 0");
    if (phase === "full") await pause(320);
  };
  const action = (name) => click("portrait-" + name);
  const state = (name) => wait("hv.portrait?.element.dataset.state===" + JSON.stringify(name));
  const scan = async (expected = "ready") => {
    await action("scan");
    await state(expected);
  };
  // Host indexing precedes the timed R07 scan. Record readiness separately on large vaults.
  const indexingStart = Date.now();
  while (!(await ev("app.vault.getMarkdownFiles().every(f=>!!app.metadataCache.getFileCache(f))"))) {
    assert(Date.now() - indexingStart < 120000, "Host metadata unavailable before scan");
    await pause(300);
  }
  report.metadataWaitMs = Date.now() - indexingStart;
  await ev(
    "app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();window.electronWindow.setContentSize(1360,950);app.changeTheme('obsidian');void 0"
  );
  await focus();
  await wait("innerWidth===1360");
  await ev("window.portraitCmd=()=>app.commands.executeCommandById('ai-knowledge-hub:veynrel-open-portrait');void 0");
  if (/^\d+$/.test(phase)) {
    await ev("portraitCmd();void 0");
    await state("idle");
    const sample = async (label, expectedReads) => {
      const measured = await ev(
        "(async()=>{const el=hv.portrait.element,reads=uxIO.pluginRead,start=performance.now();let last=start,gap=0,heap=performance.memory.usedJSHeapSize;const timer=setInterval(()=>{const n=performance.now();gap=Math.max(gap,n-last);last=n;heap=Math.max(heap,performance.memory.usedJSHeapSize)},8);el.querySelector('[data-health-action=portrait-scan]').click();const indicator=await new Promise(r=>requestAnimationFrame(()=>r(performance.now()-start)));while(el.dataset.state==='scanning')await new Promise(r=>setTimeout(r,8));clearInterval(timer);return {indicatorMs:indicator,wallMs:performance.now()-start,maxTickGapMs:Math.max(gap,performance.now()-last),sampledPeakHeapBytes:Math.max(heap,performance.memory.usedJSHeapSize),dom:el.querySelectorAll('*').length,reads:uxIO.pluginRead-reads,files:hv.portrait.snapshot.files.size,words:hv.portrait.snapshot.total,state:el.dataset.state}})()"
      );
      (report.performance ??= {})[label] = measured;
      assert.equal(measured.reads, expectedReads);
      assert.equal(measured.files, Number(phase));
      assert.equal(measured.state, "ready");
      assert(measured.dom < 500);
      assert(measured.indicatorMs < 200, "first indicator <200ms");
      return measured;
    };
    const cold = await sample("cold", Number(phase));
    await sample("warm", 0);
    await ev(
      "window.originalSource=await app.vault.read(app.vault.getFileByPath('Source.md'));await app.vault.modify(app.vault.getFileByPath('Source.md'),originalSource+'\\nIncremental check.');void 0"
    );
    await state("stale");
    await pause(350);
    const changed = await sample("changed", 1);
    assert.equal(changed.words, cold.words + 2);
    await ev("await app.vault.modify(app.vault.getFileByPath('Source.md'),originalSource);void 0");
    await state("stale");
    report.performance.cancelMs = await ev(
      "{const el=hv.portrait.element;el.querySelector('[data-health-action=portrait-scan]').click();const t=performance.now();el.querySelector('[data-health-action=portrait-cancel]').click();performance.now()-t}"
    );
    await state("cancelled");
    await shot("performance-" + phase);
    report.checks.push("Native cold, warm, changed-file and cancellation measurements");
    return;
  }
  if (phase === "edges") {
    await ev("portraitCmd();void 0");
    await state("idle");
    await scan();
    await pass(
      "Service markers, reports and configured templates excluded",
      "hv.portrait.snapshot.excluded===3&&hv.portrait.snapshot.total===3&&hv.portrait.snapshot.distinct===1"
    );
    await ev("window.electronWindow.setContentSize(390,950);void 0");
    await wait("innerWidth===390");
    await pass(
      "One long token wraps within its cloud",
      "(()=>{const c=document.querySelector('.veynrel-portrait-cloud'),b=c.querySelector('button');return c.children.length===1&&b.scrollWidth<=b.clientWidth+1&&c.scrollWidth<=c.clientWidth+1&&hv.contentEl.scrollWidth<=hv.contentEl.clientWidth+1})()"
    );
    await shot("long-singleton-390");
    await action("stats");
    await ev(
      "window.realMeta=app.metadataCache.getFileCache.bind(app.metadataCache);app.metadataCache.getFileCache=f=>f.path==='Source.md'?null:realMeta(f);void 0"
    );
    await scan("partial");
    await pass(
      "Missing metadata stays unknown",
      "hv.portrait.snapshot.unknown===1&&hv.portrait.snapshot.total===0&&hv.portrait.snapshot.eligible===0"
    );
    return;
  }
  if (["fresh", "upgrade", "theme", "lifecycle"].includes(phase)) {
    await ev("portraitCmd();void 0");
    await state("idle");
    await scan();
    await pass("Candidate analyzes locally with no configured key", "!plugin.settings.apiKey&&hv.portrait.snapshot.total>0");
    await shot(phase + "-summary");
    if (phase === "lifecycle") {
      const pick = async (folder) => {
        await action("scope");
        await main.send("Input.insertText", { text: folder });
        await key("Enter", "Enter", 13, "\r");
        await state("idle");
      };
      await pick("Control");
      await action("filters");
      await ev("document.querySelector('.veynrel-portrait input[type=checkbox]').click();void 0");
      await action("filters");
      await ev(
        "window.source=hv.portrait.source;window.realRead=source.read.bind(source);source.read=file=>new Promise(r=>window.releaseRead=()=>r(realRead(file)));void 0"
      );
      await action("scan");
      await wait('typeof releaseRead==="function"');
      await pick("Архив");
      await pick("Control");
      await ev("source.read=realRead;releaseRead();void 0");
      await pause(100);
      await state("idle");
      await scan();
      await pass(
        "Late A generation did not publish over the later A selection",
        "hv.portrait.snapshot.options.folder==='Control'&&hv.portrait.snapshot.options.quotes"
      );
      const adds = await ev("uxIO.pluginRead");
      await ev("app.vault.rename(app.vault.getFileByPath('Control/B.md'),'Control/Renamed.md')");
      await state("stale");
      await pause(300);
      await scan();
      assert.equal((await ev("uxIO.pluginRead")) - adds, 1);
      await pass(
        "Rename removes the old contribution and revalidates one file",
        "hv.portrait.snapshot.files.has('Control/Renamed.md')&&!hv.portrait.snapshot.files.has('Control/B.md')"
      );
      await ev(
        "window.removed=await app.vault.read(app.vault.getFileByPath('Control/C.md'));await app.vault.delete(app.vault.getFileByPath('Control/C.md'));void 0"
      );
      await state("stale");
      await pause(300);
      const beforeDelete = await ev("uxIO.pluginRead");
      await scan();
      assert.equal(await ev("uxIO.pluginRead"), beforeDelete);
      await pass(
        "Delete removes contribution without opening remaining sources",
        "!hv.portrait.snapshot.files.has('Control/C.md')"
      );
      await ev(
        "await app.vault.create('Control/C.md',removed);await app.vault.rename(app.vault.getFileByPath('Control/Renamed.md'),'Control/B.md');void 0"
      );
      await pause(300);
      await ev(
        "window.owner=hv.portrait;window.shared=hv.topology;owner.element.querySelector('[data-health-action=portrait-scan]').click();app.plugins.disablePlugin('ai-knowledge-hub')"
      );
      await wait("owner.disposed&&!app.plugins.plugins['ai-knowledge-hub']");
      report.checks.push("Plugin disable releases the scanning view");
    }
    assert.equal(await ev("uxIO.pluginWrite"), 0);
    assert.equal(report.externalRequests.length, 0);
    return;
  }
  if (phase === "families") {
    await ev(
      "plugin.getSemanticSettingsPort().update({...plugin.settings.semantic,enabled:true,embeddingProvider:'ollama',embeddingModel:'overview-synthetic',embeddingBaseUrl:" +
        JSON.stringify(providerUrl) +
        "})"
    );
    await ev("plugin.getSemanticController().refreshSemanticStatus()");
    await click("overview-semantic");
    await click("semantic-mode-families");
    await click("semantic-compute");
    await wait("!hv.scenario.data.semantic.getSnapshot().busy");
    report.familySource = await ev(
      "(()=>{const s=hv.scenario.data.semantic.getSnapshot();return {state:s.state,mapped:s.map?.nodes.length,sample:s.map?.nodes.slice(0,4).map(n=>({path:n.path,neighbors:n.neighbors}))}})()"
    );
    await wait("!!document.querySelector('[data-health-action=semantic-family-0]')");
    await ev("portraitCmd();void 0");
    await state("idle");
    await scan();
    await action("topics");
    await pass(
      "Existing family members projected into analyzed paths",
      "!!document.querySelector('[data-group=families] .veynrel-portrait-group button')"
    );
    await shot("topics-ready");
    await ev("document.querySelector('[data-group=families] button').click();void 0");
    await pass(
      "Members are existing analyzed source paths",
      "hv.portrait.detail.paths.length>0&&hv.portrait.detail.paths.every(path=>hv.portrait.snapshot.files.has(path))"
    );
    await shot("family-members");
    return;
  }
  const setLang = async (lang) => {
    await ev("app.setting.open();app.setting.openTabById('ai-knowledge-hub');void 0");
    await ev(
      "{const s=[...app.setting.modalEl.querySelectorAll('select')].find(e=>[...e.options].some(o=>o.value==='ru'));s.value=" +
        JSON.stringify(lang) +
        ";s.dispatchEvent(new Event('change'));}void 0"
    );
    await ev("plugin.settingsSave");
    await ev("app.setting.close();hv.render();void 0");
  };
  await setLang("ru");
  await shot("overview");
  const initial = await ev("uxIO.pluginRead");
  await click("overview-tools");
  await shot("ring");
  await ev("document.querySelector('[data-tool-segment=tools-portrait]').focus();void 0");
  await shot("ring-portrait");
  await key("Enter", "Enter", 13, "\r");
  await click("tool-open-selected");
  await wait("!!document.querySelector('.modal-container .modal')");
  await shot("ring-explanation", main, true);
  await pause(1000);
  await key("Escape", "Escape", 27);
  await click("tool-chooser");
  await wait("!!document.querySelector('.prompt-input')");
  await main.send("Input.insertText", { text: "Портрет хранилища" });
  await key("Enter", "Enter", 13, "\r");
  await wait("!!document.querySelector('.veynrel-tool-explanation')");
  await ev("document.querySelector('.veynrel-tool-explanation button.mod-cta').click();void 0");
  await state("idle");
  await shot("first-use");
  await pause(1000);
  assert.equal(await ev("uxIO.pluginRead"), initial);
  await scan();
  const headerClear = () => pass("Settings and Refresh have separate hit targets",
    "(()=>{const a=hv.contentEl.querySelector('.veynrel-topbar summary').getBoundingClientRect(),b=hv.contentEl.querySelector('[data-health-action=portrait-scan]').getBoundingClientRect();return a.bottom<=b.top||b.bottom<=a.top||a.right<=b.left||b.right<=a.left})()");
  await headerClear();
  await shot("summary-dark");
  await ev("hv.contentEl.scrollTop=hv.contentEl.scrollHeight;void 0");
  await shot("summary-lower");
  await ev("hv.contentEl.scrollTop=0;void 0");
  await pass(
    "Cloud labels fit without intersections",
    "(()=>{const cloud=document.querySelector('.veynrel-portrait-cloud'),rects=[...cloud.children].map(b=>b.getBoundingClientRect());return rects.every((a,i)=>a.width>0&&rects.slice(i+1).every(b=>a.right<=b.left+.5||b.right<=a.left+.5||a.bottom<=b.top+.5||b.bottom<=a.top+.5))})()"
  );
  await action("sort-docs");
  await shot("summary-document-count");
  await action("sort-count");
  await action("cloud-0");
  await wait("!!document.querySelector('[data-health-action=portrait-open-0]')");
  await shot("word-context");
  await pause(1000);
  const term = await ev("hv.portrait.detail.key");
  await action("open-0");
  await wait("app.workspace.activeLeaf.view.getViewType()==='markdown'&&!!app.workspace.activeEditor?.editor?.getSelection()");
  assert.equal((await ev("app.workspace.activeEditor.editor.getSelection()")).toLowerCase().normalize("NFC"), term);
  await shot("verified-source", main, true);
  await pause(1000);
  const tab = await ev("(()=>{const r=hv.leaf.tabHeaderEl.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
  for (const type of ["mousePressed", "mouseReleased"])
    await main.send("Input.dispatchMouseEvent", { type, ...tab, button: "left", clickCount: 1 });
  await wait("app.workspace.activeLeaf===hv.leaf");
  await action("back");
  await action("filters");
  await shot("filters");
  await pause(1000);
  await action("filters");
  await action("phrases");
  await shot("phrases");
  await action("phrases-row-0");
  await wait("!!document.querySelector('[data-health-action=portrait-open-0]')");
  await shot("phrase-context");
  await pause(1000);
  await action("back");
  await action("topics");
  await shot("topics-no-index");
  await ev("document.querySelector('[data-group=tags] button').click();void 0");
  await shot("topic-members");
  await pause(1000);
  await action("back");
  await stopVideo();
  const reads = await ev("uxIO.pluginRead");
  await action("stats");
  await shot("statistics");
  await action("words");
  await shot("words-list");
  await action("summary");
  await ev("app.changeTheme('moonstone');void 0");
  await shot("summary-light");
  await ev("window.electronWindow.setContentSize(390,950);void 0");
  await wait("innerWidth===390");
  await main.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await pass(
    "390px portrait has no horizontal overflow, reduced motion active",
    "hv.contentEl.scrollWidth<=hv.contentEl.clientWidth+1&&matchMedia('(prefers-reduced-motion:reduce)').matches"
  );
  await headerClear();
  await shot("summary-390");
  await ev("document.querySelector('.veynrel-portrait-cloud').scrollIntoView({block:'center'});void 0");
  await shot("cloud-390");
  await ev("hv.contentEl.scrollTop=0;void 0");
  assert.equal(await ev("uxIO.pluginRead"), reads);
  await action("cloud-0");
  await wait("!!document.querySelector('.veynrel-portrait mark')");
  await shot("word-context-390");
  await action("back");
  await action("words");
  await action("sort-docs");
  await action("next");
  await ev(
    "document.querySelector('[data-health-action=portrait-words-row-2]').focus();window.originScroll=hv.contentEl.scrollTop;void 0"
  );
  await key("Enter", "Enter", 13, "\r");
  await wait("!!document.querySelector('.veynrel-portrait mark')");
  await action("back");
  await pass(
    "Context Back restores list page, metric, focus and scroll",
    "hv.portrait.page===1&&hv.portrait.metric==='docs'&&document.activeElement.dataset.healthAction==='portrait-words-row-2'&&Math.abs(hv.contentEl.scrollTop-originScroll)<2"
  );

  await action("phrases");
  await action("phrases-row-0");
  await wait("!!document.querySelector('.veynrel-portrait mark')");
  await shot("phrase-390");
  await action("back");
  await ev("window.electronWindow.setContentSize(1360,950);void 0");
  await wait("innerWidth===1360");
  await setLang("en");
  await action("summary");
  await shot("summary-en-light");
  // An actual disk revision invalidates a displayed passage; the fixture edit is restored separately.
  await action("cloud-0");
  await wait("!!document.querySelector('.veynrel-portrait mark')");
  await ev(
    "window.editPath=document.querySelector('.veynrel-portrait-context strong').textContent.split(' · ')[0];window.file=app.vault.getFileByPath(editPath);window.oldText=await app.vault.read(file);await app.vault.modify(file,'Changed synthetic source');void 0"
  );
  await state("stale");
  await wait("!document.querySelector('.veynrel-portrait-context [data-health-action=portrait-open-0]')");
  await shot("stale-context");
  await action("back");
  await shot("stale");
  await ev("await app.vault.modify(file,oldText);void 0");
  await pause(450);
  await action("scope");
  await main.send("Input.insertText", { text: "Control" });
  await key("Enter", "Enter", 13, "\r");
  await state("idle");
  await action("filters");
  await ev(
    "{const e=document.querySelector('.veynrel-portrait textarea');e.value='Control/Шаблоны';e.dispatchEvent(new Event('change'));}void 0"
  );
  await action("filters");
  await scan();
  await pass(
    "Manual corpus in native Obsidian gives 18 tokens, 8 forms, three analyzed files and one excluded",
    "hv.portrait.snapshot.total===18&&hv.portrait.snapshot.distinct===8&&hv.portrait.snapshot.excluded===1&&hv.portrait.snapshot.files.size===3"
  );
  await shot("known-corpus");
  // Force real vault.read rejections only in the disposable synthetic host.
  await ev(
    "window.originalRead=app.vault.read.bind(app.vault);window.badMode='one';app.vault.read=f=>f.path.startsWith('Control/')&&(badMode==='all'||f.path==='Control/A.md')?Promise.reject(Error('synthetic IO failure')):originalRead(f);void 0"
  );
  await action("tools");
  await ev("portraitCmd();void 0");
  await state("idle");
  await scan("partial");
  await shot("partial");
  await action("coverage");
  await shot("coverage", main, true);
  await action("close");
  await action("scope");
  await main.send("Input.insertText", { text: "Control" });
  await key("Enter", "Enter", 13, "\r");
  await state("idle");
  await ev("badMode='all';void 0");
  await action("filters");
  await ev("{const e=document.querySelector('.veynrel-portrait input[type=checkbox]');e.click();}void 0");
  await action("filters");
  await scan("error");
  await shot("read-error");
  await ev("app.vault.read=originalRead;void 0");
  await ev(
    "hv.portrait.element.querySelector('[data-health-action=portrait-scan]').click();hv.portrait.element.querySelector('[data-health-action=portrait-cancel]').click();void 0"
  );
  await state("cancelled");
  await shot("cancelled");
  await action("filters");
  await ev(
    "{const e=document.querySelector('.veynrel-portrait input:not([type=checkbox])');e.value='unmatched';e.dispatchEvent(new Event('change'));}void 0"
  );
  await action("filters");
  await scan();
  await shot("empty");
  await pass(
    "Explicit empty scope has zero eligible files and no fabricated words",
    "hv.portrait.snapshot.files.size===0&&hv.portrait.snapshot.total===0"
  );
  await ev(
    "window.split=app.workspace.getLeaf('split');await split.setViewState({type:'veynrel-health',active:true});split.view.openPortrait();void 0"
  );
  await pass("Independent split starts idle", "split.view.portrait.phase==='idle'&&hv.portrait.phase==='ready'");
  await shot("split", main, true);
  await ev(
    "split.view.portrait.element.querySelector('[data-health-action=portrait-scan]').click();window.detached=split.view.portrait;split.detach();void 0"
  );
  await wait("detached.disposed&&!detached.snapshot");
  await ev(
    "window.popLeaf=app.workspace.getLeaf('window');await popLeaf.setViewState({type:'veynrel-health',active:true});popLeaf.view.openPortrait();void 0"
  );
  await wait("popLeaf.view.contentEl.ownerDocument!==document");
  const target = (await (await fetch(endpoint + "/json/list")).json()).find((t) => t.type === "page" && t.id !== main.id);
  const pop = await connection(target);
  await focus(pop);
  await pass("Popout has its own first-use route", "!!document.querySelector('.veynrel-portrait[data-state=idle]')", pop);
  await shot("popout", pop, true);
  await ev("popLeaf.detach();void 0");
  await focus();
  report.io = await ev("({...uxIO})");
  assert.equal(report.io.pluginWrite, 0);
  assert.equal(report.externalRequests.length, 0);
  report.checks.push(
    "Zero plugin Markdown writes and external network requests",
    "Real editor selected the exact clicked term",
    "Presentation controls read zero Markdown files",
    "Popover, ring and chooser performed zero Markdown reads"
  );
}
