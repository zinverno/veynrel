import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import type { App } from "obsidian";
import type AIHubPlugin from "./main";

vi.mock("obsidian", () => ({
  PluginSettingTab: class { update = vi.fn(); }, Setting: class { setName() { return this; } setDesc() { return this; } setHeading() { return this; } }, Notice: class {},
  requireApiVersion: vi.fn(() => false), setIcon: vi.fn(), requestUrl: vi.fn(),
}));
vi.mock("./api", () => ({ testConnection: vi.fn(), fetchOllamaModels: vi.fn(), fetchOpenRouterFreeModels: vi.fn() }));
import { AIHubSettingTab, DEFAULT_SETTINGS } from "./settings";
import baseline from "./tests/fixtures/settings-ia-baseline.json";
import releaseSafety from "./tests/fixtures/settings-1.9-safety.json";
import { setLanguage } from "./i18n";

const exposedKeys = [
  "provider", "apiKey", "model", "baseUrl", "temperature", "language", "showContextMenu", "notifyOnCopy", "floatingActions.enabled",
  "defaultInsertion", "newNoteFolder", "filenameTemplate", "mocFolder", "atomsLocation", "atomsFolder",
  "deepAudit.batchSize", "deepAudit.maxConcurrent", "deepAudit.delayMs",
  "decisions.enabled", "decisions.model", "decisions.apiKey",
  "rerank.enabled", "rerank.triggerMode", "rerank.provider", "rerank.model", "rerank.apiKey", "rerank.routerAiApiKey",
  "semantic.enabled", "semantic.embeddingProvider", "semantic.embeddingModel", "semantic.embeddingBaseUrl",
  "semantic.routerAiApiKey", "semantic.openRouterApiKey", "semantic.openAICompatibleApiKey", "companion.enabled", "companion.endpoint", "companion.token", "companion.timeoutMs",
].sort();

function fixture() {
  const settings = structuredClone(DEFAULT_SETTINGS);
  const saveSettings = vi.fn(async () => undefined);
  const getSemanticController = vi.fn(() => { throw new Error("Definition discovery must not initialize runtime services"); });
  const plugin = { settings, saveSettings, getSemanticController };
  const tab = new AIHubSettingTab({} as App, plugin as unknown as AIHubPlugin);
  return { tab, ...plugin };
}

