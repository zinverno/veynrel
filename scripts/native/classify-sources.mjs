import assert from "node:assert/strict";
export async function inspectSources({
  ev,
  s,
  q,
  path,
  requests,
  wait,
  pass,
  picture,
  go,
  set,
  main,
  endpoint,
  connection,
  focus,
}) {
  const signed = async (label) =>
    pass(
      label,
      "(async()=>{try{await " +
        s +
        ".classifyAfterConsent(clTicket);return false}catch{return true}})()",
    );
  const eligible = "Служебное/Обычная заметка.md";
  for (const pathname of [
    "Служебное/Правила.md",
    "Veynrel Instructions/material-classify.md",
    "Шаблоны/Понятие.md",
  ]) {
    await pass(
      "Excluded " + pathname,
      "(async()=>{try{await " +
        s +
        ".selectNote(" +
        q(pathname) +
        ");return false}catch{return true}})()",
    );
  }
  await ev(s + ".selectNote(" + q(eligible) + ")");
  await ev(
    "(async()=>{window.clTicket=await " + s + ".prepareClassification()})()",
  );
  await ev(
    "(async()=>{const f=app.vault.getFileByPath(" +
      q(eligible) +
      "),txt=await app.vault.read(f);await app.vault.modify(f,txt+' transient');await app.vault.modify(f,txt);})()",
  );
  await signed("Saved source A/B/A");
  await ev(s + ".selectNote(" + q(eligible) + ")");
  await ev(
    "(async()=>{window.clTicket=await " + s + ".prepareClassification()})()",
  );
  await ev(
    "(async()=>{const f=app.vault.getFileByPath(" +
      q(eligible) +
      ");await app.fileManager.renameFile(f,'Temporary.md');await app.fileManager.renameFile(f," +
      q(eligible) +
      ")})()",
  );
  await signed("Rename and restore");
  await ev(s + ".selectNote(" + q(eligible) + ")");
  await ev(
    "(async()=>{window.clTicket=await " + s + ".prepareClassification()})()",
  );
  await ev(
    "(async()=>{const f=app.vault.getFileByPath(" +
      q(eligible) +
      "),txt=await app.vault.read(f);await app.vault.delete(f);await app.vault.create(" +
      q(eligible) +
      ",txt);})()",
  );
  await signed("Recreated object with identical path and bytes");
  await ev(
    "window.mdLeaf=app.workspace.getLeaf('split');mdLeaf.openFile(app.vault.getFileByPath('Source.md'),{state:{mode:'source'}})",
  );
  await wait("mdLeaf.view.getMode()==='source'");
  await ev(
    "window.raw=mdLeaf.view.editor.getValue();window.cur=mdLeaf.view.editor.offsetToPos(5);mdLeaf.view.editor.setSelection({line:0,ch:0},cur);app.workspace.setActiveLeaf(mdLeaf,{focus:true});app.commands.executeCommandById('ai-knowledge-hub:veynrel-classify-material');void 0",
  );
  await go("selection");
  await wait(s + ".selection!==undefined");
  await pass(
    "Captured exact selection, offsets and document",
    s +
      ".text===raw.slice(0,5) && " +
      s +
      ".selection.document===mdLeaf.view.containerEl.ownerDocument",
  );
  await picture("editor-selection");
  await ev(
    "(async()=>{window.clTicket=await " + s + ".prepareClassification()})()",
  );
  await ev(
    "mdLeaf.view.editor.setValue(raw+' edited');mdLeaf.view.editor.setValue(raw);void 0",
  );
  await signed("Editor A/B/A");
  await ev("mdLeaf.detach();void 0");
  await ev(
    "window.popLeaf=app.workspace.getLeaf('window');popLeaf.setViewState({type:'veynrel-health',active:true})",
  );
  await ev("popLeaf.view.openClassify();void 0");
  await wait("!!popLeaf.view.classifier");
  await pass(
    "Popout has independent window and session",
    "popLeaf.view.classifier.session!==" +
      s +
      " && !popLeaf.view.classifier.session.text && popLeaf.view.classifier.element.ownerDocument!==document",
  );
  const target = (await (await fetch(endpoint + "/json/list")).json()).find(
    (t) => t.type === "page" && t.id !== main.id,
  );
  const pop = await connection(target);
  await focus(pop);
  await ev("popLeaf.detach();void 0");
  await focus(main);
  await ev(s + ".selectNote('04_Знания/Понятия/Индексы.md')");
  await ev(s + ".prepareCatalog()");
  await ev(
    s + ".resolveProposal({typeId:'concept',projectId:null,title:'Индексы'})",
  );
  await pass(
    "Same source is distinct from another collision",
    s + ".proposal.route.reason==='same-source'",
  );
  await ev(
    "(async()=>{window.clFile=await app.vault.create('ClassificationProperties.md','---\\nstatus: [draft]\\naliases: [Original]\\n---\\n\\nSynthetic properties.');})()",
  );
  await ev(s + ".selectNote('ClassificationProperties.md')");
  await ev(s + ".prepareCatalog()");
  await ev(
    s + ".resolveProposal({typeId:'idea',projectId:null,title:'Untouched'})",
  );
  await pass(
    "Complex property blocks a conflicting literal",
    s + ".proposal.route.reason==='property-conflict'",
  );
  await ev("app.vault.delete(clFile)");
  assert.equal(requests.length, 0);
  await ev("window.cfgPath=" + q(path) + ";void 0");
  for (const [name, body] of [
    ["invalid", "invalid rules"],
    ["legacy", null],
    ["empty", "empty"],
    ["unsupported", "unsupported"],
  ]) {
    await ev(
      "(async()=>{const f=await app.vault.create('TemporaryRegistry.md'," +
        (body === null
          ? "'---\\nveynrel-service: organization-registry\\n---\\n\\n\x60\x60\x60veynrel-organization\\n'+JSON.stringify({version:1,profile:{version:1,categories:[]},conventions:[],tags:[]})+'\\n\x60\x60\x60\\n'"
          : body === "invalid rules"
            ? q(body)
            : "await app.vault.read(app.vault.getFileByPath(cfgPath))") +
        ");window.tmpRegistry=f;})()",
    );
    if (name === "invalid" || name === "unsupported") {
      await ev(
        "(async()=>{const r=plugin.getOrganizationRegistry(),f=app.vault.getFileByPath(cfgPath),original=await app.vault.read(f);try{await app.vault.modify(f," +
          (name === "invalid"
            ? "'invalid rules'"
            : "original.replace('\"version\": 2','\"version\": 99')") +
          ");" +
          s +
          ".paste('Synthetic');try{await " +
          s +
          ".prepareClassification();return false}catch{return true}}finally{await app.vault.modify(f,original)}})()",
      ).then((result) => assert.equal(result, true));
    } else {
      await ev(
        "(async()=>{const r=plugin.getOrganizationRegistry();if(" +
          q(name) +
          "==='empty'){const raw=await app.vault.read(tmpRegistry),part=raw.split('\x60\x60\x60veynrel-organization')[1].split('\x60\x60\x60')[0],d=JSON.parse(part);d.routing.types=[];d.routing.rules=[];await app.vault.modify(tmpRegistry,raw.replace(part,'\\n'+JSON.stringify(d)+'\\n'));}await r.confirm(await r.prepare('connect',tmpRegistry.path),new AbortController().signal);})()",
      );
      await pass(
        name + " registry blocks LLM preparation",
        "(async()=>{" +
          s +
          ".paste('Synthetic');try{await " +
          s +
          ".prepareClassification();return false}catch{return true}})()",
      );
    }
    await ev(
      "(async()=>{const r=plugin.getOrganizationRegistry();await r.confirm(await r.prepare('connect',cfgPath),new AbortController().signal);await app.vault.delete(tmpRegistry);})()",
    );
  }
  await ev(s + ".paste('Confirmed synthetic source');void 0");
  await ev(s + ".prepareCatalog()");
  await ev(
    "(async()=>{window.clTicket=await " +
      s +
      ".prepareClassification();const f=app.vault.getFileByPath('Шаблоны/Понятие.md'),raw=await app.vault.read(f);await app.vault.modify(f,raw+'test');await app.vault.modify(f,raw)})()",
  );
  await signed("Template edit A/B/A");
  await ev(
    "window.fixtureTemplate=app.vault.getFileByPath('Шаблоны/Понятие.md');app.fileManager.renameFile(fixtureTemplate,'Шаблоны/Moved.md')",
  );
  await ev(s + ".prepareCatalog()");
  await ev(
    s + ".resolveProposal({typeId:'concept',projectId:null,title:'Unique'})",
  );
  await pass(
    "Unavailable template blocks routing",
    s + ".proposal.route.reason==='template-unavailable'",
  );
  await ev("app.fileManager.renameFile(fixtureTemplate,'Шаблоны/Понятие.md')");
  await ev(
    "(async()=>{const f=app.vault.getFileByPath(cfgPath);window.originalRules=await app.vault.read(f);const part=originalRules.split('```veynrel-organization')[1].split('```')[0],d=JSON.parse(part);d.tags.find(t=>t.tag==='тема/архитектура').state='excluded';await app.vault.modify(f,originalRules.replace(part,String.fromCharCode(10)+JSON.stringify(d)+String.fromCharCode(10)));})()",
  );
  await ev(s + ".prepareCatalog()");
  await ev(
    s + ".resolveProposal({typeId:'idea',projectId:'Atlas',title:'Unique'})",
  );
  await pass(
    "Excluded tag blocks exact route",
    s + ".proposal.route.reason==='tag-not-allowed'",
  );
  await ev("app.vault.modify(app.vault.getFileByPath(cfgPath),originalRules)");
  assert.equal(requests.length, 0);
}
