import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const sha = (b) => createHash("sha256").update(b).digest("hex");
export async function runOrganizationApply({
  phase,
  ev,
  waitFor,
  picture,
  manual,
  click,
  select,
  restart,
  report,
  vault,
  paths,
  cases,
  requests,
  pluginDir,
  consent,
  agree,
}) {
  const q = JSON.stringify,
    [source] = paths;
  const btn = (k) => '[data-org-apply="' + k + '"]';
  const action = async (k) => {
    if (k === "apply")
      (report.confirmations ??= []).push(
        await ev(
          "document.querySelector('[data-org-apply=apply]')?.closest('.modal-content').innerText",
        ),
      );
    await waitFor(
      "!!document.querySelector(" + q(btn(k) + ":not(:disabled)") + ")",
    );
    await ev("document.querySelector(" + q(btn(k)) + ").click();void 0");
  };
  const text = () => ev("document.querySelector('.modal-content')?.innerText");
  const modal = () =>
    waitFor("!!document.querySelector('[data-org-apply=review]')");
  const open = async (p) => {
    await waitFor(
      "!iv.working&&iq.state==='ready'&&!!document.querySelector(" +
        q("[data-path=" + q(p) + "]") +
        ")",
    );
    await select(p);
    await click("prepare-changes");
    await modal();
  };
  const close = () =>
    ev(
      "app.workspace.activeLeaf;[...document.querySelectorAll('.modal-close-button')].at(-1)?.click();void 0",
    );
  const tree = () =>
    Object.fromEntries(
      fs
        .readdirSync(vault, { recursive: true })
        .map(String)
        .filter(
          (p) =>
            !p.startsWith(".obsidian/") &&
            fs.statSync(vault + "/" + p).isFile(),
        )
        .sort()
        .map((p) => [p, sha(fs.readFileSync(vault + "/" + p))]),
    );
  const origin = tree();
  const oracle = (wanted) =>
    assert.deepEqual(tree(), Object.fromEntries(Object.entries(wanted).sort()));
  const title = "Verified organization decision",
    dst = cases[0].expected_folder + "/" + title + ".md",
    before = fs.readFileSync(vault + "/" + source);
  await waitFor("[...iq.inventory.rows.values()].every(r=>r.metadata)");
  const prepareManual = async (p = source, t = title) => {
    await manual(p, "idea", "Atlas", t);
    await waitFor("!iv.working");
  };
  const history = async () => {
    await ev(
      "app.commands.executeCommandById('ai-knowledge-hub:consolidation-operation-history');void 0",
    );
    await waitFor(
      "!!document.querySelector('[data-history-group^=organization]')",
    );
  };
  const settled = () =>
    waitFor("!!document.querySelector('[data-org-apply=close]')");
  const verifyNoTransport = () => {
    assert.equal(requests.length, 0);
    report.checks.push(
      "Independent filesystem oracle and zero transport calls",
    );
  };
  if (phase === "apply-ai") {
    await consent([source]);
    await agree();
    await waitFor(
      "!iv.working&&!iq.progress&&iq.status(" + q(source) + ")==='ready'",
    );
    assert.equal(requests.length, 1);
    await open(source);
    await action("review");
    oracle(origin);
    await action("apply");
    await settled();
    const dest =
      cases[0].expected_folder + "/" + cases[0].response.primary.title + ".md";
    const expected = { ...origin, [dest]: origin[source] };
    delete expected[source];
    oracle(expected);
    await action("close");
    await restart();
    await history();
    await action("undo");
    await modal();
    await action("review");
    await action("apply");
    await settled();
    oracle(origin);
    assert.equal(requests.length, 1);
    report.checks.push(
      "One explicit classifier request to loopback; zero Apply, restart or Undo requests",
    );
    return;
  }
  if (phase === "apply-subset") {
    const [a, b] = paths,
      base = cases[0].expected_folder,
      da = base + "/Reviewed subset A.md",
      db = base + "/Reviewed subset B.md";
    await waitFor("[...iq.inventory.rows.values()].every(r=>r.metadata)");
    await prepareManual(a, "Reviewed subset A");
    await manual(b, "idea", "Atlas", "Reviewed subset B");
    await ev(
      "app.vault.create(" + q(db) + ",'Occupied before review').then(()=>true)",
    );
    for (const p of [a, b])
      await ev(
        "(()=>{const input=document.querySelector(" +
          q('[data-path="' + p + '"]') +
          ").parentElement.querySelector('input');if(!input.checked)input.click()})();void 0",
      );
    await click("prepare-batch");
    await modal();
    assert(
      await ev("document.querySelector('[data-org-apply=review]').disabled"),
    );
    await picture("blocked-subset");
    await ev(
      "document.querySelector(" +
        q('.oa-rows input[aria-label="' + b + '"]') +
        ").click();void 0",
    );
    await action("review");
    const confirmation = await ev(
      "document.querySelector('[data-org-apply=apply]').closest('.modal-content').innerText",
    );
    report.confirmations = [confirmation];
    assert(confirmation.includes(da) && confirmation.includes(b));
    await picture("excluded-subset-confirm");
    const frozen = tree();
    assert.equal(frozen[a], origin[a]);
    assert.equal(frozen[b], origin[b]);
    await action("apply");
    await waitFor("!!document.querySelector('[data-org-apply=close]')");
    const expected = { ...frozen, [da]: origin[a] };
    delete expected[a];
    assert.deepEqual(tree(), expected);
    await action("close");
    await ev(
      "window.sa=plugin.safeApply.organization;(async()=>{const r=(await sa.history())[0];await sa.undo(await sa.undoReview(r.id,()=>true))})()",
    );
    await ev("app.vault.delete(app.vault.getFileByPath(" + q(db) + "))");
    assert.deepEqual(tree(), origin);
    const dst = base + "/Copy with backlink.md",
      body = "Exact copied material";
    await ev(
      "(async()=>{const s=iq.session();try{s.paste(" +
        q(body) +
        ");await s.prepareCatalog();await s.resolveProposal({typeId:'idea',projectId:'Atlas',title:'Copy with backlink'});const review=await sa.review({label:'Pasted material',read:async()=>({proposal:await s.organizationProposal(),text:s.text})},false,()=>true);await sa.apply([review],()=>false,()=>{})}finally{iq.release(s)}})()",
    );
    const copied = { ...origin, [dst]: sha(Buffer.from(body)) };
    assert.deepEqual(tree(), copied);
    await ev(
      "app.vault.create('New dependency.md','[[Copy with backlink]]').then(()=>true)",
    );
    await waitFor(
      "!!app.metadataCache.getFileCache(app.vault.getFileByPath('New dependency.md'))?.links?.length",
    );
    const pre = tree();
    const refused = await ev(
      "(async()=>{const r=(await sa.history()).find(x=>x.record.plan.action==='create');try{await sa.undoReview(r.id,()=>true);return false}catch(e){return e.message}})()",
    );
    assert.equal(refused, "links");
    assert.deepEqual(tree(), pre);
    await ev("app.vault.delete(app.vault.getFileByPath('New dependency.md'))");
    await waitFor("!app.metadataCache.resolvedLinks['New dependency.md']");
    await ev(
      "(async()=>{const r=(await sa.history()).find(x=>x.record.plan.action==='create');await sa.undo(await sa.undoReview(r.id,()=>true))})()",
    );
    assert.deepEqual(tree(), {
      ...origin,
      [".trash/Copy with backlink.md"]: copied[dst],
    });

    report.checks.push(
      "Blocked batch member required explicit exclusion; only the named file changed",
      "New backlink blocked Undo-create, fresh consent after fixture cleanup restored the reviewed trash path",
    );
    verifyNoTransport();
    return;
  }
  await prepareManual(
    source,
    phase.startsWith("apply-in-place")
      ? source.split("/").pop().slice(0, -3)
      : title,
  );
  await picture("01-inbox-proposal");
  if (phase.startsWith("apply-in-place")) {
    await open(source);
    await action("format");
    await modal();
    assert(
      !(await ev("document.querySelector('[data-org-apply=review]').disabled")),
      await text(),
    );
    await action("review");
    await action("apply");
    await settled();
    const after = tree();
    assert.notEqual(after[source], origin[source], await text());
    oracle({ ...origin, [source]: after[source] });
    await action("close");
    await restart();
    await waitFor("iq.status(" + q(source) + ")==='organized'");
    await picture("in-place-restart");
    await history();
    await action("undo");
    await modal();
    await action("review");
    await action("apply");
    await settled();
    oracle(origin);
    verifyNoTransport();
    return;
  }
  if (phase === "apply-single" || phase === "apply-undo") {
    await open(source);
    assert(
      !(await ev("document.querySelector('[data-org-apply=review]').disabled")),
      await text(),
    );
    await picture("02-move-only");
    await action("format");
    await modal();
    await picture("03-format-diff");
    await action("tab-1");
    await picture("04-affected-files");
    await action("tab-2");
    await action("tab-0");
    await ev("app.changeTheme('moonstone');void 0");
    await picture("20-light");
    await ev("window.electronWindow.setContentSize(390,800);void 0");
    await picture("19-narrow");
    assert(
      await ev(
        "document.querySelector('.veynrel-organization-apply').scrollWidth<=innerWidth&&document.querySelector('.veynrel-organization-apply .modal-content').scrollWidth<=document.querySelector('.veynrel-organization-apply .modal-content').clientWidth+1",
      ),
    );
    await ev(
      "window.electronWindow.setContentSize(1100,820);app.changeTheme('obsidian');void 0",
    );
    await ev("window.electronWindow.setContentSize(1280,820);void 0");
    await waitFor("innerWidth===1280");
    await action("review");
    await picture("07-confirm");
    assert(await ev("document.activeElement?.dataset.orgApply==='apply'"));
    oracle(origin);
    await action("apply");
    await settled();
    assert.equal(fs.existsSync(vault + "/" + source), false, await text());
    const after = fs.readFileSync(vault + "/" + dst);
    assert(
      after.includes(
        before.subarray(before.indexOf(Buffer.from("---\n\n")) + 5),
      ),
    );
    assert.notEqual(sha(after), sha(before));
    const expected = { ...origin, [dst]: sha(after) };
    delete expected[source];
    oracle(expected);
    report.checks.push(
      "Exactly one original path removed and one reviewed formatted destination created",
    );
    report.hashes = { source: sha(before), after: sha(after) };
    await picture("16-preference-optin");
    assert.equal(
      await ev("document.querySelector('[data-org-apply=opt-in]').checked"),
      false,
    );
    await action("opt-in");
    await action("save-preference");
    await waitFor(
      "document.querySelector('[data-org-apply=save-preference]').disabled",
    );
    await action("close");
    await history();
    await picture("13-history");
    await action("undo");
    await modal();
    if (phase === "apply-undo") {
      await picture("14-undo");
      assert(
        !(await ev(
          "document.querySelector('[data-org-apply=review]').disabled",
        )),
        await text(),
      );
      await ev(
        "app.vault.process(app.vault.getFileByPath(" +
          q(dst) +
          "),t=>t+'\\nEdited later.\\n')",
      );
      await action("review");
      await action("apply");
      await settled();
      await picture("15-undo-conflict");
      assert(
        fs.readFileSync(vault + "/" + dst, "utf8").endsWith("Edited later.\n"),
      );
      assert(!fs.existsSync(vault + "/" + source));
      report.checks.push(
        "Late edit preserved, inverse made zero Markdown changes",
      );
      // Restore fixture after recording the refused operation, separately from plugin mutations.
      await ev(
        "app.vault.modify(app.vault.getFileByPath(" +
          q(dst) +
          ")," +
          q(after.toString()) +
          ")",
      );
      await action("close");
      await ev(
        "app.vault.rename(app.vault.getFileByPath(" +
          q(dst) +
          ")," +
          q(source) +
          ")",
      );
      await ev(
        "app.vault.modify(app.vault.getFileByPath(" +
          q(source) +
          ")," +
          q(before.toString()) +
          ")",
      );
    } else {
      await action("review");
      await action("apply");
      await settled();
      assert.equal(
        await ev(
          "document.querySelector('.modal-title:last-of-type')?.textContent!==''",
        ),
        true,
      );
      await picture("undo-result");
    }
    if (phase === "apply-single") {
      await action("close");
      await close();
      await waitFor("!document.querySelector('.veynrel-organization-apply')");
      await ev(
        "app.commands.executeCommandById('ai-knowledge-hub:veynrel-open-vault-rules');void 0",
      );
      for (const k of ["all-routes", "organization-preferences"]) {
        const selector = '[data-or-action="' + k + '"]';
        await waitFor("!!document.querySelector(" + q(selector) + ")");
        await ev("document.querySelector(" + q(selector) + ").click();void 0");
      }
      await waitFor("!!document.querySelector('[data-org-apply=edit]')");
      await picture("17-manage-preferences");
      await action("disable");
      await waitFor(
        "!document.querySelector('[data-org-apply=disable]')&&!!document.querySelector('[data-org-apply=edit]')",
      );
      await action("edit");
      await waitFor("!!document.querySelector('[data-org-apply=disable]')");
      await action("delete");
      await waitFor("!document.querySelector('[data-org-apply=edit]')");
    }
    oracle(origin);
    verifyNoTransport();
    return;
  }
  const service = "plugin.safeApply.organization";
  const getRows = () =>
    ev(
      service +
        ".history().then(rs=>rs.map(r=>({id:r.id,state:r.state,undo:r.undo,remaining:r.record?.remaining})))",
    );
  const persisted = () =>
    fs.readdirSync(pluginDir + "/consolidation-organization-operations");
  const fixtureReset = async (p, d, data) => {
    await ev(
      "app.vault.rename(app.vault.getFileByPath(" + q(d) + ")," + q(p) + ")",
    );
    await ev(
      "app.vault.modify(app.vault.getFileByPath(" + q(p) + ")," + q(data) + ")",
    );
  };
  if (phase === "apply-batch" || phase === "apply-partial") {
    const selected = paths.slice(0, 3),
      titles = [title, "Second reviewed decision", "Third reviewed decision"];
    for (let i = 1; i < 3; i++) await prepareManual(selected[i], titles[i]);
    for (const path of selected)
      await ev(
        "(()=>{const e=document.querySelector('[data-path='+" +
          q(q(path)) +
          "+']').parentElement.querySelector('input');if(!e.checked)e.click()})();void 0",
      );
    await click("prepare-batch");
    await modal();
    await picture("08-batch-review");
    await action("review");
    await picture("09-batch-confirm");
    oracle(origin);
    // Pause after the first durable receipt so the actual Stop control is reachable on fast machines.
    await ev(
      "window.orgMark=" +
        service +
        ".journal.mark.bind(" +
        service +
        ".journal);" +
        service +
        ".journal.mark=async(...args)=>{await orgMark(...args);if(!window.orgOnce){window.orgOnce=true;await new Promise(r=>window.orgRelease=r)}};void 0",
    );
    await action("apply");
    await waitFor("typeof orgRelease==='function'");
    await picture("10-progress");
    if (phase === "apply-batch") await action("stop");
    else
      await ev(
        "app.vault.create(" +
          q(cases[0].expected_folder + "/" + titles[1] + ".md") +
          ",'User file').then(()=>true)",
      );
    await ev("orgRelease();void 0");
    await settled();
    await picture("11-partial");
    assert.equal(persisted().length, 1);
    assert(!fs.existsSync(vault + "/" + source));
    for (const p of selected.slice(1)) assert.equal(tree()[p], origin[p]);
    await action("close");
    await restart();
    let rows = await getRows();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].state, "after");
    assert.deepEqual(rows[0].remaining, selected.slice(1));
    if (phase === "apply-batch") {
      await history();
      await action("resume");
      await modal();
      oracle({
        ...Object.fromEntries(
          Object.entries(origin).filter(([p]) => p !== source),
        ),
        [dst]: origin[source],
      });
      await picture("restarted-remainder");
      await action("review");
      await action("apply");
      await settled();
      rows = await getRows();
      assert.equal(rows.filter((r) => r.state === "after").length, 3);
      await action("close");
      for (let i = 0; i < 3; i++)
        await fixtureReset(
          selected[i],
          cases[0].expected_folder + "/" + titles[i] + ".md",
          fs.readFileSync(
            new URL("./fixtures/inbox/vault/" + selected[i], import.meta.url),
            "utf8",
          ),
        );
    } else {
      const occupied = cases[0].expected_folder + "/" + titles[1] + ".md";
      assert.equal(
        fs.readFileSync(vault + "/" + occupied, "utf8"),
        "User file",
      );
      await ev(
        "app.vault.delete(app.vault.getFileByPath(" + q(occupied) + "))",
      );
      await fixtureReset(source, dst, before.toString());
    }
    oracle(origin);
    report.checks.push(
      "Batch exact membership; verified first receipt, unstarted records and restart",
    );
    verifyNoTransport();
    return;
  }
  if (phase.startsWith("apply-recover-")) {
    const boundary = phase.slice("apply-recover-".length);
    await open(source);
    await action("format");
    await modal();
    await action("review");
    if (boundary === "before")
      await ev(
        "app.vault.rename=async()=>{throw Error('fixture before rename')};void 0",
      );
    if (boundary === "mixed")
      await ev(
        "app.vault.process=async()=>{throw Error('fixture after rename')};void 0",
      );
    if (boundary === "after")
      await ev(
        service +
          ".journal.mark=async()=>{throw Error('fixture before mark')};void 0",
      );
    await action("apply");
    await settled();
    const frozen = tree();
    await restart();
    oracle(frozen);
    const rows = await getRows();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].state, boundary);
    await history();
    await picture("12-recovery-" + boundary);
    if (boundary === "mixed") {
      assert.equal(tree()[dst], origin[source]);
      assert.equal(rows[0].undo, false);
    }
    if (boundary === "after") assert.equal(rows[0].undo, true);
    if (boundary !== "before")
      await fixtureReset(source, dst, before.toString());
    oracle(origin);
    report.checks.push(
      "Actual process restart at " +
        boundary +
        " boundary, read-only reconciliation verified by full-tree hashes",
    );
    verifyNoTransport();
    return;
  }
  if (phase === "apply-consent") {
    await open(source);
    await action("review");
    oracle(origin);
    await action("back");
    await action("back");
    oracle(origin);
    await open(source);
    await action("review");
    await close();
    oracle(origin);
    const probe = await ev(
      "(async()=>{const owner=plugin.safeApply,service=owner.organization,path=" +
        q(source) +
        ",rev=iq.store.records.get(path).revision;const ticket=await service.review({label:path,read:async()=>({proposal:(await iq.prepareHandoff(path,rev)).proposal})},false,()=>true);let unlock,started;const held=new Promise(r=>unlock=r),entered=new Promise(r=>started=r);const read=owner.journal.entries.bind(owner.journal);owner.journal.entries=async()=>{started();await held;return read()};const old=owner.history();await entered;const call=()=>service.apply([ticket],()=>false,()=>{});let reason,reused;try{await call()}catch(e){reason=e.reason??e.message}finally{unlock();await old;owner.journal.entries=read}try{await call()}catch(e){reused=e.reason??e.message}return {reason,reused}})()",
    );
    assert.equal(probe.reason, "busy");
    assert.equal(probe.reused, "used");
    oracle(origin);
    await open(source);
    await action("review");
    await restart();
    oracle(origin);
    assert(
      !fs.existsSync(pluginDir + "/consolidation-organization-operations"),
    );
    assert(!(await ev("!!document.querySelector('[data-org-apply=apply]')")));
    report.checks.push(
      "Back, close, restart and concurrent R05 history each performed zero Markdown or organization journal writes; the consumed ticket could not be reused",
    );
    verifyNoTransport();
    return;
  }
  if (phase === "apply-damaged") {
    await open(source);
    await action("review");
    const dir =
      pluginDir +
      "/consolidation-organization-operations/" +
      String("0").repeat(64);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(dir + "/record.json", "{");
    await action("apply");
    await settled();
    oracle(origin);
    await action("close");
    await history();
    await picture("damaged-journal");
    const rows = await getRows();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].state, "damaged");
    assert(!rows[0].undo);
    verifyNoTransport();
    return;
  }
  if (phase === "apply-windows") {
    for (const mode of ["split", "window"]) {
      await open(source);
      await action("review");
      await ev(
        "window.conflictingLeaf=app.workspace.getLeaf(" +
          q(mode) +
          ");conflictingLeaf.openFile(app.vault.getFileByPath(" +
          q(source) +
          "),{state:{mode:'source'}})",
      );
      await waitFor("conflictingLeaf.view.file?.path===" + q(source));
      assert.equal(
        await ev("conflictingLeaf.view.containerEl.ownerDocument!==document"),
        mode === "window",
      );
      await action("apply");
      await settled();
      oracle(origin);
      await picture("refused-" + mode);
      await action("close");
      await ev("conflictingLeaf.detach();void 0");
    }
    verifyNoTransport();
    return;
  }
  if (phase === "apply-links" || phase === "apply-short-links") {
    const short = phase === "apply-short-links";
    const target = short ? "03_Проекты/Atlas/R11 guide.md" : "03_Проекты/Atlas/README.md";
    const link = short ? "R11 guide" : target.slice(0, -3);
    if (short) {
      await ev("app.vault.create(" + q(target) + ", '# Atlas').then(()=>true)");
      await waitFor("!!app.metadataCache.getFileCache(app.vault.getFileByPath(" + q(target) + "))");
    }
    const outgoing = "![[" + link + "#Atlas|Example]]",
      newer = before.toString() + "\n" + outgoing;
    await ev(
      "app.vault.modify(app.vault.getFileByPath(" +
        q(source) +
        ")," +
        q(newer) +
        ")",
    );
    await prepareManual();
    await open(source);
    await action("review");
    await action("apply");
    await settled();
    assert.equal(
      fs.readFileSync(vault + "/" + dst, "utf8"),
      newer,
      await text(),
    );
    assert.equal(
      await ev(
        "app.metadataCache.getFirstLinkpathDest(" +
          q(link) +
          "," +
          q(dst) +
          ")?.path",
      ),
      target,
    );
    await action("close");
    await history();
    await action("undo");
    await modal();
    await action("review");
    await action("apply");
    await settled();
    assert.equal(fs.readFileSync(vault + "/" + source, "utf8"), newer);
    await ev(
      "app.vault.modify(app.vault.getFileByPath(" +
        q(source) +
        ")," +
        q(before.toString()) +
        ")",
    );
    if (short) {
      assert.equal(await ev("app.metadataCache.getFirstLinkpathDest(" + q(link) + "," + q(source) + ")?.path"), target);
      await ev("app.vault.delete(app.vault.getFileByPath(" + q(target) + "))");
    }
    oracle(origin);
    verifyNoTransport();
    return;
  }
  if (phase === "apply-guards") {
    await open(source);
    await action("review");
    await ev("app.vault.create(" + q(dst) + ",'occupied').then(()=>true)");
    await action("apply");
    await settled();
    assert.equal(fs.readFileSync(vault + "/" + dst, "utf8"), "occupied");
    assert.deepEqual(fs.readFileSync(vault + "/" + source), before);
    assert((await text()).includes("occupied"), await text());
    await picture("05-name-conflict");
    await action("close");
    await ev("app.vault.delete(app.vault.getFileByPath(" + q(dst) + "))");
    await open(source);
    await action("review");
    await ev(
      "app.vault.process(app.vault.getFileByPath(" +
        q(source) +
        "),x=>x+'changed')",
    );
    await action("apply");
    await settled();
    await picture("06-stale-source");
    assert(!fs.existsSync(vault + "/" + dst));
    await action("close");
    await ev(
      "app.vault.modify(app.vault.getFileByPath(" +
        q(source) +
        ")," +
        q(before.toString()) +
        ")",
    );
    await prepareManual();
    for (const setting of [true, false]) {
      await ev(
        "app.vault.setConfig('alwaysUpdateLinks'," + setting + ");void 0",
      );
      for (const syntax of [
        "[[" + source.replace(/\.md$/u, "") + "#Heading|alias]]",
        "![[" + source + "#^bloc]]",
        "[note](" + encodeURI(source) + ")",
      ]) {
        await ev(
          "app.vault.create('Dependency.md'," + q(syntax) + ").then(()=>true)",
        );
        await waitFor(
          "!!app.metadataCache.getFileCache(app.vault.getFileByPath('Dependency.md'))?.sections",
        );
        await open(source);
        assert(
          await ev(
            "document.querySelector('[data-org-apply=review]').disabled",
          ),
        );
        await close();
        await ev("app.vault.delete(app.vault.getFileByPath('Dependency.md'))");
      }
    }
    oracle(origin);
    report.checks.push(
      "Occupied destination, stale source, six native link refusals with automatic link updates on and off",
    );
    verifyNoTransport();
    return;
  }
  if (
    [
      "apply-create",
      "apply-selection",
      "apply-selection-stale",
      "apply-saved",
    ].includes(phase)
  ) {
    const pasted = "An independent piece of text to organize.",
      name = "Created from selection",
      newPath = cases[0].expected_folder + "/" + name + ".md";
    if (phase.startsWith("apply-selection")) {
      await ev(
        "window.mdLeaf=app.workspace.getLeaf('split');mdLeaf.openFile(app.vault.getFileByPath('Source.md'),{state:{mode:'source'}})",
      );
      await waitFor("mdLeaf.view.getMode()==='source'");
      await ev(
        "mdLeaf.view.editor.setSelection({line:0,ch:0},{line:0,ch:5});app.workspace.setActiveLeaf(mdLeaf,{focus:true});void 0",
      );
    }
    await ev(
      "app.commands.executeCommandById('ai-knowledge-hub:veynrel-classify-material');void 0",
    );
    const cs = (k) => '[data-classify="' + k + '"]',
      go = async (k) => {
        await waitFor("!!document.querySelector(" + q(cs(k)) + ")");
        await ev("document.querySelector(" + q(cs(k)) + ").click();void 0");
      };
    const set = async (k, v) => {
      await waitFor("!!document.querySelector(" + q(cs(k)) + ")");
      await ev(
        "(()=>{const e=document.querySelector(" +
          q(cs(k)) +
          ");e.value=" +
          q(v) +
          ";e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}))})();void 0",
      );
    };
    if (phase.startsWith("apply-selection")) {
      await go("selection");
      await waitFor(
        "!!app.workspace.getLeavesOfType('veynrel-health').find(l=>l.view.classifier)?.view.classifier.session.selection",
      );
    } else if (phase === "apply-saved") {
      await go("note");
      await waitFor("!!document.querySelector('.prompt-input')");
      await ev(
        "(()=>{const e=document.querySelector('.prompt-input');e.value='Идея для Atlas';e.dispatchEvent(new Event('input',{bubbles:true}))})();void 0",
      );
      await waitFor(
        "document.querySelector('.suggestion-item')?.textContent.includes('Идея для Atlas')",
      );
      await ev("document.querySelector('.suggestion-item').click();void 0");
      await waitFor(
        "!!app.workspace.getLeavesOfType('veynrel-health').find(l=>l.view.classifier)?.view.classifier.session.saved&&!!document.querySelector('[data-classify=manual]:not(:disabled)')",
      );
    } else await set("text", pasted);
    await go("manual");
    await set("typeId", "idea");
    await set("projectId", "Atlas");
    await set("title", name);
    await go("calculate");
    await go("prepare-changes");
    await modal();
    await picture("18-standalone-create");
    await action("review");
    if (phase === "apply-selection-stale") await ev("mdLeaf.detach();void 0");
    oracle(origin);
    await action("apply");
    await settled();
    if (phase === "apply-selection-stale") {
      oracle(origin);
      verifyNoTransport();
      return;
    }
    const bytes =
      phase === "apply-create"
        ? pasted
        : phase === "apply-saved"
          ? before.toString()
          : fs.readFileSync(vault + "/Source.md", "utf8").slice(0, 5);
    assert.equal(
      fs.readFileSync(vault + "/" + newPath, "utf8"),
      bytes,
      await text(),
    );
    await action("close");
    await history();
    await action("undo");
    await modal();
    await action("review");
    await action("apply");
    await settled();
    oracle(
      phase === "apply-saved"
        ? origin
        : { ...origin, [".trash/" + name + ".md"]: sha(Buffer.from(bytes)) },
    );
    report.checks.push(
      "Standalone paste creates only the confirmed file; Undo removes only that exact file",
    );
    verifyNoTransport();
    return;
  }
  throw Error("Unknown organization scenario " + phase);
}
