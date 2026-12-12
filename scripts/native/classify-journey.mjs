import assert from "node:assert/strict";
import fs from "node:fs";
const cases = JSON.parse(
  fs.readFileSync(
    new URL(
      "./fixtures/classification/classification-cases.json",
      import.meta.url,
    ),
  ),
);
export async function runClassify({
  main,
  wait,
  pass,
  shot,
  phase,
  report,
  pause,
  providerUrl,
  vault,
  pluginDir,
  requests,
  pendingReply,
  key,
  endpoint,
  connection,
  focus,
}) {
  const ev = (s) => main.ev(s),
    q = JSON.stringify,
    sel = (k) => '[data-classify="' + k + '"]',
    vis = (s) => wait("!!document.querySelector(" + q(s) + ")"),
    go = async (k) => {
      await vis(sel(k));
      await ev("document.querySelector(" + q(sel(k)) + ").click();void 0");
    };
  const set = async (k, v) => {
    await vis(sel(k));
    await ev(
      "(()=>{const e=document.querySelector(" +
        q(sel(k)) +
        ");e.value=" +
        q(v) +
        ';e.dispatchEvent(new Event(e.tagName==="SELECT"?"change":"input",{bubbles:true}))})()',
    );
  };
  const picture = async (k) => {
    await pause(220);
    await shot(k, main, true);
  };
  const s = "hv.classifier.session",
    path = "Служебное/Правила.md";
  const stored = () => fs.readFileSync(pluginDir + "/data.json"),
    digestStart = stored();
  const manual = async (type, project, name) => {
    await go("manual");
    await set("typeId", type);
    await set("projectId", project ?? "");
    await set("title", name);
    await go("calculate");
    await vis(".classify-route");
  };
  const send = async () => {
    await go("analyze");
    await go("agree");
    await go("send");
  };
  await ev(
    "app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();app.changeTheme('obsidian');void 0",
  );
  await picture("first-open");
  assert.equal(requests.length, 0);
  if (["1000", "5000", "10000"].includes(phase)) {
    await ev(
      "window.clMetrics={};window.clHeap=performance.memory.usedJSHeapSize;window.clGap=0;window.clTick=performance.now();window.clTimer=setInterval(()=>{let n=performance.now();clGap=Math.max(clGap,n-clTick);clTick=n},8);window.at=performance.now();void 0",
    );
    await go("note");
    await vis(".suggestion-item");
    await ev(
      "clMetrics.pickerMs=performance.now()-at;clMetrics.visible=document.querySelectorAll('.suggestion-item').length;void 0",
    );
    await key("Escape", "Escape", 27);
    await wait("!document.querySelector('.prompt')");
    await set("text", cases[0].input);
    await ev("at=performance.now();void 0");
    await manual("idea", "Atlas", "Scale");
    await ev(
      "clMetrics.routeMs=performance.now()-at;at=performance.now();void 0",
    );
    await ev(
      "plugin.getSemanticSettingsPort().update({...plugin.settings.semantic,enabled:true,embeddingProvider:'ollama',embeddingModel:'overview-synthetic',embeddingBaseUrl:" +
        q(providerUrl) +
        "})",
    );
    await ev("plugin.getSemanticController().prepareSearch()");
    await ev("plugin.getSemanticController().refreshSemanticStatus()");
    const measuredData = stored();
    await ev("at=performance.now();void 0");
    await go("related");
    await go("agree");
    await go("send");
    await vis(".classify-context-list input");
    await ev(
      "clMetrics.contextMs=performance.now()-at;at=performance.now();void 0",
    );
    await go("analyze");
    await vis(sel("cancel"));
    await go("cancel");
    await wait("!document.querySelector('.veynrel-classify-consent')");
    report.scale = await ev(
      "clearInterval(clTimer);({...clMetrics,cancelMs:performance.now()-at,heapDelta:performance.memory.usedJSHeapSize-clHeap,maxTimerGap:clGap,reads:uxIO.pluginRead,writes:uxIO.pluginWrite,enumerations:orEnum,files:originalList().length})",
    );
    assert.equal(report.scale.files, Number(phase));
    assert(report.scale.visible > 0 && report.scale.visible <= 40);
    assert(report.scale.reads < 30);
    assert.equal(requests.filter((r) => r.path === "/api/embed").length, 1);
    assert.equal(requests.filter((r) => r.path.includes("chat")).length, 0);
    assert.deepEqual(stored(), measuredData);
  } else if (phase === "timeout") {
    await set("text", "TIMEOUT");
    const t = Date.now();
    await send();
    await vis(sel("stop"));
    await pause(58000);
    await vis(".classify-notice");
    assert.equal(requests.length, 1);
    assert(!(await ev(s + ".result")));
    report.timeoutMs = Date.now() - t;
    await picture("timeout");
  } else if (phase === "access") {
    await set("text", cases[0].input);
    await main.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await ev(
      "document.querySelector('[data-health-action=portrait-tools]').click();void 0",
    );
    await vis("[data-tool-segment=tools-classify]");
    await ev(
      "document.querySelector('[data-tool-segment=tools-classify]').focus();void 0",
    );
    await key("Enter", "Enter", 13);
    await ev("document.querySelector('[data-health-action=tool-open-selected]').click();void 0");
    await vis("[data-health-action=tool-info-open]");
    await picture("ring-entry");
    await ev(
      "document.querySelector('[data-health-action=tool-info-open]').click();void 0",
    );
    await vis(sel("text"));
    await pass(
      "Ring returns to the same material",
      s + ".text===" + q(cases[0].input),
    );
    await go("analyze");
    await vis(sel("agree"));
    await key("Escape", "Escape", 27);
    await wait("document.activeElement?.dataset.classify==='analyze'");
    await ev(
      "document.querySelector('[data-health-action=portrait-tools]').click();document.querySelector('[data-health-action=tool-chooser]').click();void 0",
    );
    await vis(".suggestion-item");
    await ev(
      "document.querySelector('.prompt-input').value='Classify material';document.querySelector('.prompt-input').dispatchEvent(new Event('input',{bubbles:true}));void 0",
    );
    await wait(
      "document.querySelector('.suggestion-item')?.textContent.includes('Classify material')",
    );
    await key("Enter", "Enter", 13);
    await vis("[data-health-action=tool-info-open]");
    await ev(
      "document.querySelector('[data-health-action=tool-info-open]').click();void 0",
    );
    await vis(sel("text"));
    await pass(
      "Chooser retained draft and reduced motion",
      s +
        ".text===" +
        q(cases[0].input) +
        " && matchMedia('(prefers-reduced-motion: reduce)').matches",
    );
    await manual("idea", "Atlas", "Long title ".repeat(12).trim());
    await ev("window.electronWindow.setContentSize(390,800);void 0");
    await wait("innerWidth===390");
    await pass(
      "Long path fits on narrow view",
      "document.querySelector('.classify-route').scrollWidth<=document.querySelector('.classify-route').clientWidth+1",
    );
    await picture("long-path-keyboard");
  } else if (phase === "guards") {
    await set("text", cases[0].input);
    await go("connect");
    await vis(".veynrel-vault-rules");
    await ev(
      "document.querySelector('[data-health-action=back-classify]').click();void 0",
    );
    await pass(
      "Return from rules retains exact source",
      s + ".text===" + q(cases[0].input),
    );
    await ev(
      "(async()=>{const r=plugin.getOrganizationRegistry(),v=await r.prepare('connect'," +
        q(path) +
        ");await r.confirm(v,new AbortController().signal)})()",
    );
    await go("manual");
    await vis(sel("typeId"));
    for (const input of ["HTTP", "PARTIAL", "BAD"]) {
      await set("text", input);
      await send();
      await vis(".classify-notice");
      await pass(
        "Withheld " + input,
        "!" + s + ".result && !" + s + ".proposal",
      );
      await picture("error-" + input);
    }
    await set("text", "HOLD");
    await send();
    await go("stop");
    await pendingReply();
    await pause(120);
    await pass(
      "Late response discarded",
      s + ".result===undefined && !" + s + ".proposal",
    );
    return;
  } else if (phase === "sources") {
    await (
      await import("./classify-sources.mjs")
    ).inspectSources({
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
    });
  } else if (phase === "semantic") {
    await ev(
      "plugin.getSemanticSettingsPort().update({...plugin.settings.semantic,enabled:true,embeddingProvider:'ollama',embeddingModel:'overview-synthetic',embeddingBaseUrl:" +
        q(providerUrl) +
        "})",
    );
    await ev("plugin.getSemanticController().prepareSearch()");
    await ev("plugin.getSemanticController().refreshSemanticStatus()");
    await wait("!!plugin.getSemanticController().classificationContext()");
    await set("text", cases[0].input);
    const start = requests.length;
    await go("related");
    await vis(".veynrel-classify-consent");
    await picture("embedding-consent");
    const payload = JSON.parse(
      await ev(
        "document.querySelector('.veynrel-classify-consent pre').textContent",
      ),
    );
    assert.equal(requests.length, start);
    await go("cancel");
    assert.equal(requests.length, start);
    await go("related");
    await go("agree");
    await go("send");
    await vis(".classify-context-list input");
    assert.deepEqual(requests.at(-1).payload, payload);
    assert.equal(requests.length, start + 1);
    await pass(
      "Embedding query yields verified unchecked excerpts",
      s +
        ".candidates.every(c=>!c.selected && c.saved.content.slice(c.start,c.end)===c.quote && c.method==='embedding')",
    );
    await picture("embedding-results");
    await ev(s + ".selectNote('00_Входящие/Сообщение Atlas.md')");
    await ev("hv.classifier.render();void 0");
    await go("related");
    await vis(".classify-context-list input");
    assert.equal(requests.length, start + 1);
    await pass(
      "Local vector search has no paid request and excludes service documents",
      s +
        ".candidates.every(c=>c.method==='local' && !c.selected && !/Veynrel Instructions|Шаблоны|Правила/.test(c.path))",
    );
    await picture("local-related");
    await ev(
      "document.querySelector('.classify-context-list input').click();void 0",
    );
    await go("analyze");
    await go("agree");
    await go("send");
    await vis(".classify-route");
    const actual = JSON.parse(requests.at(-1).payload.messages[1].content);
    assert.deepEqual(
      actual.context.map((c) => c.id),
      ["E1"],
    );
    await picture("selected-related");
  } else if (phase === "local-prompt") {
    await set("text", cases[0].input);
    await ev(
      "(async()=>{const p=" +
        s +
        ".prompts;await p.set(p.ticket('material-classify'),{kind:'local',text:'R092_LOCAL_MEANING'})})()",
    );
    await send();
    await vis(".classify-route");
    assert.equal(requests.length, 1);
    const roles = requests[0].payload.messages;
    assert(
      roles[0].content.startsWith("R092_LOCAL_MEANING") &&
        roles[0].content.includes("classification.v1"),
    );
    assert.deepEqual(
      roles.map((v) => v.role),
      ["system", "user"],
    );
    report.checks.push(
      "Local R08 override reaches the single outgoing request",
    );
  } else if (phase === "lifecycle") {
    const prep = async () => {
      await set("text", cases[0].input);
      await go("analyze");
      await vis(".veynrel-classify-consent");
      await ev("window.previousConsent=" + s + ".pending.consent;void 0");
    };
    const rejects = async (label) => {
      await pass(
        label,
        "(async()=>{try{await " +
          s +
          ".classifyAfterConsent(previousConsent);return false}catch{return true}})()",
      );
    };
    await prep();
    await ev(
      "(async()=>{const m=plugin.getLanguageModelSettingsPort(),v=m.get();await m.update({...v,model:'other'},v);await m.update(v,m.get());})()",
    );
    await rejects("Model A/B/A");
    await prep();
    await ev(
      "(async()=>{const owner=" +
        s +
        ".prompts,old=owner.binding('material-classify');await owner.set(owner.ticket('material-classify'),{kind:'local',text:'Local override marker'});await owner.set(owner.ticket('material-classify'),old)})()",
    );
    await rejects("R08 A/B/A");
    await prep();
    await ev(
      "(async()=>{const r=plugin.getOrganizationRegistry();for(const path of ['Служебное/Conflict.md','Служебное/Правила.md'])await r.confirm(await r.prepare('connect',path),new AbortController().signal)})()",
    );
    await rejects("Registry A/B/A");
    await prep();
    await go("agree");
    await go("send");
    await vis(".classify-route");
    await rejects("Single use ticket");
    assert.equal(requests.length, 1);
    await ev(
      "window.otherLeaf=app.workspace.getLeaf('split');otherLeaf.setViewState({type:'veynrel-health',active:true})",
    );
    await ev("otherLeaf.view.openClassify();void 0");
    await wait("!!otherLeaf.view.classifier");
    await pass(
      "Split classifies independently",
      "!otherLeaf.view.classifier.session.text && " + s + ".text.length>0",
    );
    await ev(
      "window.otherSession=otherLeaf.view.classifier.session;otherLeaf.detach();void 0",
    );
    await wait("!otherSession.active && !otherSession.text");
    await ev(
      "window.originalSession=" +
        s +
        ";app.plugins.disablePlugin('ai-knowledge-hub')",
    );
    await wait("!originalSession.active && !originalSession.text");
    await ev("app.plugins.enablePlugin('ai-knowledge-hub')");
    await wait("!!app.plugins.plugins['ai-knowledge-hub']");
    await ev(
      "window.plugin=app.plugins.plugins['ai-knowledge-hub'];app.commands.executeCommandById('ai-knowledge-hub:veynrel-classify-material');void 0",
    );
    await wait(
      "!!app.workspace.getLeavesOfType('veynrel-health')[0]?.view.classifier",
    );
    await ev(
      "window.hv=app.workspace.getLeavesOfType('veynrel-health')[0].view;void 0",
    );
    await pass(
      "Disabled source and ticket do not survive restart",
      "!" + s + ".text && !" + s + ".proposal",
    );
  } else if (phase === "context") {
    await go("note");
    await vis(".suggestion-item");
    await ev(
      "document.querySelector('.prompt-input').value='Сообщение Atlas';document.querySelector('.prompt-input').dispatchEvent(new Event('input',{bubbles:true}));void 0",
    );
    await wait(
      "document.querySelector('.suggestion-item')?.textContent.includes('Сообщение Atlas')",
    );
    await ev("document.querySelector('.suggestion-item').click();void 0");
    await wait("!!" + s + ".saved");
    await picture("saved-source");
    await go("fragment");
    await vis(".suggestion-item");
    await ev(
      "document.querySelector('.prompt-input').value='Графы';document.querySelector('.prompt-input').dispatchEvent(new Event('input',{bubbles:true}));void 0",
    );
    await wait(
      "document.querySelector('.suggestion-item')?.textContent.includes('Графы')",
    );
    await ev("document.querySelector('.suggestion-item').click();void 0");
    await go("add-fragment");
    await vis(".classify-context-list input");
    await pass(
      "No context included by default",
      "!document.querySelector('.classify-context-list input').checked",
    );
    await ev(
      "document.querySelector('.classify-context-list input').click();void 0",
    );
    await picture("checked-excerpt");
    await go("analyze");
    await go("agree");
    await go("send");
    await wait(
      "!!document.querySelector('.classify-notice') || !!" + s + ".result",
    );
    assert.equal(
      JSON.parse(requests.at(-1).payload.messages[1].content).context.length,
      1,
    );
  } else {
    await set("text", cases[0].input);
    await picture("material");
    await go("analyze");
    await vis(".veynrel-classify-consent");
    await pass(
      "Send requires an unchecked consent",
      "document.querySelector('[data-classify=send]').disabled",
    );
    await picture("consent");
    await go("cancel");
    assert.equal(requests.length, 0);
    await go("analyze");
    await vis(".veynrel-classify-consent");
    const payload = JSON.parse(
      await ev(
        "document.querySelector('.veynrel-classify-consent pre').textContent",
      ),
    );
    await go("agree");
    await go("send");
    await vis(".classify-route");
    assert.deepEqual(requests.at(-1).payload, payload);
    assert(
      payload.messages[0].content.includes(
        "Выбирай тип на основании цели материала.",
      ),
    );
    assert(!payload.messages[1].content.includes("Служебное/Правила"));
    await pass(
      "Exact project route",
      s + ".proposal.route.folder==='03_Проекты/Atlas/Идеи'",
    );
    await picture("classification");
    const before = requests.length;
    await set("typeId", "concept");
    await set("projectId", "");
    await go("calculate");
    await vis(".classify-route");
    await pass(
      "Local edit changes route and provenance",
      s +
        ".proposal.origin==='manual' && " +
        s +
        ".proposal.route.folder==='04_Знания/Понятия'",
    );
    assert.equal(requests.length, before);
    await picture("manual-route");
    await set("title", "Индексы");
    await go("calculate");
    await vis(".classify-route");
    await pass("Collision blocked", s + ".proposal.route.reason==='collision'");
    await picture("collision");
    await set("text", cases[8].input);
    await send();
    await vis(sel("alternative"));
    await pass("Mixed material has no default route", "!" + s + ".proposal");
    await picture("mixed");
    await go("alternative");
    await vis(".classify-route");
    await set("text", cases[9].input);
    await send();
    await wait(s + ".result?.status==='unclassified'");
    await picture("unclassified");
    await set("text", cases[0].input);
    await manual("custom", null, "Synthetic");
    await pass(
      "Only resolver suggests inbox",
      s + ".proposal.route.suggestedInbox==='00_Входящие'",
    );
    await picture("unmatched");
    await ev(
      "(async()=>{const r=plugin.getOrganizationRegistry(),v=await r.prepare('connect','Служебное/Conflict.md');await r.confirm(v,new AbortController().signal)})()",
    );
    await picture("stale");
    await manual("idea", "Atlas", "Synthetic");
    await vis(sel("choose-rule"));
    await picture("conflict");
    await go("choose-rule");
    await wait(s + ".proposal?.route.status==='resolved'");
    await ev("app.changeTheme('moonstone');void 0");
    await picture("light");
    await ev("window.electronWindow.setContentSize(390,800);void 0");
    await wait("innerWidth===390");
    await picture("narrow");
    await pass(
      "Narrow layout fits",
      "document.querySelector('.veynrel-classify').scrollWidth<=document.querySelector('.veynrel-classify').clientWidth+1",
    );
    await set("text", cases[0].input);
    await go("analyze");
    await vis(".veynrel-classify-consent");
    await picture("narrow-consent");
    await go("cancel");
    await ev(
      "plugin.settings.model='';plugin.promptRegistry?.modelChanged();void 0",
    );
    await set("text", cases[0].input);
    await picture("no-model");
    await manual("idea", "Atlas", "No model");
    await pass("Manual without model", "!!" + s + ".proposal");
  }
  if (phase === "context") assert.deepEqual(stored(), digestStart);
  assert.equal(await ev("uxIO.pluginWrite"), 0);
  assert(
    report.externalRequests.every((x) =>
      JSON.stringify(x).includes("127.0.0.1"),
    ),
  );
  report.checks.push(
    "Zero classifier Markdown writes and no external destinations",
  );
}
