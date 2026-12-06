import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";

export async function runBatchJourney({
  main,
  wait,
  shot,
  phase,
  report,
  pause,
  providerUrl,
  key,
  pendingReply,
  restartBatchHost,
  vault,
  pluginDir,
  connection,
  endpoint,
  focus,
}) {
  const sha = (b) => createHash("sha256").update(b).digest("hex");
  const ev = (s) => main.ev(s),
    w = (s) => wait(s, main),
    picture = (name) => shot(name, main, true);
  const check = async (name, s) => {
    assert(await ev("(async()=>(" + s + "))()"), name);
    report.checks.push(name);
  };
  const textButton = (name) =>
    "[...document.querySelectorAll('.modal button,.veynrel-batch-workspace button')].find(e=>e.textContent.trim()===" +
    JSON.stringify(name) +
    ")";
  const click = async (name) => {
    await w("!!" + textButton(name));
    await ev(textButton(name) + ".click();void 0");
    await pause(150);
  };
  const box = async () => {
    await ev(
      "document.querySelector('.veynrel-batch-surface input[type=checkbox]').click();void 0",
    );
    await click("Run selected actions");
  };
  const paths = [
    "Synthetic batch/A.md",
    "Synthetic batch/B.md",
    "Synthetic batch/C.md",
  ];
  const note =
    "# Durable operations\n\nA journal records work. Import is a local effect.\n\n## Flashcards\n\nWhat is retained?::Prior schedules.\n";
  const model = async () =>
    ev(
      `(async()=>{const p=plugin.getLanguageModelSettingsPort(),s=p.get();await p.update({...s,provider:'ollama',baseUrl:${JSON.stringify(providerUrl + "/v1")},apiKey:'',model:'batch-recall'},s);})()`,
    );
  const landing = async () => {
    await ev("hv.navigate({page:'process'});void 0");
    await w("!!document.querySelector('[data-health-action=batch-history]')");
  };
  const history = async () => {
    await landing();
    await ev(
      "document.querySelector('[data-health-action=batch-history]').click();void 0",
    );
    await w("!!document.querySelector('.veynrel-batch-surface')");
  };
  const latest = async () => {
    await history();
    await click("Open");
    await w("!!document.querySelector('.rb-metrics')");
  };
  const close = async () => {
    for (
      let n = 0;
      n < 3 && (await ev("!!document.querySelector('.modal')"));
      n++
    ) {
      await key("Escape", "Escape", 27);
      await pause(100);
    }
    await ev(
      "if(document.querySelector('.veynrel-batch-workspace'))hv.navigate({page:'process'});void 0",
    );
  };
  const first = (i = 0) =>
    ev(
      "(async()=>{const j=await plugin.batch.ledger.load((await plugin.batch.ledger.ids()).sort()[" +
        i +
        "]);return {head:j.head,events:j.rows.map(r=>r.map(a=>a.events.map(e=>e.phase)))};})()",
    );
  const startPicker = async (supplement = false) => {
    await ev("plugin.getToolsPort().openBatchProcessing();void 0");
    await w("!!document.querySelector('.ai-hub-filters select')");
    await ev(
      "{const s=document.querySelector('.ai-hub-filters select');s.value='Synthetic batch';s.dispatchEvent(new Event('change'));}void 0",
    );
    if (supplement) await click("Supplement existing cards");
    else
      await ev("document.querySelectorAll('.ai-hub-card')[6].click();void 0");
    await w(
      "!!document.querySelector('.veynrel-batch-modal input[type=checkbox]')",
    );
  };
  await ev(
    "app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();app.changeTheme('obsidian');window.electronWindow.setContentSize(1280,900);void 0",
  );
  if (phase === "baseline") {
    await ev("hv.navigate({page:'process'});void 0");
    await pause(250);
    await picture("before-bulk");
    return;
  }
  await landing();
  await picture("bulk");
  await history();
  await picture("empty-history");
  await check(
    "Cold history does not create recovery storage",
    "!plugin.batch.active && !(await app.vault.adapter.exists(app.vault.configDir+'/plugins/'+plugin.manifest.id+'/batch-jobs'))",
  );
  assert.equal(report.providerRequests.length, 0);
  await close();
  await model();
  if (phase.startsWith("upgrade")) {
    assert(
      Object.keys(report.upgrade.retained).some((p) =>
        p.endsWith("cards.json"),
      ),
    );
    assert.equal(report.providerRequests.length, 0);
    await check(
      "Upgrade retains original R08 settings and Recall schedules",
      "plugin.settings.mocFolder==='Synthetic MOCs'",
    );
    return;
  }
  if (phase !== "full") {
    await (
      await import("./resume-batch-probes.mjs")
    ).runBatchProbes({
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
      vault,
      pluginDir,
      connection,
      endpoint,
      focus,
      key,
      pause,
      providerUrl,
      pendingReply,
      shot,
    });
    return;
  }
  await ev(
    `(async()=>{await app.vault.createFolder('Synthetic batch');for(const path of ${JSON.stringify(paths)})await app.vault.create(path,${JSON.stringify(note)});})()`,
  );
  await startPicker();
  await picture("new-consent");
  await check(
    "Consent gates first dispatch",
    textButton("Run selected actions") + ".disabled",
  );
  await box();
  const release = await pendingReply();
  const review = async (choice = "apply") => {
    const selector = `[data-recall-preview=${choice}]`;
    await w(`!!document.querySelector('${selector}')`);
    await ev(`document.querySelector('${selector}').click();void 0`);
    await w("!document.querySelector('[data-recall-preview=content]')");
  };
  await w("!!" + textButton("Stop after current note"));
  await picture("running");
  await close();
  await latest();
  await click("Stop after current note");
  await picture("stopping");
  await release();
  await review();
  await w("!plugin.batch.active");
  assert.equal(report.providerRequests.length, 1);
  const stopped = await first();
  assert.equal(stopped.head.done, 1);
  assert.equal(stopped.head.stop, true);
  report.checks.push(
    "Durable stop after one response; two pending, detached view did not dispatch",
  );
  const qfiles = () =>
    fs
      .readdirSync(pluginDir, { recursive: true })
      .map(String)
      .filter(
        (p) =>
          p.includes("recall") &&
          p.endsWith(".json") &&
          fs.statSync(pluginDir + "/" + p).isFile(),
      );
  report.recallFiles = qfiles();
  const beforeRestart = Object.fromEntries(
    paths.map((path) => [path, sha(fs.readFileSync(vault + "/" + path))]),
  );
  main = await restartBatchHost();
  await pause(450);
  assert.equal(report.providerRequests.length, 1);
  assert.deepEqual(
    beforeRestart,
    Object.fromEntries(
      paths.map((path) => [path, sha(fs.readFileSync(vault + "/" + path))]),
    ),
  );
  await latest();
  await picture("after-restart");
  await click("Continue");
  await w("!!" + textButton("Review and confirm"));
  await picture("resume-plan");
  await click("Review and confirm");
  await picture("resume-consent");
  await box();
  await w("!!document.querySelector('[data-recall-preview=content]')");
  assert.equal(sha(fs.readFileSync(vault + "/" + paths[1])), beforeRestart[paths[1]]);
  await picture("generated-preview");
  await review("cancel");
  await w("!plugin.batch.active");
  assert.equal(report.providerRequests.length, 2);
  assert.equal((await first()).events[1][0].at(-1), "prepared");
  assert.equal(sha(fs.readFileSync(vault + "/" + paths[1])), beforeRestart[paths[1]]);
  report.checks.push("Cancelling generated Recall output preserves the Markdown and prepared payload");
  await ev(
    "window.rc=plugin.batch.recall();window.refresh=rc.refreshNote.bind(rc);rc.refreshNote=async()=>'blocked';void 0",
  );
  await close();
  await latest();
  const item = async (path) => {
    await ev(
      `[...document.querySelectorAll('.rb-row')].find(e=>e.textContent.includes(${JSON.stringify(path)})).querySelector('button').click();void 0`,
    );
    await pause(160);
  };
  await item(paths[1]);
  await w("!!document.querySelector('.rb-preview')");
  await picture("saved-preview");
  await click("Apply saved result");
  await box();
  await review();
  await w("!plugin.batch.active");
  assert.equal((await first()).events[1][0].at(-1), "saved");
  assert.equal(report.providerRequests.length, 2);
  const written = fs.readFileSync(vault + "/" + paths[1]);
  await close();
  main = await restartBatchHost();
  await latest();
  await item(paths[1]);
  await picture("local-import");
  await click("Retry Recall import");
  await box();
  await w("!plugin.batch.active");
  assert.deepEqual(fs.readFileSync(vault + "/" + paths[1]), written);
  assert.equal(report.providerRequests.length, 2);
  assert.equal((await first()).events[1][0].at(-1), "success");
  report.checks.push(
    "Saved payload apply and Recall import produce zero network calls; Markdown is byte-identical across import",
  );
  await close();
  await latest();
  await click("Continue");
  await click("Review and confirm");
  await box();
  await review();
  await w("!plugin.batch.active");
  assert.equal(report.providerRequests.length, 3);
  assert.equal((await first()).head.done, 3);
  await close();
  await latest();
  await picture("completed");
  await close();
  const schedules = () =>
    Object.fromEntries(
      Object.values(
        JSON.parse(fs.readFileSync(pluginDir + "/recall/cards.json", "utf8"))
          .cards,
      ).map((c) => [c.id, c.schedule]),
    );
  const beforeSupplement = schedules();
  await startPicker(true);
  await picture("supplement-consent");
  await box();
  for (const _ of paths) await review();
  await w("!plugin.batch.active");
  assert.equal((await first(1)).head.done, 3);
  assert.equal(report.providerRequests.length, 6);
  const supplemented = paths.map((path) =>
    fs.readFileSync(vault + "/" + path, "utf8"),
  );
  for (const body of supplemented) {
    assert(body.startsWith(note));
    assert.equal(body.split("What retains work?::A journal.").length, 2);
    assert.equal(body.split("Which effect is local?::Import.").length, 2);
  }
  await close();
  await startPicker(true);
  await box();
  await w("!plugin.batch.active");
  assert.deepEqual(
    paths.map((path) => fs.readFileSync(vault + "/" + path, "utf8")),
    supplemented,
  );
  assert.equal(report.providerRequests.length, 9);
  const afterSupplement = schedules();
  for (const [id, s] of Object.entries(beforeSupplement))
    assert.deepEqual(afterSupplement[id], s);
  report.schedules = {
    beforeCount: Object.keys(beforeSupplement).length,
    afterCount: Object.keys(afterSupplement).length,
    preserved: sha(JSON.stringify(beforeSupplement)),
  };
  assert((await first(2)).events.every((r) => r[0].at(-1) === "no-new"));
  report.checks.push(
    "Two separate supplement jobs; exact duplicates filtered, all duplicate response writes zero bytes",
  );
  await close();
  await history();
  await picture("history");
  await click("Open");
  await ev("app.changeTheme('moonstone');void 0");
  await pause(160);
  await picture("detail-light");
  await ev("window.electronWindow.setContentSize(390,800);void 0");
  await w("innerWidth===390");
  await picture("detail-390");
  await check(
    "No detail overflow at 390 px",
    "document.querySelector('.veynrel-batch-surface').scrollWidth<=document.querySelector('.veynrel-batch-surface').clientWidth+1",
  );
  await key("Escape", "Escape", 27);
  report.runs = [await first(), await first(1), await first(2)];
  report.fixtureBytes = {
    before: beforeRestart,
    after: Object.fromEntries(
      paths.map((path, i) => [path, sha(supplemented[i])]),
    ),
  };
}
