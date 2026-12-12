import assert from "node:assert/strict";
import {createHash} from "node:crypto";

export async function runPair({main,wait,pass,report,requests,shot,pause}) {
  const button = name => "document.querySelector('[data-health-action=" + name + "]')";
  const click = async name => {
    await wait("!!"+button(name)+" && !"+button(name)+".disabled");
    await main.ev(button(name)+".click()");
  };
  await wait("app.vault.getMarkdownFiles().every(f => !!app.metadataCache.getFileCache(f))");
  await click("overview-recall");
  await click("recall-refresh");
  await wait("!!document.querySelector('[data-health-action=recall-start]:enabled')");
  await main.ev("window.study=plugin.recallAuthoring.recall;void 0");
  await pause(500);
  await main.ev("document.querySelector('[data-recall-panel=library]').open=true;void 0");
  await click("recall-neighbors");
  await wait("!!"+button("recall-defer"));
  await pass("Per-card retrieval is available without an index or a model",
    "document.querySelectorAll('[data-health-action=recall-defer]').length===3");
  assert.deepEqual(requests,[]);
  await click("recall-quality");
  await wait("!!"+button("recall-pair-preview"));
  await pass("Two equivalent quantities, a conflict, and a distinct version",
    "study.library().length===4 && ['Likely same goal','Possible contradiction','Shared concepts'].every(s=>document.querySelector('[data-recall-panel=library]').textContent.includes(s))");
  await main.ev(button("recall-pair-preview")+".closest('details').open=true;void 0");
  await click("recall-pair-preview");
  const content=await main.ev(button("recall-pair-send")+".parentElement.querySelector('pre').textContent");
  assert(!content.includes(".md") && !content.includes("SOURCE_PRIVATE") && content.includes("Atlas"));
  assert.deepEqual(requests,[]);
  await main.ev(button("recall-pair-send")+".parentElement.scrollIntoView({block:'center'})");
  await pass("Prompt and answers wrap within the review surface",
    "document.querySelector('.veynrel-recall-pair').scrollWidth<=document.querySelector('.veynrel-recall-pair').clientWidth+1");
  await shot("pair-preview");
  await main.ev("{const send="+button("recall-pair-send")+";send.click();send.click()}");
  await wait("document.querySelector('[data-recall-panel=library]').textContent.includes('Model suggestion')");
  assert.equal(requests.length,1);
  assert.equal(requests[0].digest,createHash("sha256").update(content).digest("hex"));
  await pass("Only the previewed messages were sent once to the local fixture. No grade",
    "study.history().memory.events.length===0 && study.library().length===4");
  await click("recall-pair-preview");
  await main.ev("plugin.settings.model='other';void 0");
  await click("recall-pair-send");
  await wait("document.querySelector('[data-recall-panel=library]').textContent.includes('Check the sources and model')");
  assert.equal(requests.length,1);
  assert.deepEqual(report.externalRequests,[]);
  report.checks.push("Changed connection invalidates consent without dispatch");
}
