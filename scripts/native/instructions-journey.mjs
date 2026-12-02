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
}) {
  const ev = (s) => main.ev(s),
    sel = (k) => '[data-instruction="' + k + '"]',
    q = (s) => "document.querySelector(" + JSON.stringify(s) + ")";
  const click = async (s) => {
    await wait("!!" + q(s));
    await ev(q(s) + ".click();void 0");
    await pause(80);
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
  if (phase === "full") {
    await picture("overview");
    await ev("hv.navigate({page:'tools'});void 0");
    await picture("tools-ring");
  }
  await ev(
    "window.markIO={...uxIO,...stageIO};window.enumRead=0;window.originalList=app.vault.getMarkdownFiles.bind(app.vault);app.vault.getMarkdownFiles=(...a)=>{if(new Error().stack.includes('plugin:ai-knowledge-hub'))enumRead++;return originalList(...a)};window.startInstructions=performance.now();app.commands.executeCommandById('ai-knowledge-hub:veynrel-open-instructions');void 0",
  );
  await wait("!!document.querySelector('.vi-panel pre')");
  report.openMs = await ev("performance.now()-startInstructions");
  await action("tab-diff");
  await action("tab-preview");
  await action("tab-edit");
  report.passive = await ev(
    "({enumerations:enumRead,reads:uxIO.pluginRead-markIO.pluginRead,writes:uxIO.pluginWrite-markIO.pluginWrite,settings:stageIO.configWrite-markIO.configWrite,dom:hv.instructions.element.querySelectorAll('*').length,notes:originalList().length})",
  );
  for (const key of ["enumerations", "reads", "writes", "settings"])
    assert.equal(report.passive[key], 0, key);
  assert.equal(report.providerRequests.length, 0);
  report.checks.push(
    "Passive catalog, comparison and request preview perform zero IO",
  );
  if (["1000", "5000", "10000", "fresh", "upgrade"].includes(phase)) return;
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
  await picture("loopback-style");
  await key("Escape", "Escape", 27);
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
