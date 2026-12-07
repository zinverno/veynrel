import "./tests/protectedMarkdownFixture";
import { expect, it, vi } from "vitest";
import type { App, Editor, Menu, MenuItem, PluginManifest } from "obsidian";
import { TFile } from "obsidian";

vi.mock("./atomization/generativeModal", () => ({ GenerativeAtomizationModal: vi.fn(function () { return { open() {} }; }), AtomizationPicker: class {} }));
vi.mock("obsidian", () => ({
  Plugin: class { constructor(public app: App) {} },
  Notice: class { hide() {} }, FuzzySuggestModal: class {}, Modal: class {
    titleEl = { setText() {} };
    open() { Object.assign(this, { bar: { setAttribute() {} }, text: { setText() {} }, spinner: { addClass() {} } }); }
    close() {}
  }, PluginSettingTab: class {}, Component: class {},
  TFile: class {}, TFolder: class {},
  getLanguage: () => "en",
}));
it("keeps marked editor selection out of the model with a cold file cache", async () => {
  const { default: Plugin } = await vi.importActual<typeof import("./main")>("./main.ts");
  const file = { path: "Untracked.md" } as TFile;
  const editor = { getValue: () => "---\nveynrel-service: organization-report\n---\nSelected private material", getSelection: () => "Selected private material" } as Editor;
  const app = { vault: { getFileByPath: () => file }, workspace: { activeEditor: { file, editor } } } as unknown as App;
  const plugin = new Plugin(app, {} as PluginManifest);
  const api = await import("./api");
  const send = vi.spyOn(api, "callOpenRouter");
  await plugin.quickAction(editor, editor.getSelection(), "shorten", "quick-shorten", file);
  expect(send).not.toHaveBeenCalled();
  send.mockRestore();
});
it("sends only allowed metadata when the legacy vault audit sees a cold cache", async () => {
  const { default: Plugin } = await vi.importActual<typeof import("./main")>("./main.ts");
  const bytes = new Map([["Hidden.md", "---\nveynrel-service: organization-report\n---\nPrivate report body"], ["Ordinary.md", "Private ordinary body"]]);
  const files = [...bytes.keys()].map(path => Object.assign(new TFile(), { path, basename: path.slice(0, -3), stat: { mtime: 1, size: bytes.get(path)!.length } }));
  const app = { vault: { configDir: ".obsidian", getMarkdownFiles: () => files, getFileByPath: (path: string) => files.find(f => f.path === path),
    read: async (file: TFile) => bytes.get(file.path) }, metadataCache: { getFileCache: () => null, resolvedLinks: {} } } as unknown as App;
  const api = await import("./api");
  const send = vi.spyOn(api, "callOpenRouter").mockRejectedValue(new Error("End audit fixture"));
  vi.stubGlobal("window", { setTimeout });
  try {
    await new Plugin(app, {} as PluginManifest).runVaultAudit();
    expect(send).toHaveBeenCalledOnce();
    const prompt = send.mock.calls[0][2];
    expect(prompt).toContain("Ordinary.md");
    expect(prompt).not.toContain("Hidden");
    expect(prompt).not.toContain("Private");
    files.splice(1);
    send.mockClear();
    await new Plugin(app, {} as PluginManifest).runVaultAudit();
    expect(send).not.toHaveBeenCalled();
  } finally { send.mockRestore(); vi.unstubAllGlobals(); }
});
it("keeps all six context actions using only public menu methods", async () => {
  const { default: AIHubPlugin } = await vi.importActual<typeof import("./main")>("./main.ts");
  const items: Array<{ title: string; section: string; click?: unknown }> = [];
  const menu = {
    addSeparator: vi.fn(),
    addItem: (configure: (item: MenuItem) => void) => {
      const record = { title: "", section: "", click: undefined as unknown };
      const item: MenuItem = {
        setTitle: (title: string) => { record.title = title; return item; },
        setSection: (section: string) => { record.section = section; return item; },
        setIcon: () => item,
        setChecked: () => item,
        setDisabled: () => item,
        setWarning: () => item,
        setIsLabel: () => item,
        onClick: (click: unknown) => { record.click = click; return item; },
      };
      configure(item);
      items.push(record);
    },
  };
  const plugin = new AIHubPlugin({} as App, {} as PluginManifest);
  const source = { path: "Chosen/Note.md" } as TFile;
  const atomize = vi.spyOn(plugin, "atomizeNote").mockResolvedValue();
  plugin.addContextMenuItems(menu as unknown as Menu, { getSelection: () => "selection" } as Editor, source);
  expect(items).toHaveLength(6);
  (items[5].click as () => void)(); expect(atomize).toHaveBeenCalledWith(source); atomize.mockRestore();
  expect(new Set(items.map(({ title }) => title)).size).toBe(6);
  expect(items.every(({ section, click }) => section === "ai-hub" && typeof click === "function")).toBe(true);
});

it("shares the consent modal, performs no automatic generation, and permits a later launch", async () => {
  const { default: AIHubPlugin } = await vi.importActual<typeof import("./main")>("./main.ts");
  const { GenerativeAtomizationModal } = await import("./atomization/generativeModal");
  const plugin = new AIHubPlugin({} as App, {} as PluginManifest);
  const file = { path: "Projects/Alpha.md" } as TFile;
  const first = plugin.atomizeNote(file);
  expect(plugin.atomizeNote(file)).toBe(first);
  expect(vi.mocked(GenerativeAtomizationModal)).toHaveBeenCalledTimes(1);
  const finish = vi.mocked(GenerativeAtomizationModal).mock.calls[0][3]; finish(); await first;
  const second = plugin.atomizeNote(file);
  expect(vi.mocked(GenerativeAtomizationModal)).toHaveBeenCalledTimes(2);
  vi.mocked(GenerativeAtomizationModal).mock.calls[1][3](); await second;
});
