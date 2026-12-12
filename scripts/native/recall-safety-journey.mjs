import assert from "node:assert/strict";

/** Synthetic local index, two real leaves and a shared queue. No model or ranking test. */
export async function runRecallSafety({ main, wait, pass, shot, providerUrl, report, pause }) {
  const button = name => "document.querySelector('[data-health-action=" + name + "]')";
  const click = async name => {
    await wait("!!" + button(name) + " && !" + button(name) + ".disabled");
    await main.ev(button(name) + ".click()");
  };
  await wait("app.vault.getMarkdownFiles().every(f => !!app.metadataCache.getFileCache(f))");
  await main.ev("app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();window.electronWindow.setContentSize(1450,920);void 0");
  await main.ev("plugin.getSemanticSettingsPort().update({...plugin.settings.semantic,enabled:true," +
    "embeddingProvider:'ollama',embeddingModel:'overview-synthetic',embeddingBaseUrl:" + JSON.stringify(providerUrl) + "})");
  await main.ev("plugin.getSemanticController().refreshSemanticStatus()");
  await pass("Compatible local index already ready", "plugin.semanticIntelligence.getSnapshot().state==='ready'");
  await click("overview-recall");
  await click("recall-refresh");
  await wait("!!document.querySelector('[data-health-action=recall-start]:enabled')");
  await main.ev("window.study=plugin.recallAuthoring.recall;void 0");
  await pass("Independent identities across three notes", "new Set(study.library().map(c=>c.id)).size===3");
  await pause(500);
  await main.ev("document.querySelector('[data-recall-panel=library]').open=true;void 0");
  await wait("!!" + button("recall-local-index"));
  const writes = "({index:stageIO.semanticWrite,settings:stageIO.configWrite,host:stageIO.hostAdapterWrite})";
  await main.ev(`window.comparisonWrites=[];
    for(const k of ['write','writeBinary']){
      const adapter=app.vault.adapter, original=adapter[k].bind(adapter);
      adapter[k]=(...args)=>{comparisonWrites.push(String(args[0]));return original(...args)};
    }void 0`);
  const before = await main.ev(writes);
  await pass("Ready index is disclosed on the combined review action",
    button("recall-neighbors")+".textContent==='Quick review with local index' && "+
    button("recall-neighbors-deep")+".textContent==='Deep review'");
  await click("recall-neighbors");
  await wait("document.querySelectorAll('[data-health-action=recall-defer]').length===2");
  await pass("Index and lexical review keep two distinct peers and no grades",
    "study.library().length===3 && !study.history().memory.events.length && !document.querySelector('[data-health-action=recall-cloud-send]')");
  await click("recall-library");
  await click("recall-local-index");
  await wait("!!" + button("recall-defer"));
  await pass("Note proximity labelled with both sources, no identity decision",
    "document.querySelector('[data-recall-panel=library]').textContent.includes('Note cosine similarity') && document.querySelectorAll('[data-health-action=recall-edit-source]').length>=2");
  await main.ev("document.querySelector('[data-health-action=recall-defer]').closest('details').open=true;void 0");
  await shot("local-comparison");
  await click("recall-defer");
  await click("recall-quality");
  await wait("document.querySelectorAll('[data-health-action=recall-defer]').length===2");
  await pass("Same wording and conflicting answers are separate leads",
    "['Same text','Same question, different answers'].every(s=>document.querySelector('[data-recall-panel=library]').textContent.includes(s))");
  await click("recall-defer");
  await pass("Deferring changes only the visible list", "document.querySelectorAll('[data-health-action=recall-defer]').length===1 && study.library().length===3");
  await click("recall-library");
  await main.ev(`{
    const row=[...document.querySelectorAll('[data-health-action=recall-inspect]')].find(el=>el.closest('details').textContent.includes('Source.md')).closest('details');
    row.open=true;
    row.querySelector('input').value="Two facts stay unchanged.";
    row.querySelector('[data-health-action=recall-inspect]').click()
  }`);
  await wait("!!" + button("recall-defer"));
  await pass("Uncovered exact source excerpt is a scoped lead", "document.querySelector('[data-recall-panel=library]').textContent.includes('No literal match in cards in this scope') && document.querySelector('[data-recall-panel=library] blockquote').textContent==='Two facts stay unchanged.'");
  await pause(250);
  const after = await main.ev(writes);
  const paths = await main.ev("comparisonWrites.slice()");
  report.comparison = { before, after, paths };
  assert.deepEqual(paths.filter(path => path !== ".obsidian/workspace.json"), []);
  assert.deepEqual(after, { ...before, host: before.host + paths.length });
  await main.ev("window.studySplit=app.workspace.getLeaf('split');studySplit.setViewState({type:'veynrel-health',active:true})");
  await wait("!!studySplit.view.contentEl.querySelector('[data-health-action=overview-recall]')");
  await click("recall-start");
  await click("recall-reveal");
  await wait("!!hv.contentEl.querySelector('[data-health-action=recall-good]:enabled')");
  await main.ev("window.firstStudyCard=study.getSnapshot().session.card.id;void 0");
  await main.ev("studySplit.view.contentEl.querySelector('[data-health-action=overview-recall]').click()");
  await pass("Opening a second leaf removes grading controls from the first without a grade",
    "!hv.contentEl.querySelector('[data-health-action=recall-good]') && !study.getSnapshot().session && !study.history().memory.events.length");
  await click("recall-start");
  await click("recall-reveal");
  await wait("document.querySelectorAll('[data-health-action=recall-good]:enabled').length===1");
  await pass("Only the second leaf can now grade the same identity",
    "!!studySplit.view.contentEl.querySelector('[data-health-action=recall-good]:enabled') && study.getSnapshot().session.card.id===firstStudyCard && study.history().memory.events.length===0");
  await shot("two-leaves");
  await main.ev("{const good=document.querySelector('[data-health-action=recall-good]:enabled');good.click();good.click()}");
  await wait("study.getSnapshot().session?.reviewed===1");
  await pause(500);
  await pass("One committed event after double click following leaf handover",
    "study.history().memory.events.length===1 && study.history().memory.events[0].rating==='good' && study.getSnapshot().session.reviewed===1");
  assert.deepEqual(report.providerRequests, []);
  assert.deepEqual(report.externalRequests, []);
  report.checks.push("Zero observed renderer HTTP(S) or fixture requests across the entire scenario");
}
