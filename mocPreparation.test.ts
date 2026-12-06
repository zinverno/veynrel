import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { App, PluginManifest } from "obsidian";
const mocks = vi.hoisted(() => {
  class Element {
    children: Element[] = []; text = ""; attrs: Record<string, string> = {}; disabled = false; listeners: (() => void)[] = [];
    private append(_tag: string, opts: { text?: string; attr?: Record<string, string> } = {}) { const e = new Element(); e.text = opts.text ?? ""; e.attrs = opts.attr ?? {}; this.children.push(e); return e; }
    createEl(tag: string, opts = {}) { return this.append(tag, opts); }
    createDiv(opts = {}) { return this.append("div", opts); } createSpan(opts = {}) { return this.append("span", opts); }
    addClass() {} setText(text: string) { this.text = text; } empty() { this.children = []; }
    addEventListener(_type: string, fn: () => void) { this.listeners.push(fn); }
    all(): Element[] { return [this, ...this.children.flatMap(e => e.all())]; }
    action(key: string) { return this.all().find(e => e.attrs["data-health-action"] === key)!; }
    click() { for (const fn of this.listeners) fn(); }
    texts() { return this.all().map(e => e.text).join("\n"); }
  }
  class Modal {
    static opened: Modal[] = []; contentEl = new Element(); titleEl = new Element();
    onOpen() {} onClose() {} open() { Modal.opened.push(this); this.onOpen(); } close() { this.onClose(); }
  }
  class TFile { extension = "md"; stat = { mtime: 1, size: 10 }; constructor(public path: string) {} }
  class TFolder { children: TFile[] = []; constructor(public path: string) {} }
  return { Element, Modal, TFile, TFolder, notices: [] as string[], call: vi.fn(async () => "Synthetic description") };
});
vi.mock("obsidian", () => ({ ...mocks, Plugin: class { constructor(public app: App) {} }, FuzzySuggestModal: class {}, PluginSettingTab: class {}, Component: class {}, setIcon: vi.fn(), getLanguage: () => "en", normalizePath: (p: string) => p.replace(/\/+/gu, "/").replace(/\/$/u, ""),
  Notice: class { containerEl = new mocks.Element(); constructor(message: string) { mocks.notices.push(message); } hide() {} setMessage() {} },
}));
vi.mock("./api", async importOriginal => ({ ...await importOriginal<typeof import("./api")>(), callOpenRouter: mocks.call }));
let Plugin: typeof import("./main").default;
import { DEFAULT_SETTINGS } from "./settings";
import { prepareMocs, sealMoc } from "./mocPreparation";
import { setLanguage } from "./i18n";
import type { ClusterRecord } from "./noteIndex";
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
function fixture(clusters: ClusterRecord[] = [{ name: "Topic", description: "Saved description", filePaths: ["A/Note.md"] }]) {
  const files = new Map<string, InstanceType<typeof mocks.TFile> | InstanceType<typeof mocks.TFolder>>();
  const text = new Map<string, string>();
  for (const path of ["A/Note.md", "B/Note.md", "B.md"]) files.set(path, new mocks.TFile(path));
  const vault = { configDir: ".obsidian", getFileByPath: (p: string) => files.get(p) ?? null, getAbstractFileByPath: vi.fn((p: string) => files.get(p)), read: vi.fn(async (f: { path: string }) => text.get(f.path) ?? ""),
    createFolder: vi.fn(async (p: string) => { if (files.has(p)) throw Error("occupied"); const folder = new mocks.TFolder(p); files.set(p, folder); return folder; }),
    create: vi.fn(async (p: string, body: string) => { if (files.has(p)) throw Error("occupied"); const f = new mocks.TFile(p); files.set(p, f); text.set(p, body); (files.get(p.slice(0, p.lastIndexOf("/"))) as InstanceType<typeof mocks.TFolder>).children.push(f); return f; }),
    process: vi.fn(async (f: { path: string }, update: (before: string) => string) => { text.set(f.path, update(text.get(f.path)!)); }),
  };
  const generated = new Set<string>(); const app = { vault, workspace: { iterateAllLeaves: vi.fn() }, metadataCache: { getFileCache: (f: { path: string }) => ({ frontmatter: { type: generated.has(f.path) ? "moc" : undefined } }) } } as unknown as App;
  const plugin = new Plugin(app, {} as PluginManifest); plugin.settings = { ...structuredClone(DEFAULT_SETTINGS), mocFolder: "MOCs", provider: "ollama", baseUrl: "http://localhost:11434/v1", model: "synthetic" };
  const index = { getClusters: () => clusters }; Object.assign(plugin, { noteIndexPromise: Promise.resolve(index) });
  return { app, plugin, vault, clusters, generated, files, text, writes: () => vault.create.mock.calls.length + vault.process.mock.calls.length + vault.createFolder.mock.calls.length };
}
beforeEach(async () => { Plugin = (await vi.importActual<typeof import("./main")>("./main.ts")).default; mocks.Modal.opened = []; mocks.notices = []; mocks.call.mockClear(); setLanguage("en"); });
afterEach(() => { vi.unstubAllGlobals(); });
const modal = () => mocks.Modal.opened.at(-1)!;
describe("MOC preparation protects all existing generator entry points", () => {
  it("omits a marked cluster source even when its host cache shows no service marker", async () => {
    const f = fixture();
    f.text.set(f.clusters[0].filePaths[0], "---\nveynrel-service: organization-report\n---\nProtected fixture");
    const prepared = await prepareMocs(f.app, f.clusters, f.plugin.settings);
    expect(prepared.clusters).not.toContainEqual(f.clusters[0]);
    expect(prepared.sources.flat().map(source => source.path)).not.toContain(f.clusters[0].filePaths[0]);
  });
  it.each(["cancel", "close"])("%s performs no folder/file writes or requests", async action => {
    const f = fixture(); f.clusters[0].description = "";
    const pending = f.plugin.generateMOCsFromClusters(); await flush();
    expect(modal().contentEl.texts()).toContain("Model requests: 1"); expect(modal().contentEl.texts()).toContain("provider charges");
    expect(f.writes()).toBe(0); expect(mocks.call).not.toHaveBeenCalled();
    if (action === "cancel") modal().contentEl.action("moc-cancel").click(); else modal().close();
    await pending; expect(f.writes()).toBe(0); expect(mocks.call).not.toHaveBeenCalled();
  });
  it("deduplicates pending launches and retains handwritten suffixes and generated-file updates", async () => {
    const f = fixture(); f.clusters.push({ name: "Other", description: "Saved", filePaths: ["B/Note.md"] });
    await f.vault.createFolder("MOCs"); await f.vault.create("MOCs/Topic.md", "Handwritten"); await f.vault.create("MOCs/Other.md", await sealMoc("MOCs/Other.md", "Old generated")); f.generated.add("MOCs/Other.md");
    const pending = f.plugin.generateMOCsFromClusters(); expect(f.plugin.generateMOCsFromClusters()).toBe(pending); await vi.waitFor(() => expect(mocks.Modal.opened).toHaveLength(1));
    expect(mocks.Modal.opened).toHaveLength(1); expect(modal().contentEl.texts()).toContain("No model requests or charges");
    modal().contentEl.action("moc-confirm").click(); await pending;
    expect(f.text.get("MOCs/Topic.md")).toBe("Handwritten"); expect(f.text.get("MOCs/Topic-2.md")).toContain("[[A/Note|Note]]");
    expect(f.text.get("MOCs/Other.md")).toContain("[[B/Note|Note]]"); expect(f.vault.process).toHaveBeenCalledTimes(1); expect(mocks.call).not.toHaveBeenCalled();
  });
  it("preserves a handwritten type:moc and a personal edit to a previously generated map", async () => {
    const f = fixture();
    await f.vault.createFolder("MOCs");
    const path = "MOCs/Topic.md";
    const handwritten = "---\ntype: moc\n---\n# Topic\nMy private paragraph.\n";
    await f.vault.create(path, handwritten);
    f.generated.add(path);
    const run = async () => {
      const count = mocks.Modal.opened.length;
      const pending = f.plugin.generateMOCsFromClusters();
      await vi.waitFor(() => expect(mocks.Modal.opened).toHaveLength(count + 1));
      modal().contentEl.action("moc-confirm").click(); await pending;
    };
    await run();
    expect(f.text.get(path)).toBe(handwritten);
    const generated = f.text.get("MOCs/Topic-2.md")!;
    expect(generated).toContain("[[A/Note|Note]]");
    f.text.set("MOCs/Topic-2.md", generated + "Personal addition.\n");
    f.generated.add("MOCs/Topic-2.md");
    await run();
    expect(f.text.get("MOCs/Topic-2.md")).toBe(generated + "Personal addition.\n");
    expect(f.text.get("MOCs/Topic-3.md")).toContain("[[A/Note|Note]]");
  });
  it("rechecks approved bytes inside the atomic update after confirmation", async () => {
    const f = fixture();
    await f.vault.createFolder("MOCs");
    const path = "MOCs/Topic.md";
    await f.vault.create(path, await sealMoc(path, "Previously generated\n"));
    f.vault.process.mockImplementationOnce(async (file, update) => {
      f.text.set(file.path, "Concurrent owner edit");
      f.text.set(file.path, update(f.text.get(file.path)!));
    });
    const pending = f.plugin.generateMOCsFromClusters();
    await vi.waitFor(() => expect(mocks.Modal.opened).toHaveLength(1));
    expect(modal().contentEl.texts()).toContain("Update · MOCs/Topic.md");
    modal().contentEl.action("moc-confirm").click(); await pending;
    expect(f.text.get(path)).toBe("Concurrent owner edit");
  });
  it("keeps reading-mode and deferred editor destinations out of an update", async () => {
    const f = fixture();
    await f.vault.createFolder("MOCs");
    const path = "MOCs/Topic.md";
    const original = await sealMoc(path, "Previously generated\n");
    await f.vault.create(path, original);
    f.app.workspace.iterateAllLeaves = visit => {
      visit({view: {}, getViewState: () => ({state: {file: path}})} as unknown as Parameters<typeof visit>[0]);
    };
    const planned = await prepareMocs(f.app, f.clusters, f.plugin.settings);
    expect(planned.targets.map(target => target.path)).toEqual(["MOCs/Topic-2.md"]);
    expect(f.text.get(path)).toBe(original);
  });
  it("refuses an unavailable cluster source and preserves maps after a late source move", async () => {
    const f = fixture(); f.clusters[0].description = "";
    const path = "A/Note.md";
    mocks.call.mockImplementationOnce(async () => { f.files.delete(path); return "Description"; });
    vi.stubGlobal("window", { setTimeout: (callback: () => void) => { callback(); return 0; } });
    const pending = f.plugin.generateMOCsFromClusters(); await flush();
    modal().contentEl.action("moc-confirm").click(); await pending;
    expect(f.text.has("MOCs/Topic.md")).toBe(false);
    expect((await prepareMocs(f.app, f.clusters, f.plugin.settings)).error).toContain("source");
  });
  it.each(["clusters", "folder", "model", "content", "classification"])("rejects stale %s before IO", async change => {
    const f = fixture(); f.clusters[0].description = "";
    await f.vault.createFolder("MOCs"); await f.vault.create("MOCs/Topic.md", "Old"); const written = f.writes();
    const pending = f.plugin.generateMOCsFromClusters(); await flush();
    if (change === "clusters") f.clusters[0].filePaths.push("B.md");
    if (change === "folder") f.plugin.settings.mocFolder = "Elsewhere";
    if (change === "model") f.plugin.settings.model = "other";
    if (change === "content") f.text.set("MOCs/Topic.md", "Changed without changing mtime");
    if (change === "classification") f.generated.add("MOCs/Topic.md");
    modal().contentEl.action("moc-confirm").click(); await pending;
    expect(mocks.notices.at(-1)).toContain("stale"); expect(f.writes()).toBe(written); expect(mocks.call).not.toHaveBeenCalled();
  });
  it("requires configured model only for missing descriptions and offers audit without a write button when empty", async () => {
    const f = fixture([]); const audit = vi.spyOn(f.plugin, "openAuditModeModal").mockResolvedValue();
    const pending = f.plugin.getToolsPort().generateMocs(); await flush();
    expect(modal().contentEl.action("moc-confirm")).toBeUndefined(); modal().contentEl.action("moc-audit").click(); await pending;
    expect(audit).toHaveBeenCalledOnce(); expect(f.writes()).toBe(0); expect(f.vault.getAbstractFileByPath).not.toHaveBeenCalled();
    f.clusters.push({ name: "Topic", description: "", filePaths: [] }); f.plugin.settings.model = "";
    const second = f.plugin.generateMOCsFromClusters(); await flush(); expect(modal().contentEl.action("moc-confirm").disabled).toBe(true);
    modal().contentEl.action("moc-confirm").click(); modal().close(); await second; expect(f.writes()).toBe(0);
  });
  it("uses the approved model snapshot with the original 200-token request only after confirmation", async () => {
    const f = fixture(); f.clusters[0].description = "";
    vi.stubGlobal("window", { setTimeout: (fn: () => void) => { fn(); return 0; } });
    const pending = f.plugin.generateMOCsFromClusters(); await flush();
    const frozenModel = f.plugin.settings.model;
    expect(mocks.call).not.toHaveBeenCalled(); modal().contentEl.action("moc-confirm").click(); await pending;
    expect(mocks.call).toHaveBeenCalledOnce();
    expect(mocks.call).toHaveBeenCalledWith(expect.objectContaining({ model: frozenModel }), expect.any(String), expect.stringContaining("A/Note.md"), { maxTokens: 200 });
    expect(f.text.get("MOCs/Topic.md")).toContain("Synthetic description");
  });
  it("does not revive a preparation after its plugin owner is unloaded", async () => {
    const f = fixture(); const pending = f.plugin.generateMOCsFromClusters(); await flush();
    Object.assign(f.plugin, { mocEpoch: 1 }); modal().close(); await pending;
    expect(f.writes()).toBe(0); expect(mocks.call).not.toHaveBeenCalled();
    let release!: (index: { getClusters: () => ClusterRecord[] }) => void;
    Object.assign(f.plugin, { noteIndexPromise: new Promise(resolve => { release = resolve; }) });
    const late = f.plugin.generateMOCsFromClusters(); Object.assign(f.plugin, { mocEpoch: 2 });
    release({ getClusters: () => f.clusters }); await late; expect(mocks.Modal.opened).toHaveLength(1);
  });
  it("fails closed on a destination read failure and blocks a file used as folder", async () => {
    const f = fixture(); await f.vault.createFolder("MOCs"); await f.vault.create("MOCs/Topic.md", "Old"); const written = f.writes();
    f.vault.read.mockRejectedValueOnce(new Error("private")); await f.plugin.generateMOCsFromClusters();
    expect(mocks.Modal.opened).toHaveLength(0); expect(f.writes()).toBe(written); expect(mocks.notices.at(-1)).not.toContain("private");
    f.files.set("MOCs", new mocks.TFile("MOCs")); const prepared = await prepareMocs(f.app, f.clusters, f.plugin.settings);
    expect(prepared.error).toContain("destination is a file");
  });
});