describe("declarative settings inventory", () => {
  it("covers every existing durable UI binding without registration-time side effects", () => {
    const f = fixture(); const snapshot = structuredClone(f.settings);
    const rows = f.tab.getSettingDefinitions().flatMap((section) => section.items);
    expect(rows).toHaveLength(baseline.rowCount + 14);
    expect(rows.flatMap((row) => row.keys).filter(key => key !== "semantic.routerAiApiKey" && !key.startsWith("rerank.") && !key.startsWith("decisions.") && !key.startsWith("floatingActions.")).sort()).toEqual(baseline.keys);
    expect(rows.flatMap((row) => row.keys).sort()).toEqual(exposedKeys);
    expect(f.settings).toEqual(snapshot);
    expect(f.saveSettings).not.toHaveBeenCalled(); expect(f.getSemanticController).not.toHaveBeenCalled();
    for (const row of rows.filter((row) => row.keys.length)) {
      expect(row.name.length).toBeGreaterThan(0);
      expect(row.render !== undefined || row.control !== undefined).toBe(true);
    }
    expect(rows.filter((row) => row.control).map((row) => row.control?.type).sort()).toEqual(["text", "toggle"]);
  });

  it.each(["openrouter", "routerai", "openai", "groq", "ollama", "custom"] as const)("retains conditional credentials and searchable choices for %s", (provider) => {
    setLanguage("en");
    const f = fixture(); f.settings.provider = provider;
    const rows = f.tab.getSettingDefinitions().flatMap((section) => section.items);
    expect(rows.map((row) => `${row.name} ${row.desc ?? ""}`).join("\n")).not.toMatch(/[А-Яа-яЁё]/u);
    const key = rows.find((row) => row.keys.includes("apiKey"))!;
    // Obsidian keys custom rows by name, so duplicate names break reconciliation.
    const renderKeys = rows.map((row) => row.control ? `key:${row.control.key}` : `name:${row.name}`);
    expect(new Set(renderKeys).size).toBe(renderKeys.length);
    const modelName = rows.find((row) => row.keys.includes("model"))!.name;
    expect(rows.find((row) => row.name.startsWith(`${modelName} — `))?.visible).toBe(provider !== "custom");
    expect(typeof key.visible === "function" && key.visible()).toBe(provider !== "ollama");
    expect(rows.find((row) => row.keys.includes("provider"))?.aliases).toEqual(expect.arrayContaining(["OpenAI", "OpenRouter", "Groq", "Ollama"]));
  });

  it.each(["openrouter", "routerai", "openai-compatible", "ollama"] as const)("retains independent embedding credentials for %s", (provider) => {
    const f = fixture(); f.settings.semantic.embeddingProvider = provider;
    const row = f.tab.getSettingDefinitions().flatMap((section) => section.items)
      .find((row) => row.keys.includes("semantic.openRouterApiKey"))!;
    expect(typeof row.visible === "function" && row.visible()).toBe(provider !== "ollama");
    expect(row.keys).toContain("semantic.openAICompatibleApiKey");
  });

  it("routes simple declarative writes through the same save method without resetting other values", async () => {
    const f = fixture(); const before = structuredClone(f.settings);
    await f.tab.setControlValue("filenameTemplate", "  {{topic}} {{date}}  ");
    await f.tab.setControlValue("notifyOnCopy", false);
    expect(f.settings).toEqual({ ...before, filenameTemplate: "  {{topic}} {{date}}  ", notifyOnCopy: false });
    expect(f.saveSettings).toHaveBeenCalledTimes(2);
    await expect(f.tab.setControlValue("notifyOnCopy", "false")).rejects.toThrow("Unsupported setting control");
    expect(f.saveSettings).toHaveBeenCalledTimes(2);
  });

  it("uses the host renderer and rejects unindexed durable bindings", () => {
    const source = readFileSync(new URL("./settings.ts", import.meta.url), "utf8");
    const file = ts.createSourceFile("settings.ts", source, ts.ScriptTarget.Latest, true);
    const classNode = file.statements.find((node): node is ts.ClassDeclaration => ts.isClassDeclaration(node) && node.name?.text === "AIHubSettingTab")!;
    expect(Object.prototype.hasOwnProperty.call(AIHubSettingTab.prototype, "display")).toBe(false);
    const writes = new Set<string>();
    const visitWrites = (node: ts.Node): void => {
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
        const left = node.left.getText(file);
        if (left.startsWith("this.plugin.settings.")) writes.add(left.slice("this.plugin.settings.".length));
        else if (left.startsWith("semantic.") || left.startsWith("companion.") || left.startsWith("rerank.") || left.startsWith("decisions.")) writes.add(left);
      }
      if (ts.isCallExpression(node) && node.expression.getText(file) === "port.update") {
        const profile = node.arguments[0];
        if (profile && ts.isObjectLiteralExpression(profile)) {
          for (const field of profile.properties) if (ts.isPropertyAssignment(field)) writes.add(field.name.getText(file));
        }
      }
      ts.forEachChild(node, visitWrites);
    };
    visitWrites(classNode);
    expect([...writes].sort()).toEqual(exposedKeys.filter(key => key !== "floatingActions.enabled"));
    expect(source).toContain('this.plugin.setFloatingPreferences({ enabled: value })');
  });
});

