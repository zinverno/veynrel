import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/** Synthetic setup through the shared registry. Dispatch uses the installed plugin and its normal owners. */
export async function runProbes({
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
}) {
  await ev(
    `window.reg=hv.instructions.registry;window.mark=async id=>reg.set(reg.ticket(id,false),{kind:'local',text:'R08_PROBE_'+id});Object.assign(plugin.settings,{provider:'ollama',baseUrl:${JSON.stringify(providerUrl + "/v1")},model:'fixture-probe',apiKey:'',temperature:0});plugin.saveSettings()`,
  );
  const exec = (body) => ev("(async()=>{" + body + "})()");
  const set = (id) => ev("mark(" + JSON.stringify(id) + ")"),
    receipt = (id) => {
      assert(
        report.providerRequests.some((r) =>
          r.workflowMarkers?.includes("R08_PROBE_" + id),
        ),
        "Missing provider receipt for " + id,
      );
      report.checks.push("Installed " + id + " delivered its own marker");
    };
  await exec(
    "window.scratch=await app.vault.create('Probe scratch.md','Synthetic facts about water and ice.');window.scratchLeaf=app.workspace.getLeaf('tab');await scratchLeaf.openFile(scratch,{state:{mode:'source'}});window.ed=scratchLeaf.view.editor;",
  );
  const active = () =>
    ev(
      "app.workspace.setActiveLeaf(scratchLeaf,{focus:true});ed.focus();ed.setSelection({line:0,ch:0},{line:0,ch:Math.min(15,ed.getLine(0).length)});void 0",
    );
  if (phase === "invalid") {
    await exec(
      "await reg.create(reg.ticket('quick-style',false),'Prompts','Prompts/Quick.md','R08_PROBE_quick-style');window.rule=app.vault.getFileByPath('Prompts/Quick.md');window.originalRule=await app.vault.read(rule)",
    );
    for (const [name, body] of [
      ["version", "---\nveynrel_prompt: 2\nworkflow: quick-style\n---\n\nX"],
      ["id", "---\nveynrel_prompt: 1\nworkflow: recall\n---\n\nX"],
      [
        "duplicate",
        "---\nveynrel_prompt: 1\nworkflow: quick-style\nworkflow: recall\n---\n\nX",
      ],
      ["oversize", "x".repeat(65537)],
    ]) {
      await ev("app.vault.modify(rule," + JSON.stringify(body) + ")");
      await active();
      await ev("plugin.quickAction(ed,ed.getSelection(),'Once','quick-style')");
      assert.equal(report.providerRequests.length, 0);
      report.checks.push(name + " blocks HTTP");
    }
    await ev("app.vault.modify(rule,originalRule)");
    await exec(
      "window.readBinary=app.vault.readBinary.bind(app.vault);app.vault.readBinary=f=>f===rule?Promise.reject(Error('Synthetic read failure')):readBinary(f);await plugin.quickAction(ed,'Sample','Once','quick-style');app.vault.readBinary=readBinary;",
    );
    assert.equal(report.providerRequests.length, 0);
    await exec(
      "window.other=app.workspace.getLeaf('split');await other.openFile(rule,{state:{mode:'source'}});other.view.editor.setValue(originalRule+'unsaved');window.unsavedRejected=false;try{await reg.ticket('quick-style').resolve()}catch{unsavedRejected=true}await other.view.save();other.detach();",
    );
    await pass("Unsaved Markdown editor prevents execution", "unsavedRejected");
    await ev("app.fileManager.renameFile(rule,'Prompts/Renamed.md')");
    await active();
    await ev("plugin.quickAction(ed,ed.getSelection(),'Once','quick-style')");
    assert.equal(report.providerRequests.length, 0);
    await set("quick-shorten");
    await ev("plugin.quickAction(ed,'Sample','Once','quick-shorten')");
    receipt("quick-shorten");
    assert.equal(report.providerRequests.length, 1);
    report.checks.push(
      "Unreadable and missing block dispatch while another workflow operates",
    );
    return;
  }
  if (phase === "analysis") {
    for (const id of [
      "deep-map",
      "deep-cluster",
      "deep-merge",
      "deep-final",
      "deep-single",
      "moc",
      "ask",
      "taxonomy",
    ])
      await set(id);
    await exec(
      "plugin.settings.model='fixture-deep';Object.assign(plugin.settings.deepAudit,{batchSize:12,maxConcurrent:2,delayMs:0});await plugin.saveSettings();",
    );
    await ev("window.deepRun=plugin.runDeepVaultAudit();void 0");
    await click(".modal-button-container button.mod-cta");
    await ev("deepRun");
    for (const id of ["deep-map", "deep-cluster", "deep-merge", "deep-final"])
      receipt(id);
    await exec(
      "const index=await plugin.getIndex();await app.vault.modify(scratch,'Synthetic source changed for incremental single audit.');await plugin.runSingleAudit(index,true);",
    );
    receipt("deep-single");
    await exec(
      "const index=await plugin.getIndex();index.setClusters([{name:'Synthetic cluster',description:'',filePaths:['Source.md','Other.md']}]);window.mocs=plugin.confirmMocs();",
    );
    await click("[data-health-action=moc-confirm]");
    await ev("mocs");
    receipt("moc");
    await wait(
      "app.vault.getMarkdownFiles().every(f=>!!app.metadataCache.getFileCache(f))",
    );
    const specimen = JSON.parse(
      readFileSync(
        new URL(
          "../../tests/fixtures/tag-recommendations.json",
          import.meta.url,
        ),
        "utf8",
      ),
    )[0];
    await exec(
      "plugin.settings.tagTaxonomyProfile=" +
        JSON.stringify(specimen.profile) +
        ";await plugin.saveSettings();plugin.getToolsPort().openTagTaxonomy();window.tax=[...plugin.taxonomyModals][0];await tax.session.analyze([]);tax.recommendations.select('Source.md');await tax.recommendations.prepare();if(tax.recommendations.view.stage!=='consent')throw Error(JSON.stringify(tax.recommendations.view));await tax.recommendations.confirm();",
    );
    receipt("taxonomy");
    await ev("tax.close()");
    await exec(
      "await app.vault.createFolder('Scope control');window.priorRule=await app.vault.create('Scope control/Style.md','Ordinary source before it became a prompt. R08_SCOPE_CONTROL_EXCLUDE');",
    );
    await ev(
      "plugin.getSemanticSettingsPort().update({...plugin.settings.semantic,enabled:true,embeddingProvider:'ollama',embeddingModel:'overview-synthetic',embeddingBaseUrl:" +
        JSON.stringify(providerUrl) +
        "})",
    );
    await ev(
      "window.indexRun=plugin.getSemanticController().indexVault();void 0",
    );
    await click(".modal button.mod-cta");
    await ev("indexRun");
    await pass(
      "Ordinary control belonged to the index before promotion to a prompt",
      "plugin.getSemanticController().listIndexedPaths().then(paths=>paths.includes(priorRule.path))",
    );
    await exec("await app.vault.modify(priorRule,"+JSON.stringify("---\nveynrel_prompt: 1\nworkflow: style\n---\n\nR08_SCOPE_CONTROL_EXCLUDE")+");");
    await ev(
      "reg.set(reg.ticket('style',false),{kind:'file',folder:'Scope control',path:priorRule.path})",
    );
    await pass(
      "Discovery excludes old vectors immediately without a rebuild",
      "plugin.getSemanticController().listIndexedPaths().then(paths=>!paths.includes(priorRule.path))",
    );
    await exec("hv.openPortrait();");
    await wait("!!hv.portrait");
    await pass(
      "R07 excludes the bound folder",
      "![...hv.portrait.source.inventory({exclude:'',folder:''})].some(f=>f.path===priorRule.path)",
    );
    await exec(
      "window.answer=await plugin.getSemanticController().askVault('Synthetic question',{},new AbortController().signal);",
    );
    receipt("ask");
    assert(!report.providerRequests.at(-1)?.controlInUser);
    await pass(
      "Ask Vault used materialized local sources",
      "answer.context.sources.length>0 && answer.context.sources.every(s=>!reg.excludes(s.path))",
    );
    return;
  }
  if (phase === "held") {
    await set("style");
    await ev(
      "plugin.settings.model='fixture-delay';plugin.notifyLanguageModelSettingsChanged();void 0",
    );
    await active();
    await ev(
      "app.commands.executeCommandById('ai-knowledge-hub:veynrel-floating-actions');void 0",
    );
    await click("[data-floating=toggle]");
    await click("[data-floating=style]");
    await click(".veynrel-floating-consent input");
    await ev(
      "reg.set(reg.ticket('style',false),{kind:'local',text:'Changed before Generate'})",
    );
    await click("[data-health-action=float-generate]");
    await wait("!!document.querySelector('[data-style-state=conflict]')");
    assert.equal(report.providerRequests.length, 0);
    report.checks.push(
      "Instruction change between consent and Generate blocked HTTP",
    );
    await key("Escape", "Escape", 27);
    await set("style");
    await active();
    await click("[data-floating=toggle]");
    await click("[data-floating=style]");
    await click(".veynrel-floating-consent input");
    await click("[data-health-action=float-generate]");
    for (let i = 0; i < 80 && !report.providerRequests.length; i++)
      await pause(50);
    receipt("style");
    await ev(
      "reg.set(reg.ticket('style',false),{kind:'local',text:'Transient revision'})",
    );
    await set("style");
    const release = await pendingReply();
    await release();
    await wait("!!document.querySelector('[data-style-state=conflict]')");
    await pass(
      "A→B→A blocks late Style Apply",
      "!document.querySelector('[data-health-action=float-apply]') && ed.getValue()==='Synthetic facts about water and ice.'",
    );
    await picture("held-conflict");
    await key("Escape", "Escape", 27);
    await set("batch-custom");
    await exec(
      "window.one=await app.vault.create('Batch A.md','Synthetic batch A');window.two=await app.vault.create('Batch B.md','Synthetic batch B');window.heldBatch=plugin.runBatchProcessing([one,two],'One-time request',false,reg.ticket('batch-custom'));",
    );
    const resumeBatch = await pendingReply();
    await ev(
      "reg.set(reg.ticket('batch-custom',false),{kind:'local',text:'Next revision'})",
    );
    await resumeBatch();
    await ev("heldBatch");
    await pass(
      "Batch retained both notes and wrote no late report",
      "Promise.all([app.vault.read(one),app.vault.read(two)]).then(([a,b])=>a==='Synthetic batch A' && b==='Synthetic batch B' && !app.vault.getMarkdownFiles().some(f=>f.basename.startsWith('AI Batch Report')))",
    );
    assert.equal(report.providerRequests.length, 2);
    await ev(
      "plugin.settings.model='fixture-sse-hold';plugin.notifyLanguageModelSettingsChanged();void 0",
    );
    await set("editor-write");
    await active();
    await ev("window.streamRun=plugin.runAIStream(ed,'simple');void 0");
    await wait("!!document.querySelector('.ai-hub-prompt-textarea')");
    await ev(
      "{const el=document.querySelector('.ai-hub-prompt-textarea');el.value='Synthetic task';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));}void 0",
    );
    await click(".menu-item");
    const resumeStream = await pendingReply();
    await wait("ed.getValue().includes('FIRST_R08')");
    await ev(
      "reg.set(reg.ticket('editor-write',false),{kind:'local',text:'Changed during streaming'})",
    );
    await exec(
      "const otherLeaf=app.workspace.getLeaf('tab');await otherLeaf.openFile(two,{state:{mode:'source'}});app.workspace.setActiveLeaf(otherLeaf,{focus:true});",
    );
    await resumeStream();
    await ev("streamRun");
    await ev("scratchLeaf.view.save()");
    await pass(
      "SSE kept the first chunk in A and never delivered a late chunk to either file",
      "Promise.all([app.vault.read(scratch),app.vault.read(two)]).then(([a,b])=>a.includes('FIRST_R08')&&!a.includes('LATE_R08')&&b==='Synthetic batch B')",
    );
    assert.equal(report.providerRequests.length, 3);
    return;
  }
  for (const id of ["quick-style", "quick-shorten", "quick-rephrase"]) {
    await set(id);
    await active();
    await ev(
      `plugin.quickAction(ed,ed.getSelection(),'Synthetic action',${JSON.stringify(id)})`,
    );
    receipt(id);
  }
  for (const id of [
    "batch-style",
    "batch-examples",
    "batch-summarize",
    "batch-tags",
    "batch-conclusion",
    "batch-grammar",
    "batch-custom",
  ]) {
    await set(id);
    await exec(
      `const f=await app.vault.create('${id}.md','Synthetic batch material.');await plugin.runBatchProcessing([f],'One-time task',false,reg.ticket('${id}'));`,
    );
    receipt(id);
  }
  // Both SSE and buffered editor targets share the original prompt Modal and insertion menu.
  for (const [id, mode] of [
    ["editor-write", "simple"],
    ["editor-vault", "vault"],
    ["editor-selection", "selection"],
    ["dataview", "dataview"],
  ]) {
    await set(id);
    await active();
    await ev(
      mode === "dataview"
        ? "window.running=plugin.generateDataview(ed);void 0"
        : `window.running=plugin.runAIStream(ed,'${mode}');void 0`,
    );
    await wait("!!document.querySelector('.ai-hub-prompt-textarea')");
    await ev(
      "{const el=document.querySelector('.ai-hub-prompt-textarea');el.value='Synthetic task';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));}void 0",
    );
    if (mode !== "dataview") {
      await wait("!!document.querySelector('.menu-item')");
      await click(".menu-item");
    }
    await ev("running");
    receipt(id);
  }
  await set("atomize");
  await ev("plugin.createAtomicNotes(scratch);void 0");
  await wait("!!document.querySelector('[data-health-action=atom-generate]')");
  await click("[data-health-action=atom-generate]");
  await wait("!!document.querySelector('[data-atom-stage=result]')");
  receipt("atomize");
  await pass(
    "Atomization rejects non-schema response",
    "!document.querySelector('[data-health-action=atom-review]')",
  );
  await key("Escape", "Escape", 27);
  await set("pair");
  await exec(
    "window.pair=plugin.getSemanticController().relationshipSession(['Source.md','Other.md']);await pair.prepare();if(pair.view.stage!=='consent')throw Error(pair.view.stage);await pair.confirm();",
  );
  receipt("pair");
  await pass(
    "Pair rejects invalid schema without enabling review",
    "pair.view.stage==='error'",
  );
  await ev("pair.close()");
  await set("recall");
  await ev(
    "plugin.settings.model='fixture-recall';plugin.notifyLanguageModelSettingsChanged();void 0",
  );
  await active();
  await ev(
    "window.author=plugin.recallAuthoring;author.requestGeneration();void 0",
  );
  await ev("window.generatingCards=author.generate();void 0");
  await wait("!!document.querySelector('[data-recall-preview=apply]')");
  await ev("document.querySelectorAll('[data-recall-include]:not(:checked)').forEach(e=>e.click());void 0");
  await wait("!!document.querySelector('[data-recall-preview=apply]:enabled')");
  await click("[data-recall-preview=apply]");
  await ev("generatingCards");
  receipt("recall");
  await pass(
    "Recall inserts validated cards",
    "ed.getValue().includes('What connects notes?::Shared ideas')",
  );
  await exec(
    "await reg.create(reg.ticket('recall',false),'R08 Instructions','R08 Instructions/Recall.md','R08_PROBE_recall-file R08_RECALL_VALID_23');window.recallTarget=await app.vault.create('Recall probe.md','Two synthetic facts about learning and memory.');await scratchLeaf.openFile(recallTarget,{state:{mode:'source'}});window.ed=scratchLeaf.view.editor;app.workspace.setActiveLeaf(scratchLeaf,{focus:true});ed.focus();ed.setSelection({line:0,ch:0},{line:0,ch:19});author.requestGeneration();window.generatingCards=author.generate();",
  );
  await wait("!!document.querySelector('[data-recall-preview=apply]')");
  await ev("document.querySelectorAll('[data-recall-include]:not(:checked)').forEach(e=>e.click());void 0");
  await wait("!!document.querySelector('[data-recall-preview=apply]:enabled')");
  await click("[data-recall-preview=apply]");
  await ev("generatingCards");
  receipt("recall-file");
  await pass(
    "File-backed Recall inserts cards in editor",
    "ed.getValue().includes('What connects notes?::Shared ideas')",
  );
  await ev("ed.focus();ed.undo();void 0");
  await pass(
    "Recall Undo restores selected note",
    "!ed.getValue().includes('::')",
  );
  await ev("ed.redo();void 0");
  await pass(
    "Recall Redo restores cards",
    "ed.getValue().includes('What connects notes?::Shared ideas')",
  );
  await set("audit");
  await ev("plugin.runVaultAudit()");
  receipt("audit");
}
