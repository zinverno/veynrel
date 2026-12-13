import assert from "node:assert/strict";
import fs from "node:fs";
export async function runOrganization({
  main,
  wait,
  pass,
  shot,
  phase,
  report,
  vault,
  key,
  focus,
  endpoint,
  connection,
  pause,
}) {
  const ev = (s) => main.ev(s),
    q = JSON.stringify,
    action = (k) => '[data-or-action="' + k + '"]',
    field = (k) => '[data-or-field="' + k + '"]';
  const visible = (s) => wait("!!document.querySelector(" + q(s) + ")");
  async function click(s) {
    await visible(s);
    await ev("document.querySelector(" + q(s) + ").click();void 0");
  }
  const go = (k) => click(action(k)),
    picture = (name) => shot(name, main, true);
  async function set(k, value) {
    const s = field(k);
    await visible(s);
    await ev(
      "(()=>{const e=document.querySelector(" +
        q(s) +
        ");e.value=" +
        q(value) +
        ';e.dispatchEvent(new Event(e.tagName==="SELECT"?"change":"input",{bubbles:true}));})()',
    );
  }
  const reg = "plugin.getOrganizationRegistry()",
    dir = "Служебное/",
    legacy = dir + "Правила v1.md",
    current = dir + "organization-v2.md",
    conflict = dir + "organization-conflict.md";
  async function inspect(path) {
    await go("source");
    await set("source-path", path);
    await go("inspect");
  }
  async function confirm() {
    await click(".or-body input[type=checkbox]");
    await go("confirm");
  }
  async function connect(path) {
    const before = fs.readFileSync(vault + "/" + path);
    await inspect(path);
    await confirm();
    await wait(reg + ".path===" + q(path) + " && !!" + reg + ".definitions");
    assert.deepEqual(before, fs.readFileSync(vault + "/" + path));
  }
  await ev(
    "app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();app.changeTheme('obsidian');void 0",
  );
  await pause(200);
  await picture("first-open");
  if (["1000", "5000", "10000"].includes(phase)) {
    await go("discover");
    await go("cancel");
    await wait(
      "document.querySelector('.or-body').textContent.includes('stopped')",
    );
    await go("overview");
    await ev(
      "window.orStart=performance.now();window.orHeap=performance.memory.usedJSHeapSize;window.orLast=orStart;window.orGap=0;window.orRead=uxIO.pluginRead;window.orWrite=uxIO.pluginWrite;window.orLists=orEnum;window.orTimer=setInterval(()=>{let n=performance.now();orGap=Math.max(orGap,n-orLast);orLast=n},8);void 0",
    );
    await go("discover");
    await visible(action("proposals"));
    report.scale = await ev(
      "clearInterval(orTimer);({elapsedMs:performance.now()-orStart,heapDelta:performance.memory.usedJSHeapSize-orHeap,maxGapMs:orGap,enumerations:orEnum-orLists,reads:uxIO.pluginRead-orRead,writes:uxIO.pluginWrite-orWrite,coverage:document.querySelector('.or-body p').textContent})",
    );
    assert.equal(report.scale.enumerations, 1);
    assert.equal(report.scale.reads, 0);
    assert.equal(report.scale.writes, 0);
    assert(report.scale.coverage.includes(phase + " / " + phase));
    report.checks.push(
      "Bounded discovery, cancelled first scan, metadata-only final inventory",
    );
    return;
  }
  if (phase === "empty") {
    await go("discover");
    await visible(action("proposals"));
    await pass(
      "Empty inventory and zero candidates",
      "document.querySelector('.or-body').textContent.includes('0 / 0')&&!document.querySelector('[data-or-action=candidate]')",
    );
    await go("proposals");
    await go("draft");
    await picture("empty-draft");
    await pass(
      "Optional blank starter is unbound",
      reg + ".path===null && originalList().length===0",
    );
    return;
  }
  if (phase.startsWith("upgrade")) {
    await connect(legacy);
    await pass(
      "Real pre-migration v1 profile and original tags",
      reg + ".definitions.version===1 && " + reg + ".definitions.tags.length>0",
    );
    await picture("legacy-after-upgrade");
    return;
  }
  if (phase === "authoring") {
    const plain = dir + "Организация.md",
      original = fs.readFileSync(vault + "/" + plain);
    await inspect(plain);
    await picture("map-plain-document");
    await set("quote", "Теорию храню");
    await go("map");
    await go("draft");
    const dest = dir + "Новые правила.md";
    await set("new-path", dest);
    await go("types");
    await set("new-id", "theory");
    await set("new-label", "Теория");
    await go("add-type");
    await go("review-edit");
    await go("add");
    await set("id", "theories");
    await set("folder", "04_Знания/Понятия");
    await go("review-edit");
    await go("review-create");
    await visible(action("confirm"));
    assert(!fs.existsSync(vault + "/" + dest));
    await picture("preview-new-markdown");
    await confirm();
    await wait(reg + ".path===" + q(dest) + " && !!" + reg + ".definitions");
    assert.deepEqual(fs.readFileSync(vault + "/" + plain), original);
    await go("test");
    await set("title", "Трактат");
    await go("calculate");
    await visible("[data-or-status=resolved]");
    await picture("created-rule-test");
    await go("routes");
    await go("edit");
    await set("project", "Atlas");
    await go("review-edit");
    await click("[data-registry=confirm]");
    await visible("[data-registry=history]");
    await key("Escape", "Escape", 27);
    await wait("!document.querySelector('.modal')");
    await go("routes");
    await go("edit");
    await go("delete-rule");
    await click("[data-registry=confirm]");
    await visible("[data-registry=history]");
    await key("Escape", "Escape", 27);
    await wait("!document.querySelector('.modal')");
    await pass(
      "Edit and remove an active stable rule through guarded Review",
      reg + ".definitions.routing.rules.length===0",
    );
    await go("source");
    await go("discover");
    await go("proposals");
    await click(".or-body label input[type=checkbox]");
    await go("draft");
    await pass(
      "Only the selected observation enters the unsaved draft",
      "document.querySelectorAll('.or-row').length===1 && " +
        reg +
        ".definitions.routing.rules.length===0",
    );
    await picture("selected-observation");
    report.checks.push(
      "Plain excerpt remains byte-exact; manually mapped new type and route are active only after confirmation",
    );
    return;
  }
  if (phase === "guards") {
    await connect(current);
    await ev("hv.navigate({page:'tools'});void 0");
    await visible("[data-tool-segment=tool-openTagTaxonomy]");
    await ev(
      "document.querySelector('[data-tool-segment=tool-openTagTaxonomy]').focus();void 0",
    );
    await key("Enter", "Enter", 13, "\r");
    await click("[data-health-action=tool-open-selected]");
    await click("[data-health-action=tool-info-open]");
    await visible(".or-body");
    await ev("hv.navigate({page:'tools'});void 0");
    await click("[data-health-action=tool-chooser]");
    await visible(".prompt-input");
    await ev(
      "(()=>{const e=document.querySelector('.prompt-input');e.value='Vault rules';e.dispatchEvent(new Event('input',{bubbles:true}))})()",
    );
    await wait(
      "[...document.querySelectorAll('.suggestion-item')].some(e=>e.textContent.includes('Vault rules'))",
    );
    await key("Enter", "Enter", 13, "\r");
    await click("[data-health-action=tool-info-open]");
    await visible(".or-body");
    await go("tags");
    await go("taxonomy");
    await visible(".ai-taxonomy");
    await picture("legacy-taxonomy");
    await key("Escape", "Escape", 27);
    await wait("!document.querySelector('.modal')");
    await go("test");
    await set("type", "idea");
    await set("title", "Scope check");
    await go("calculate");
    await visible("[data-or-status=resolved]");
    await ev(
      "(async()=>{const f=await app.vault.create('03_Проекты/Идеи/Scope check.md','Synthetic collision');while(!app.metadataCache.getFileCache(f))await new Promise(r=>setTimeout(r,20));await app.vault.delete(f)})()",
    );
    await pass(
      "Creating then deleting the candidate invalidates the displayed result",
      "!document.querySelector('[data-or-status]')",
    );
    const tests = await ev(
      "(async()=>{const r=plugin.getOrganizationRegistry(),signal=new AbortController().signal,x=" +
        q(current) +
        ",original=await app.vault.read(app.vault.getFileByPath(x)), file=await app.vault.create('Unmarked rules.md',original.slice(original.indexOf('# Правила'))), path=file.path;await r.confirm(await r.prepare('connect',path),signal);const pinned=await r.prepare('connect',x);await r.confirm(await r.prepare('connect',x),signal);await r.confirm(await r.prepare('connect',path),signal);let aba=false;try{await r.confirm(pinned,signal)}catch{aba=true}const moved='Moved rules.md';await app.fileManager.renameFile(file,moved);await plugin.settingsSave;const stale=(await r.resolve({typeId:'idea',title:'A'})).status;const retired=plugin.settings.organizationAudit.retiredPaths.includes(moved);const copy=await app.vault.create(path,original);const stillStale=(await r.resolve({typeId:'idea',title:'A'})).status;await r.load(signal);const leaf=app.workspace.getLeaf('split');await leaf.openFile(copy,{state:{mode:'source'}});leaf.view.editor.setValue(original+'unsaved draft');const dirty=(await r.resolve({typeId:'idea',title:'A'})).status;leaf.view.editor.setValue(original);await leaf.view.save();leaf.detach();return {aba,stale,retired,stillStale,dirty}})()",
    );
    assert.deepEqual(tests, {
      aba: true,
      stale: "stale",
      retired: true,
      stillStale: "stale",
      dirty: "stale",
    });
    report.guards = tests;
    await ev("hv.navigate({page:'home'});void 0");
    await wait(
      "hv.areaIndex?.snapshot.paths.includes('Служебное/Обычная заметка.md')",
    );
    await pass(
      "Scope masks original, relocated and marked service documents and preserves ordinary sibling and Inbox",
      "!hv.areaIndex.snapshot.paths.some(p=>['Moved rules.md','Unmarked rules.md'," +
        q(current) +
        "].includes(p)) && hv.areaIndex.snapshot.paths.includes('00_Входящие/Сообщение.md')",
    );
    await ev("hv.openRules();void 0");
    await visible(".or-body");
    await connect(current);
    const faults = await ev(
      "(async()=>{const r=plugin.getOrganizationRegistry(),signal=new AbortController().signal,x=" +
        q(current) +
        ",doc=await app.vault.read(app.vault.getFileByPath(x)),target='Recover rules.md';const create=await r.prepare('create',target,doc);await r.confirm(create,signal);const review=await r.prepare('connect',target);const save=r.preferences.save;r.preferences.save=async()=>{throw Error('synthetic disk failure')};let failed=false;try{await r.confirm(review,signal)}catch{failed=true}finally{r.preferences.save=save}const retained=(r.path===x && await app.vault.read(app.vault.getFileByPath(target))===doc);let collision=false;try{await r.prepare('create',target,doc)}catch{collision=true}await r.confirm(await r.prepare('connect',target),signal);return {failed,retained,collision,restored:r.path===target}})()",
    );
    assert.deepEqual(faults, {
      failed: true,
      retained: true,
      collision: true,
      restored: true,
    });
    report.storageFault = faults;
    report.checks.push(
      "Single guarded owner survives stale authority, cross-window dirty buffer, failed bind and retry",
    );
    return;
  }
  if (phase === "access") {
    await connect(current);
    await go("routes");
    await picture("minimal-routes-en");
    await go("edit");
    await picture("minimal-editor-en");
    await ev(
      "app.setting.open();app.setting.openTabById('ai-knowledge-hub');void 0",
    );
    await ev(
      "{const el=[...app.setting.modalEl.querySelectorAll('select')].find(e=>[...e.options].some(o=>o.value==='ru'));el.value='ru';el.dispatchEvent(new Event('change'));}void 0",
    );
    await ev("plugin.settingsSave");
    await ev("app.setting.close();hv.openRules();void 0");
    await go("overview");
    await main.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await ev(
      "app.changeTheme('moonstone');window.electronWindow.setContentSize(390,800);void 0",
    );
    await wait(
      "innerWidth===390 && document.body.classList.contains('theme-light')",
    );
    await go("test");
    await picture("ru-light-390");
    await pass(
      "Russian, light, reduced motion and fit at 390px",
      "document.querySelector('.or-bar').textContent.includes('Правила')&&matchMedia('(prefers-reduced-motion: reduce)').matches&&document.querySelector('.or-body').scrollWidth<=document.querySelector('.or-body').clientWidth+1",
    );
    await ev("document.querySelector('[data-or-field=title]').focus();void 0");
    await key("Tab", "Tab", 9);
    await pass(
      "Keyboard focus reaches calculate",
      "document.activeElement.dataset.orAction==='calculate'",
    );
    await ev("window.electronWindow.setContentSize(1280,900);void 0");
    for (const mode of ["split", "window"]) {
      await ev(
        "(async()=>{window.orLeaf=app.workspace.getLeaf(" +
          q(mode) +
          ");await orLeaf.setViewState({type:'veynrel-health',active:true});orLeaf.view.openRules()})()",
      );
      await wait("!!orLeaf.view.contentEl.querySelector('.or-body')");
      await pass(
        mode + " has its own mounted rules view",
        "orLeaf.view!==hv && !!orLeaf.view.rulesView",
      );
      if (mode === "window") {
        const target = (
            await (await fetch(endpoint + "/json/list")).json()
          ).find((t) => t.type === "page" && t.id !== main.id),
          pop = await connection(target);
        await focus(pop);
        await shot("popout-ru", pop, true);
      }
      await ev("orLeaf.detach();void 0");
    }
    return;
  }
  assert.equal(phase, "full");
  await go("discover");
  await visible(action("candidate"));
  await pass(
    "Multiple candidates require explicit source selection",
    "document.querySelectorAll('[data-or-action=candidate]').length>=2 && " +
      reg +
      ".path===null",
  );
  await picture("discovery");
  await go("proposals");
  await picture("observations");
  // The host can still be indexing when the registry first becomes visible.
  // Wait before opening a ticket. Never suppress invalidation of an open review.
  await ev(`(()=>{
    const state=window.registryStartup={last:performance.now(),events:[],refs:[]};
    for (const [source,names] of [[app.vault,['create','modify','delete','rename']],
      [app.metadataCache,['changed','resolved']],[app.workspace,['file-open','layout-change']]]) {
      for (const name of names) state.refs.push([source,source.on(name,()=>{
        state.last=performance.now();state.events.push(name);
      })]);
    }
  })()`);
  try {
    await connect(legacy);
    await visible(action("migrate"));
    await picture("legacy-connected");
    await wait("performance.now()-registryStartup.last>=600");
  } finally {
    report.registryStartup=await ev(`(()=>{
      const {refs,events}=window.registryStartup;
      for(const [source,ref] of refs)source.offref(ref);
      delete window.registryStartup;
      return events;
    })()`);
  }
  const original = fs.readFileSync(vault + "/" + legacy, "utf8");
  await go("migrate");
  await visible("[data-registry=confirm]");
  await picture("migration-diff");
  await click("[data-registry=confirm]");
  await wait(reg + ".definitions?.version===2");
  await visible("[data-registry=history]");
  assert(
    fs
      .readFileSync(vault + "/" + legacy, "utf8")
      .includes("Эту пользовательскую прозу нужно сохранить."),
  );
  await click("[data-registry=history]");
  await click("[data-registry=undo]");
  await click("[data-registry=confirm]");
  await wait(reg + ".definitions?.version===1");
  assert.equal(fs.readFileSync(vault + "/" + legacy, "utf8"), original);
  await visible("[data-registry=history]");
  for (
    let i = 0;
    i < 4 && (await ev("!!document.querySelector('.modal')"));
    i++
  ) {
    await key("Escape", "Escape", 27);
    await pause(180);
  }
  await wait("!document.querySelector('.modal')");
  await ev("hv.openRules();void 0");
  report.checks.push("Migration and journal Undo restore exact v1 source");
  await connect(current);
  await go("overview");
  await picture("connected-v2");
  await go("routes");
  await picture("routes");
  await go("edit");
  await picture("rule-editor");
  await go("tags");
  await picture("tags");
  const list = JSON.parse(
    fs.readFileSync(
      new URL(
        "./fixtures/organization/expected/route-cases.json",
        import.meta.url,
      ),
    ),
  );
  let binding = current;
  report.resolutions = [];
  for (const sample of list) {
    const path = sample.registry ? dir + sample.registry : current;
    if (path !== binding) {
      await connect(path);
      binding = path;
    }
    await go("test");
    await set("type", sample.typeId);
    await set("project", sample.projectId ?? "");
    await set("title", sample.title);
    await pass(
      "Previous result cleared: " + sample.case,
      "!document.querySelector('[data-or-status]')",
    );
    const before = await ev("uxIO.pluginWrite");
    await go("calculate");
    await visible('[data-or-status="' + sample.expect.status + '"]');
    const actual = await ev(reg + ".resolve(" + q(sample) + ")");
    assert.equal(actual.status, sample.expect.status);
    for (const [k, v] of Object.entries(sample.expect)) {
      if (k === "rules") assert.deepEqual(actual.ruleIds, v);
      else if (k === "selectedDestination")
        assert.equal(actual.folder, undefined);
      else assert.deepEqual(actual[k], v);
    }
    assert.equal(await ev("uxIO.pluginWrite"), before);
    report.resolutions.push(actual);
    await picture("calculate-" + sample.case.replaceAll(" ", "-"));
  }
  await go("source");
  await set("source-path", dir + "organization-unsupported.md");
  await go("inspect");
  await visible(".or-error");
  await picture("unsupported-source");
  await pass(
    "Failed selection preserves previous binding",
    reg + ".path===" + q(current),
  );
}