it.each(["en", "ru"] as const)("keeps product and technical search aliases and the native renderer inventory in %s", (language) => {
  setLanguage(language); const f = fixture(); const groups = f.tab.getSettingDefinitions();
  const aliases = new Map([
    ["cpu", ["Deep Intelligence", "Language model", "LLM"]],
    ["binary", ["Semantic Intelligence", "Embeddings", "Semantic"]],
    ["server", ["Veynrel Connect", "Connect", "Companion", "endpoint", "token", "timeout", "MCP"]],
    ["microscope", ["Deep Analysis", "Deep Audit"]],
    ["arrow-down-to-line", ["Writing & Output", "MOC", "Atoms", "Insertion"]],
  ]);
  expect(groups.map((group) => group.icon)).toEqual(["brain", "mouse-pointer", "cpu", "binary", "server", "microscope", "arrow-down-to-line", "layout-dashboard"]);
  expect(groups.map((group) => group.heading).join(" ")).not.toMatch(/@settings|AI Hub|Vault Audit AI/u);
  for (const group of groups) for (const row of group.items) expect(row.aliases).toEqual(expect.arrayContaining(aliases.get(group.icon) ?? []));
  const output = groups.find((group) => group.icon === "arrow-down-to-line")!;
  expect(output.items.flatMap((row) => row.keys).sort()).toEqual(["atomsFolder", "atomsLocation", "defaultInsertion", "filenameTemplate", "mocFolder", "newNoteFolder"]);
  expect(groups.find((group) => group.icon === "microscope")!.items[0].desc).toContain(language === "en" ? "not Knowledge Health thresholds" : "Не задают пороги");
  const settingsBefore = structuredClone(f.settings);
  const visible = groups.flatMap(group => group.items).filter(row => row.visible !== false && (typeof row.visible !== "function" || row.visible()));
  expect(visible.map(row => row.name)).toContain(output.items[0].name);
  expect(visible.filter(row => row.keys.length).every(row => row.render || row.control)).toBe(true);
  const update = vi.spyOn(f.tab, "update");
  f.tab["refreshSettings"]();
  expect(update).toHaveBeenCalledOnce();
  expect(f.settings).toEqual(settingsBefore); expect(f.saveSettings).not.toHaveBeenCalled();
  setLanguage("en");
});

