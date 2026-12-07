import { TFile, TFolder, type App } from "obsidian";
import { afterEach, expect, it, vi } from "vitest";
import { InboxInventory } from "./inventory";

vi.mock("obsidian", () => ({ TFile: class {}, TFolder: class {} }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([false, true])("yields for sustained work and retains rows changed during the scan (slow: %s)", async slow => {
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  const children: TFile[] = Array.from({ length: 64 }, (_, index) =>
    Object.assign(Object.create(TFile.prototype) as TFile, {
      path: `Inbox/${index}.md`, basename: String(index), extension: "md", stat: { mtime: 1 },
    }));
  const folder = Object.assign(Object.create(TFolder.prototype) as TFolder, { path: "Inbox", children });
  const app = {
    vault: {
      configDir: ".obsidian",
      adapter: { stat: async () => null },
      getFileByPath: (path: string) => children.find(file => file.path === path),
    },
    metadataCache: { getFileCache: () => { if (slow) time++; return {}; } },
  } as unknown as App;
  const inventory = new InboxInventory(app);
  const timeout = vi.fn((resolve: () => void) => {
    const file = children[0];
    if (file.basename === "0") {
      const old = file.path;
      file.basename = "renamed";
      file.path = "Inbox/renamed.md";
      inventory.update(file, old);
    }
    resolve();
  });
  vi.stubGlobal("window", { setTimeout: timeout });

  await inventory.scan(folder, () => true);

  expect(inventory.rows.size).toBe(64);
  expect(inventory.rows.has("Inbox/0.md")).toBe(!slow);
  expect(inventory.rows.has("Inbox/renamed.md")).toBe(slow);
  expect(timeout).toHaveBeenCalledTimes(slow ? 2 : 0);
});
