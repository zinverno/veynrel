import { createHash } from "node:crypto";
import assert from "node:assert/strict";
export async function runInstructions({
  main,
  wait,
  pass,
  shot,
  phase,
  report,
  pause,
  providerUrl,
  key,
  focus,
  connection,
  endpoint,
  pendingReply,
}) {
  const ev = (s) => main.ev(s),
    sel = (k) => '[data-instruction="' + k + '"]',
    q = (s) => "document.querySelector(" + JSON.stringify(s) + ")";
  const click = async (s) => {
    await wait("!!" + q(s));
    await ev(q(s) + ".click();void 0");
    await pause(phase === "full" ? 360 : 80);
  };
  const action = (k) => click(sel(k)),
    picture = (name) => shot(name, main, true);
  const fill = async (s, v) => {
    await ev(
      "{const e=" +
        q(s) +
        ";e.value=" +
        JSON.stringify(v) +
        ';e.dispatchEvent(new Event("input",{bubbles:true}));}void 0',
    );
  };
  await ev(
    "app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();window.electronWindow.setContentSize(1320,900);void 0",
  );
  await wait("innerWidth===1320");
  if (phase === "full" || phase === "access") {
    await ev("app.changeTheme('obsidian');void 0");
    await wait("document.body.classList.contains('theme-dark')");
    await picture("overview");
    await click('[data-health-action="overview-tools"]');
    await picture("tools-ring");
    await ev(
      "document.querySelector('[data-tool-segment=tools-instructions]').focus();void 0",
    );
    await key("Enter", "Enter", 13, "\r");
    await click("[data-health-action=tool-open-selected]");
    await wait("!!document.querySelector('.veynrel-tool-explanation')");
    await picture("explanation");
    await key("Escape", "Escape", 27);
    await click('[data-health-action="tool-chooser"]');
    await wait("!!document.querySelector('.prompt-input')");
    await main.send("Input.insertText", { text: "Instructions" });
    await picture("chooser");
    await key("Enter", "Enter", 13, "\r");
    await click(".veynrel-tool-explanation button.mod-cta");
    await wait("!!hv.instructions");
    await ev("hv.navigate({page:'tools'});void 0");
  }
  await ev(
    "window.markIO={...uxIO,...stageIO};window.enumRead=0;window.originalList=app.vault.getMarkdownFiles.bind(app.vault);app.vault.getMarkdownFiles=(...a)=>{if(new Error().stack.includes('plugin:ai-knowledge-hub'))enumRead++;return originalList(...a)};window.startInstructions=performance.now();app.commands.executeCommandById('ai-knowledge-hub:veynrel-open-instructions');void 0",
  );
  await wait("!!document.querySelector('.vi-panel pre')");
  report.openMs = await ev("performance.now()-startInstructions");
  await action("tab-diff");
  await action("tab-preview");
  await action("tab-edit");
  await fill(".vi-catalog input", "Recall");
  await pass(
    "Search narrows the visible catalog",
    "document.querySelectorAll('.vi-list button').length===1",
  );
  await fill(".vi-catalog input", "");
  await action("changed");
  await action("all");
  report.passive = await ev(
    "({enumerations:enumRead,reads:uxIO.pluginRead-markIO.pluginRead,writes:uxIO.pluginWrite-markIO.pluginWrite,settings:stageIO.configWrite-markIO.configWrite,dom:hv.instructions.element.querySelectorAll('*').length,notes:originalList().length})",
  );
  for (const key of ["enumerations", "reads", "writes", "settings"])
    assert.equal(report.passive[key], 0, key);
  assert.equal(report.providerRequests.length, 0);
  report.checks.push(
    "Passive catalog, comparison and request preview perform zero IO",
  );
  if (phase.startsWith("upgrade")) {
    await action("recall");
    await pass(
      "Legacy Recall text, source and other settings survive upgrade",
      q(".vi-panel pre") +
        ".textContent==='R08_LEGACY_RECALL' && plugin.settings.mocFolder==='Synthetic MOCs' && !plugin.settings.workflowInstructions",
    );
    await ev(
      `(async()=>{Object.assign(plugin.settings,{provider:'ollama',baseUrl:${JSON.stringify(providerUrl + "/v1")},model:'fixture-recall',apiKey:''});plugin.notifyLanguageModelSettingsChanged();const note=await app.vault.create('Upgrade selection.md','Two synthetic facts about learning and memory.');const leaf=app.workspace.getLeaf('tab');await leaf.openFile(note,{state:{mode:'source'}});app.workspace.setActiveLeaf(leaf,{focus:true});window.upgradeEditor=leaf.view.editor;upgradeEditor.focus();upgradeEditor.setSelection({line:0,ch:0},{line:0,ch:19});plugin.recallAuthoring.requestGeneration();window.generatedCards=plugin.recallAuthoring.generate()})()`,
    );
  await wait("!!document.querySelector('[data-recall-preview=apply]')");
  await ev("document.querySelectorAll('[data-recall-include]:not(:checked)').forEach(e=>e.click());void 0");
  await wait("!!document.querySelector('[data-recall-preview=apply]:enabled')");
    await click("[data-recall-preview=apply]");
    await ev("generatedCards");
    assert(report.providerRequests.at(-1)?.legacyRecall);
    await pass(
      "Legacy Recall inserted cards using its stored instruction",
      "upgradeEditor.getValue().includes('What connects notes?::Shared ideas')",
    );
    await ev("upgradeEditor.undo()");
    await pass(
      "Undo restores original note",
      "!upgradeEditor.getValue().includes('::')",
    );
    await ev("upgradeEditor.redo()");
    await pass(
      "Redo restores inserted cards",
      "upgradeEditor.getValue().includes('What connects notes?::Shared ideas')",
    );
    return;
  }
  if (phase === "fresh") return;
  if (["1000", "5000", "10000"].includes(phase)) {
    await ev(
      "window.registry=hv.instructions.registry;registry.create(registry.ticket('style',false),'Scale controls','Scale controls/Style.md','Scale fixture')",
    );
    await wait(
      "!!document.querySelector('.vi-panel pre')?.textContent.includes('Scale fixture')",
    );
    await ev(
      "window.binaryPaths=[];window.hostBinaryReads=0;window.savedBinaryRead=app.vault.readBinary.bind(app.vault);app.vault.readBinary=f=>{if(new Error().stack.includes('plugin:ai-knowledge-hub'))binaryPaths.push(f.path);else hostBinaryReads++;return savedBinaryRead(f)};window.startEnum=enumRead;void 0",
    );
    await action("edit");
    await action("cancel");
    await ev("registry.ticket('style').resolve()");
    report.attached = await ev(
      "({enumerations:enumRead-startEnum,paths:binaryPaths,hostReads:hostBinaryReads})",
    );
    assert.equal(report.attached.enumerations, 0);
    assert(
      report.attached.paths.length > 0 && report.attached.paths.length <= 5,
    );
    assert(report.attached.paths.every((p) => p === "Scale controls/Style.md"));
    await ev(
      "window.nSubs=registry.listeners.size;hv.navigate({page:'tools'});void 0",
    );
    await pass(
      "Closing the instruction pane releases its subscription",
      "registry.listeners.size<nSubs",
    );
    return;
  }
  if (phase === "persist") {
    await action("edit");
    await fill(".vi-panel textarea", "R08_RESTART_STYLE");
    await action("recall");
    await action("style");
    await pass(
      "Changing workflows retains unsaved text",
      "document.querySelector('.vi-panel textarea').value==='R08_RESTART_STYLE'",
    );
    await action("save");
    await ev("plugin.settingsSave");
    await ev("app.plugins.disablePlugin('ai-knowledge-hub')");
    await ev("app.plugins.enablePlugin('ai-knowledge-hub')");
    await ev(
      "window.plugin=app.plugins.plugins['ai-knowledge-hub'];app.commands.executeCommandById('ai-knowledge-hub:veynrel-open-instructions');void 0",
    );
    await wait(
      "!!document.querySelector('.vi-panel pre')?.textContent.includes('R08_RESTART_STYLE')",
    );
    await ev(
      "window.hv=app.workspace.getLeavesOfType('veynrel-health').at(-1).view;void 0",
    );
    await action("edit");
    await fill(".vi-panel textarea", "discard");
    await action("cancel");
    await pass(
      "Cancel preserves the persisted local source after plugin restart",
      "document.querySelector('.vi-panel pre').textContent==='R08_RESTART_STYLE'",
    );
    await pass(
      "Only Style is overridden",
      "Object.keys(plugin.settings.workflowInstructions.bindings).join(',')==='style'",
    );
    return;
  }
  if (["probes", "held", "analysis", "invalid"].includes(phase)) {
    await (
      await import("./instructions-probes.mjs")
    ).runProbes({
      phase,
      ev,
      wait,
      pass,
      report,
      providerUrl,
      click,
      key,
      picture,
      pause,
      pendingReply,
    });
    return;
  }
  if (phase === "access") {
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
    await ev(
      "app.setting.close();hv.navigate({page:'tools'});hv.openInstructions();void 0",
    );
    await wait("hv.instructions.element.textContent.includes('Редактор')");
    await picture("ru-dark");
    await ev(
      "(async()=>{window.split=app.workspace.getLeaf('split');await split.setViewState({type:'veynrel-health',active:true});split.view.openInstructions(true)})()",
    );
    await wait("split.view.instructions?.id==='recall'");
    await pass(
      "Split owns independent selection",
      "hv.instructions.id==='style' && split.view.instructions.id==='recall'",
    );
    await picture("split");
    await ev("split.detach();void 0");
    await ev(
      "(async()=>{window.popLeaf=app.workspace.getLeaf('window');await popLeaf.setViewState({type:'veynrel-health',active:true});popLeaf.view.openInstructions()})()",
    );
    await wait("popLeaf.view.contentEl.ownerDocument!==document");
    const target = (await (await fetch(endpoint + "/json/list")).json()).find(
      (t) => t.type === "page" && t.id !== main.id,
    );
    const pop = await connection(target);
    await focus(pop);
    await pass(
      "Popout has local instruction editor",
      "!!document.querySelector('.vi-panel pre')",
      pop,
    );
    await shot("popout", pop, true);
    await ev("popLeaf.detach();void 0");
    await focus();
    return;
  }
  await picture("editor-default");
  await action("edit");
  await fill(".vi-panel textarea", "R08_STYLE_LOCAL_11");
  await picture("editor-dirty");
  await action("save");
  await wait(
    "plugin.settings.workflowInstructions?.bindings?.style?.kind==='local'",
  );
  await action("tab-diff");
  await picture("comparison");
  await action("tab-preview");
  await picture("preview");
  await pass(
    "Local marker is in the preview User role",
    q(".vi-panel") + "?.textContent.includes('R08_STYLE_LOCAL_11')",
  );
  await action("tab-edit");
  await action("attach");
  await picture("attach");
  await action("create");
  await wait(
    "plugin.settings.workflowInstructions?.bindings?.style?.kind==='file'",
  );
  await picture("linked");
  const path = "Veynrel Instructions/style.md";
  await ev(
    "window.boundPath=" +
      JSON.stringify(path) +
      ";window.boundFile=app.vault.getFileByPath(boundPath);window.boundLeaf=app.workspace.getLeaf('tab');boundLeaf.openFile(boundFile,{state:{mode:'source'}})",
  );
  await wait("!!boundLeaf.view.editor");
  await ev(
    "boundLeaf.view.editor.setValue(boundLeaf.view.editor.getValue().replace('R08_STYLE_LOCAL_11','R08_STYLE_VALID_17'));boundLeaf.view.save()",
  );
  await ev("app.workspace.revealLeaf(hv.leaf)");
  await wait(
    q(".vi-panel pre") + "?.textContent.includes('R08_STYLE_VALID_17')",
  );
  await action("tab-preview");
  await fill(".vi-panel input", "Two facts stay unchanged.");
  const displayed = await ev(
    "[...document.querySelectorAll('.vi-panel pre')].map((pre,i)=>({role:i?'user':'system',content:pre.textContent}))",
  );
  const expected = createHash("sha256")
    .update(JSON.stringify(displayed))
    .digest("hex");
  await action("tab-edit");
  await ev(
    "Object.assign(plugin.settings,{provider:'ollama',baseUrl:" +
      JSON.stringify(providerUrl + "/v1") +
      ",model:'fixture-style',apiKey:'',temperature:0});plugin.saveSettings()",
  );
  await ev(
    "window.sourceLeaf=app.workspace.getLeavesOfType('markdown').find(l=>l.view.file?.path==='Source.md')??app.workspace.getLeaf('tab');sourceLeaf.openFile(app.vault.getFileByPath('Source.md'),{state:{mode:'source'}})",
  );
  await ev(
    "app.workspace.setActiveLeaf(sourceLeaf,{focus:true});window.ed=sourceLeaf.view.editor;ed.focus();ed.setSelection({line:2,ch:0},{line:2,ch:25});app.commands.executeCommandById('ai-knowledge-hub:veynrel-floating-actions');void 0",
  );
  await click('[data-floating="toggle"]');
  await click('[data-floating="style"]');
  await wait("!!document.querySelector('.veynrel-floating-consent input')");
  await click(".veynrel-floating-consent input");
  await click('[data-health-action="float-generate"]');
  await wait("!!document.querySelector('[data-style-state=preview]')");
  assert(report.providerRequests.at(-1)?.linkedMarker);
  assert.equal(report.providerRequests.at(-1)?.digest, expected);
  report.checks.push(
    "Request preview and actual loopback roles match byte for byte",
  );
  await picture("loopback-style");
  await ev("window.beforeApply=ed.getValue();void 0");
  await click('[data-health-action="float-apply"]');
  await wait("!!document.querySelector('[data-style-state=applied]')");
  await pass(
    "File-backed Style applies only to the selection",
    "ed.getValue()===beforeApply.replace('Two facts stay unchanged.','Two facts remain unchanged.')",
  );
  await click('[data-health-action="float-close"]');
  await ev("ed.focus();ed.undo();void 0");
  await pass(
    "One Undo restores the original note",
    "ed.getValue()===beforeApply",
  );
  await ev("sourceLeaf.view.save()");
  await ev("app.workspace.revealLeaf(hv.leaf)");
  await action("edit");
  await fill(".vi-panel textarea", "Draft retained");
  await ev("app.vault.modify(boundFile,'invalid')");
  await wait("!!document.querySelector('[data-instruction=save]:disabled')");
  await picture("conflict");
  await action("cancel");
  await picture("invalid");
  await ev(
    "app.fileManager.renameFile(boundFile,'Veynrel Instructions/orphan.md')",
  );
  await wait(
    "hv.instructions.element.textContent.includes('unavailable') || hv.instructions.element.textContent.includes('недоступен')",
  );
  await picture("missing");
  await action("reset");
  await picture("restore");
  await action("confirm-reset");
  await wait("!plugin.settings.workflowInstructions.bindings.style");
  await pass(
    "Reset retains external file",
    "!!app.vault.getFileByPath('Veynrel Instructions/orphan.md')",
  );
  await ev("app.changeTheme('moonstone');void 0");
  await wait("document.body.classList.contains('theme-light')");
  await picture("editor-light");
  await ev("window.electronWindow.setContentSize(390,800);void 0");
  await wait("innerWidth===390");
  await picture("catalog-390");
  await action("style");
  await picture("editor-390");
  await pass(
    "Narrow detail has no horizontal overflow",
    "hv.instructions.element.scrollWidth<=hv.instructions.element.clientWidth+1",
  );
  await action("catalog");
  await focus();
}