// Freeze the baseline behavior, not the visible labels. Regrouping must not change
// any existing control callback, helper, default or durable schema. Release fixes
// localize the custom key placeholder and defer semantic reconciliation until persistence; the latter has
// separate pending/failure regressions in releaseSettingsDurability.test.ts.
it("preserves baseline controls except the verified release and native markup fixes", () => {
  const source = ts.createSourceFile("settings.ts", readFileSync("settings.ts", "utf8"), ts.ScriptTarget.Latest, true);
  const printer = ts.createPrinter({ removeComments: true });
  // Keep legacy controls/defaults frozen; independent rerank, Decisions and Recall prompt properties are additive.
  const hash = (node: ts.Node) => {
    const transformed = ts.transform(node, [context => root => {
      const visit: ts.Visitor = item => {
        if ((ts.isPropertyAssignment(item) || ts.isPropertySignature(item)) && ["rerank", "decisions", "recallPrompt", "floatingActions"].includes(item.name.getText(source))) return undefined;
        return ts.visitEachChild(item, visit, context);
      };
      return ts.visitNode(root, visit) as typeof root;
    }]);
    const value = createHash("sha256").update(printer.printNode(ts.EmitHint.Unspecified, transformed.transformed[0], source)).digest("hex");
    transformed.dispose();
    return value;
  };
  const callbacks: Record<string, string> = {};
  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node) && node.expression.getText(source) === "row" && ts.isArrayLiteralExpression(node.arguments[0]) && node.arguments[0].elements.length) {
      const keys = node.arguments[0].elements.map((key) => ts.isStringLiteral(key) ? key.text : "invalid");
      callbacks[keys.join(",")] = hash(node.arguments[3]);
    }
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === "DEFAULT_SETTINGS") callbacks.DEFAULT_SETTINGS = hash(node.initializer!);
    if (ts.isInterfaceDeclaration(node) && node.name.text === "AIHubSettings") callbacks.AIHubSettings = hash(node);
    if (ts.isMethodDeclaration(node) && node.name.getText(source) !== "getSettingDefinitions") callbacks[`method:${node.name.getText(source)}`] = hash(node);
    ts.forEachChild(node, visit);
  }
  visit(source);
  // The published 2.3.1 fixture retains its legacy renderer; the 1.13.7 host owns these two methods now.
  const sharedCallbacks: Record<string, string> = { ...baseline.controlCallbacks };
  delete sharedCallbacks["method:addHeading"];
  delete sharedCallbacks["method:display"];
  const safetyCallbacks = { ...releaseSafety };
  delete (safetyCallbacks as Record<string, string>)["semantic.openRouterApiKey,semantic.openAICompatibleApiKey"];
  delete sharedCallbacks["semantic.openRouterApiKey,semantic.openAICompatibleApiKey"];
  expect(Object.fromEntries(Object.entries(callbacks).filter(([key]) => !key.startsWith("rerank.") && !key.startsWith("decisions.") && !key.startsWith("floatingActions.") && !["method:hide", "method:rerankSettingsChanged", "method:decisionsSettingsChanged"].includes(key)))).toEqual({ ...sharedCallbacks, ...safetyCallbacks,
    // R10 adds isolated profiles, fixed RouterAI endpoints and capability-filtered catalog controls.
    "AIHubSettings": "738d53437ebd9009225fe5908c4d860cc0b8151b475382f1bd6dc86b907ee771",
    "apiKey": "ed5e1ae47e67120536a39b3c25e52d715845dd8e3e4c6799364d5baf0fe2c910",
    "baseUrl": "3471d77543119a5eb9acfd86f4d4422ab528d3dd5b1bc39ac44d905c48e7e90f",
    "method:getItemText": "e546a84e849f799a8f9af1653616d5e3a6a83d6453180d7eff457b6c3f87bc09",
    "method:getItems": "127851af10a167a837b4a83dbce45f954a99ca38b42befd4a5d88f0f44594696",
    "method:onChooseItem": "a05e7410352d89047c48797795d2e6c3f57760d88a19adbc333b905832c9dbcd",
    "method:renderModelOptions": "601c17470f2c48c433189500512c63a2858415a2374f8702a6cb5d81cc98b4a0",
    "method:renderProviderCards": "b6ba959a9fd2b95688c0cad63656cba409a07ad3e26ec1b0b8cff8be0d4f123b",
    "method:renderProviderInfo": "d6ae201875f7572e01e74ef7c13f0331798760be36880a4ffbbaa391ef0d3368",
    "method:routerAiPicker": "367d2fb733e9100474e4bcb8a48919eb923e7450f0282f38f49d8917f5453230",
    "provider": "a7214da9e81d265d4a36c51c41c8a71cbcba4d12d09e70158ff45bf17d5007c9",
    "semantic.embeddingBaseUrl": "352ea7daabda13df3ff2b0fbb38873126e63cf1a2761072fc23d6d4d5f0398b3",
    "semantic.routerAiApiKey,semantic.openRouterApiKey,semantic.openAICompatibleApiKey": "c62dce7847dc219b39fe0481b0c6928ce67e9ecb3531239a99ef6f9a560490e1",
    // UI consolidation: native headings/buttons and the existing free-model translation; durable callbacks stay frozen.
    // Obsidian 1.13 displays slider values inline and uses setDestructive for the existing index actions.
    "temperature": "f216296bbba91c0b894ab03bfd0f57af817a48a4b0823ff941604855f44b02a7",
    "deepAudit.batchSize": "2a26fa12598b646bce88f069b483903ed24b9a41645bf0685adef1a2b97ae3f6",
    "deepAudit.delayMs": "aca538e90617d7199755b70e4d3dcfae3bcb8d8126d5a159707d1b32695b1ab9",
    "deepAudit.maxConcurrent": "ca8cb2edcb1110b25dc147c6567e2664b0e47d7f0ad8a5b5f61142a64b22013f",
    "method:renderSemanticIndexControls": "2657e9ccd98a864e350811e7826fa7ac5ad65b4f42e779d18b7838ed1afadc4d",
    "method:refreshSettings": "9747ef5c49468581535ae0437255dbdd9e96a6f113709a602713bd52fba496eb",
  });
});

it("keeps the Recall prompt optional and does not impose an override at startup", () => {
  const source = ts.createSourceFile("settings.ts", readFileSync("settings.ts", "utf8"), ts.ScriptTarget.Latest, true);
  const settings = source.statements.find((node): node is ts.InterfaceDeclaration => ts.isInterfaceDeclaration(node) && node.name.text === "AIHubSettings")!;
  const prompt = settings.members.find(member => member.name?.getText(source) === "recallPrompt") as ts.PropertySignature;
  expect(prompt.questionToken).toBeDefined(); expect(prompt.type?.kind).toBe(ts.SyntaxKind.StringKeyword);
  expect(DEFAULT_SETTINGS).not.toHaveProperty("recallPrompt");
});
