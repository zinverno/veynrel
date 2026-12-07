import assert from "node:assert/strict";
const q = JSON.stringify;
export async function probeInbox({
  phase,
  ev,
  wait,
  pass,
  picture,
  analyze,
  click,
  select,
  restart,
  count,
  paths,
  cases,
  requests,
  providerUrl,
  main,
  recheck,
  pendingReply,
}) {
  const [idea, concept] = paths,
    cache = (path) => "iq.inventory.rows.get(" + q(path) + ")?.metadata";
  const has = async (expr) => wait(expr, main);
  const rejects = (label, expr) =>
    pass(
      label,
      "(async()=>{try{await " + expr + ";return false}catch{return true}})()",
    );
  const current = (p) => "iq.store.records.get(" + q(p) + ").revision";
  const add = async (p, text) => {
    await ev("app.vault.create(" + q(p) + "," + q(text) + ").then(()=>true)");
    await has(cache(p));
  };
  await has(
    "iq.paths().length===14&&[...iq.inventory.rows.values()].every(r=>r.metadata)",
  );
  if (phase === "keyboard") {
    const search = "document.querySelector('[data-inbox=search]')";
    const title = "document.querySelector('[data-inbox=title]')";
    const type = (text) => main.send("Input.insertText", { text });
    await ev(search + ".focus()");
    for (const letter of "Atlas") await type(letter);
    await pass("Typing filters with the real input focused", "document.activeElement===" + search + "&&document.activeElement.value==='Atlas'");
    await ev(search + ".setSelectionRange(1,3,'backward');iv.render()");
    await pass("Refresh preserves both ends and direction of a selected search range", "document.activeElement.selectionStart===1 && document.activeElement.selectionEnd===3 && document.activeElement.selectionDirection==='backward'");
    await ev(search + ".select()");
    await main.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
    await main.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
    await ev("document.querySelector('.inbox-row input:not(:disabled)').focus()");
    for (const type of ["keyDown", "keyUp"]) await main.send("Input.dispatchKeyEvent", { type, key: " ", code: "Space", windowsVirtualKeyCode: 32 });
    await pass("Space selects the focused row and preserves its checkbox focus", "document.activeElement.matches('.inbox-row input:checked') && document.querySelectorAll('.inbox-row input:checked').length===1");
    await select(idea);
    await click("manual");
    await has("!!" + title);
    await ev(title + ".focus();" + title + ".select()");
    await type("AB");
    await ev(title + ".setSelectionRange(1,1)");
    await type("1"); await type("2");
    await pass("Editing inside a title preserves insertion position", "document.activeElement===" + title + " && document.activeElement.value==='A12B' && document.activeElement.selectionStart===3");
    await picture("keyboard-title");
    return;
  }
  if (phase === "rules") {
    const gate = () =>
      ev("iq.prepare([" + q(idea) + "]).then(r=>{window.ticket=r})");
    const revoked = (label) => rejects(label, "iq.run(ticket,true)");
    const file = "Шаблоны/Понятие.md";
    await gate();
    await ev(
      "(async()=>{const f=app.vault.getFileByPath(" +
        q(file) +
        "),t=await app.vault.read(f);await app.vault.modify(f,t+' changed');await app.vault.modify(f,t)})()",
    );
    await revoked("Template A/B/A");
    await gate();
    await ev(
      "(async()=>{const m=plugin.getLanguageModelSettingsPort(),v=m.get();await m.update({...v,model:'other'},v);await m.update(v,m.get())})()",
    );
    await revoked("Recipient parameters A/B/A");
    await gate();
    await ev(
      "(async()=>{const f=app.vault.getFileByPath('Veynrel Instructions/material-classify.md'),t=await app.vault.read(f);await app.vault.modify(f,t+' changed');await app.vault.modify(f,t)})()",
    );
    await revoked("Bound R08 file A/B/A");
    assert.equal(count(), 0);
    await gate();
    const extra = "00_Входящие/Arrived later.md";
    await add(extra, "ABSTAIN");
    assert.deepEqual(await ev("ticket.items.map(i=>i.path)"), [idea]);
    await revoked("New arrival cannot expand an approved list");
    await analyze(extra);
    assert.equal(await ev("iq.status(" + q(extra) + ")"), "unclassified");
    const path = paths[8];
    await ev(
      "(async()=>{const r=iq.registry;await r.confirm(await r.prepare('connect','Служебное/Conflict.md'),new AbortController().signal)})()",
    );
    await ev("iq.refresh()");
    await analyze(path);
    await pass(
      "Competing rules remain unresolved",
      "iq.status(" + q(path) + ")==='conflict'",
    );
    await select(path);
    await click("preview");
    await has("!iv.working&&iv.proposal?.route.status==='conflict'");
    await picture("conflict");
    await click("rule");
    await has("!iv.working&&iv.proposal?.route.status==='resolved'");
    await click("save");
    await has("!iv.working&&iq.status(" + q(path) + ")==='ready'");
    await analyze(concept);
    const saved = await ev("iq.store.records.get(" + q(concept) + ").template");
    assert.equal(saved, file);
    await ev(
      "(async()=>{const f=app.vault.getFileByPath(" +
        q(file) +
        ");window.originalTemplate=await app.vault.read(f);await app.vault.modify(f,originalTemplate+'revision')})()",
    );
    await rejects(
      "Saved template digest changed",
      "iq.prepareHandoff(" + q(concept) + "," + current(concept) + ")",
    );
    await ev("iq.recheck(" + q(concept) + "," + current(concept) + ",true)");
    await ev(
      "app.vault.modify(app.vault.getFileByPath(" +
        q(file) +
        "),originalTemplate)",
    );
    await restart();
    await rejects(
      "Changed authority blocks reuse",
      "iq.recheck(" + q(extra) + "," + current(extra) + ")",
    );
    await ev(
      "(async()=>{const r=iq.registry;await r.confirm(await r.prepare('connect','Служебное/Правила.md'),new AbortController().signal)})()",
    );
    await ev("iq.refresh()");
    await recheck(extra);
    await pass(
      "Unclassified and explicit rule selection survive restart",
      "iq.status(" +
        q(extra) +
        ")==='unclassified'&&iq.store.records.get(" +
        q(path) +
        ").rule==='atlas-idea'",
    );
    assert.equal(count(), 3);
    return;
  }
  if (phase === "lifecycle") {
    const held = "00_Входящие/Held.md";
    await add(held, "HOLD");
    await ev(
      "iq.prepare([" +
        q(held) +
        "," +
        q(idea) +
        "]).then(r=>{window.t=r;window.inflight=iq.run(r).catch(()=>{})})",
    );
    const release = await pendingReply();
    await rejects(
      "Duplicate run cannot send a second request",
      "iq.run(t,true)",
    );
    await rejects(
      "Preparation during a running batch refused",
      "iq.prepare([" + q(idea) + "])",
    );
    await ev("app.plugins.disablePlugin('ai-knowledge-hub')");
    await release();
    await ev("inflight");
    await pass(
      "Unload aborts sessions and releases subscriptions",
      "iq.disposed&&!iq.listeners.size&&!iq.sessions.size&&!iq.progress",
    );
    await ev("app.plugins.enablePlugin('ai-knowledge-hub')");
    await ev(
      "window.plugin=app.plugins.plugins['ai-knowledge-hub'];window.old=iq;window.iq=plugin.getInbox();iq.refresh()",
    );
    await pass(
      "New owner sees unknown dispatch and no automatic transport",
      "iq!==old && iq.status(" +
        q(held) +
        ")==='unknown-dispatch'&&iq.remaining().includes(" +
        q(idea) +
        ")&&!iq.progress",
    );
    assert.equal(count(), 1);
    return;
  }
  if (phase === "semantic") {
    await ev(
      "plugin.getSemanticSettingsPort().update({...plugin.settings.semantic,enabled:true,embeddingProvider:'ollama',embeddingModel:'overview-synthetic',embeddingBaseUrl:" +
        q(providerUrl) +
        "})",
    );
    await ev("plugin.getSemanticController().prepareSearch()");
    await ev("plugin.getSemanticController().refreshSemanticStatus()");
    await has("!!plugin.getSemanticController().classificationContext()");
    await select(idea);
    await click("preview");
    await has("!!iv.session?.readyCatalog&&!iv.working");
    await click("related");
    await has("iv.session.candidates.length>0&&!iv.working");
    await pass(
      "Local related reads only verified, unchecked excerpts",
      "iv.session.candidates.every(c=>c.method==='local'&&!c.selected&&c.saved.content.slice(c.start,c.end)===c.quote)",
    );
    assert.equal(requests.length, 0);
    await picture("indexed-related");
    await ev(
      "document.querySelector('.inbox-detail label.inbox-checkbox input').click();void 0",
    );
    await click("analyze");
    await has("!!document.querySelector('[data-inbox=send]')");
    const body = await ev(
      "JSON.parse(document.querySelector('.veynrel-inbox-dialog pre').textContent)",
    );
    assert.deepEqual(
      JSON.parse(body.messages[1].content).context.map((c) => c.id),
      ["E1"],
    );
    await ev(
      "document.querySelector('.veynrel-inbox-dialog input').click();document.querySelector('[data-inbox=send]').click();void 0",
    );
    await has("!iv.working&&!iq.progress");
    assert.equal(count(), 1);
    assert.deepEqual(requests[0].payload, body);
    const restored = await ev(
      "iq.prepareHandoff(" + q(idea) + "," + current(idea) + ")",
    );
    assert.equal(restored.context[0].method, "local");
    assert.equal(restored.proposal.related[0].method, "local");
    const p = "00_Входящие/Unindexed.md";
    await add(p, "Synthetic unindexed material.");
    await select(p);
    await click("preview");
    await has("!!iv.session?.readyCatalog&&!iv.working");
    await click("related");
    await has("!!document.querySelector('[data-inbox=send]')");
    await picture("embedding-consent");
    await click("cancel");
    assert.equal(requests.length, 1);
    await has("!iv.working");
    await click("related");
    await has("!!document.querySelector('[data-inbox=send]')");
    await ev(
      "document.querySelector('.veynrel-inbox-dialog input').click();document.querySelector('[data-inbox=send]').click();void 0",
    );
    await has("!iv.working&&iv.session.candidates.length>0");
    assert.equal(requests.length, 2);
    assert.equal(requests.at(-1).path, "/api/embed");
    await pass(
      "Embedding result remains unchecked",
      "iv.session.candidates.every(c=>!c.selected&&c.method==='embedding')",
    );
    await picture("embedding-results");
    return;
  }
  if (phase === "gates") {
    await ev(
      "window.f=app.vault.getFileByPath(iq.registry.path);window.originalRules=null;void 0",
    );
    await ev("app.vault.read(f).then(x=>{originalRules=x})");
    const rewrite = async (txt) => {
      await ev("app.vault.modify(f," + q(txt) + ")");
      await ev("iq.refresh()");
    };
    const orig = await ev("originalRules"),
      legacy =
        "---\nveynrel-service: organization-registry\n---\n\n\x60\x60\x60veynrel-organization\n" +
        JSON.stringify({
          version: 1,
          profile: { version: 1, categories: [] },
          conventions: [],
          tags: [],
        }) +
        "\n\x60\x60\x60\n";
    for (const [name, txt] of [
      ["invalid", "bad registry"],
      ["legacy", legacy],
      ["missing", orig.replace('"inbox": "00_Входящие"', '"inbox": "Absent"')],
      [
        "unsafe",
        orig.replace('"inbox": "00_Входящие"', '"inbox": "../outside"'),
      ],
    ]) {
      await rewrite(txt);
      await has("iq.state==='setup'");
      await pass(
        name + " requires explicit configuration",
        "iq.state==='setup'&&!iq.inventory.rows.size",
      );
    }
    await picture("setup");
    await ev("app.vault.createFolder('Fresh Inbox').then(()=>true)");
    await rewrite(
      orig.replace('"inbox": "00_Входящие"', '"inbox": "Fresh Inbox"'),
    );
    await has("iq.state==='ready'&&iq.inventory.folder==='Fresh Inbox'");
    await picture("empty");
    assert.equal(await ev("iq.paths().length"), 0);
    await rewrite(orig);
    await has("iq.state==='ready'&&iq.inventory.folder==='00_Входящие'");
    await ev(
      "window.extra=app.workspace.getLeaf('split');extra.setViewState({type:'veynrel-health',active:true})",
    );
    await ev("extra.view.openInbox();void 0");
    await has("extra.view.incoming?.owner===iq");
    await ev("extra.detach();void 0");
    await ev(
      "window.pop=app.workspace.getLeaf('window');pop.setViewState({type:'veynrel-health',active:true})",
    );
    await ev("pop.view.openInbox();void 0");
    await has(
      "pop.view.incoming?.owner===iq && pop.view.incoming.element.ownerDocument!==document",
    );
    await ev("pop.detach();void 0");
    await click("metric-new");
    await pass("Metric and filter agree", "iv.filter==='new'&&!iv.page");
    await ev(
      "(()=>{const e=iv.element.querySelector('[data-inbox=search]');e.value='Atlas';e.dispatchEvent(new Event('input',{bubbles:true}))})()",
    );
    await pass(
      "Search narrows real paths",
      "iv.element.querySelectorAll('.inbox-row').length>0 && [...iv.element.querySelectorAll('[data-path]')].every(b=>b.dataset.path.includes('Atlas'))",
    );
    await pass(
      "Split and popout detach keep the original owner",
      "plugin.getInbox()===iq && !iq.disposed",
    );
    assert.equal(count(), 0);
    return;
  }
  await pass(
    "Private and adjacent paths excluded",
    "iq.paths().every(p=>p.startsWith('00_Входящие/')&&!p.includes('/.')&&!p.endsWith('/Служебная.md'))",
  );
  const duplicate = "00_Входящие/Telegram/Повторная доставка.md";
  await select(duplicate);
  await pass(
    "Duplicate IDs are visible, ordinary notes require no ID",
    "iv.element.innerText.includes('Another item declares')&&iq.inventory.rows.get(" +
      q(idea) +
      ").sourceId===iq.inventory.rows.get(" +
      q(duplicate) +
      ").sourceId&&!iq.inventory.rows.get(" +
      q(paths[6]) +
      ").sourceId",
  );
  await picture("duplicate");
  const ogg = "00_Входящие/Telegram/Голосовое 08-15.ogg";
  await select(ogg);
  await picture("unsupported");
  await rejects("Audio cannot enter consent", "iq.prepare([" + q(ogg) + "])");
  for (const ext of ["png", "pdf"]) {
    const p = "00_Входящие/Fixture." + ext;
    await ev(
      "app.vault.createBinary(" +
        q(p) +
        ",new Uint8Array([0,5,7]).buffer).then(()=>true)",
    );
    await pass(
      ext + " metadata only",
      "iq.status(" + q(p) + ")==='unsupported'",
    );
  }
  await rejects(
    "Embed-only Markdown cannot be dispatched",
    "iq.prepare(['00_Входящие/Только вложение.md'])",
  );
  await rejects(
    "Over 20 items rejected before preparation",
    "iq.prepare(Array.from({length:21},(_,i)=>'p'+i))",
  );
  for (const c of cases.slice(0, 8)) {
    await analyze(c.path);
    const status = await ev("iq.status(" + q(c.path) + ")");
    assert.equal(
      status,
      c.expected_status === "ambiguous" ? "ambiguous" : "ready",
    );
    if (c.expected_folder) {
      const out = await ev(
        "iq.prepareHandoff(" + q(c.path) + "," + current(c.path) + ")",
      );
      assert.equal(out.proposal.route.folder, c.expected_folder);
      assert.deepEqual(
        out.proposal.basis.evidence,
        c.response.primary.evidence,
      );
    }
  }
  const amb = paths[7];
  await select(amb);
  await click("preview");
  await has("!iv.working&&!!iv.session?.result");
  await picture("ambiguous");
  const p = "00_Входящие/Temporary.md";
  await add(p, "HTTP");
  await rejects(
    "HTTP exception recorded",
    "(async()=>{const r=await iq.prepare([" + q(p) + "]);await iq.run(r)})()",
  );
  await pass(
    "HTTP failure does not become ready",
    "iq.status(" + q(p) + ")==='failed'",
  );
  const partial = "00_Входящие/Incomplete.md";
  await add(partial, "PARTIAL");
  await rejects(
    "Truncation recorded",
    "(async()=>{const r=await iq.prepare([" +
      q(partial) +
      "]);await iq.run(r)})()",
  );
  await pass(
    "Incomplete is distinct from failure",
    "iq.status(" + q(partial) + ")==='incomplete'",
  );
  await ev("iq.defer(" + q(concept) + ",true," + current(concept) + ")");
  const calls = count();
  await restart();
  await pass(
    "Deferred, failed, incomplete survived restart",
    "iq.status(" +
      q(concept) +
      ")==='deferred'&&iq.status(" +
      q(p) +
      ")==='failed'&&iq.status(" +
      q(partial) +
      ")==='incomplete'",
  );
  await ev("iq.defer(" + q(concept) + ",false," + current(concept) + ")");
  await recheck(amb);
  await recheck(idea);
  const hand = await ev(
    "iq.prepareHandoff(" + q(idea) + "," + current(idea) + ")",
  );
  await ev(
    "iq.prepareHandoff(" +
      q(idea) +
      "," +
      current(idea) +
      ").then(x=>{x.proposal.fields.title='tampered'})",
  );
  assert.equal(
    (await ev("iq.prepareHandoff(" + q(idea) + "," + current(idea) + ")"))
      .proposal.fields.title,
    hand.proposal.fields.title,
  );
  const collide = hand.proposal.route.path;
  await ev("app.vault.create(" + q(collide) + ",'Occupied').then(()=>true)");
  await rejects(
    "Collision blocks a previously ready handoff",
    "iq.prepareHandoff(" + q(idea) + "," + current(idea) + ")",
  );
  await ev("app.vault.delete(app.vault.getFileByPath(" + q(collide) + "))");
  await ev(
    "window.src=app.vault.getFileByPath(" +
      q(idea) +
      ");app.vault.read(src).then(x=>{window.base=x})",
  );
  await ev("iq.prepare([" + q(idea) + "]).then(r=>{window.frozen=r})");
  await ev(
    "app.vault.modify(src,base+' edit').then(()=>app.vault.modify(src,base))",
  );
  await rejects("A/B/A revokes frozen request", "iq.run(frozen,true)");
  await rejects(
    "Changed identity rejects handoff",
    "iq.prepareHandoff(" + q(idea) + "," + current(idea) + ")",
  );
  await select(idea);
  await picture("stale");
  await ev("app.vault.rename(src,'00_Входящие/Renamed.md')");
  await pass(
    "Renamed source is orphaned",
    "iq.status(" +
      q(idea) +
      ")==='orphan'&&iq.status('00_Входящие/Renamed.md')==='new'",
  );
  await ev(
    "app.vault.delete(src).then(()=>app.vault.create(" +
      q(idea) +
      ",base)).then(()=>true)",
  );
  await rejects(
    "Recreated path cannot inherit a proposal",
    "iq.prepareHandoff(" + q(idea) + "," + current(idea) + ")",
  );
  await ev("iq.forget(" + q(p) + "," + current(p) + ")");
  await pass(
    "Explicit clear affects only one history record",
    "!iq.store.records.has(" +
      q(p) +
      ")&&iq.store.records.has(" +
      q(concept) +
      ")&&!!app.vault.getFileByPath(" +
      q(p) +
      ")",
  );
  assert.equal(count(), calls);
}
