import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { App, Plugin } from "obsidian";
import type { AIHubSettings } from "../settings";
import { setLanguage, t } from "../i18n";
import { buildRagPrompt } from "../rag/ragPrompt";
import {
  prepareEvidenceCatalog,
  evidenceRequest,
} from "../consolidation/relationshipEvidence";
import type { SavedNote } from "../consolidation/savedNote";
import { tagRequest } from "../consolidation/tagAnalyzer";
import { recallRoles } from "../recall/authoring";
import frozen from "../tests/fixtures/instruction-defaults.json";
import { PromptRegistry } from "./registry";
import {
  decodeFile,
  makeDocument,
  readDocument,
  safeFolder,
  validateText,
} from "./files";
import { sampleRequest } from "./preview";
import { stageMessages } from "./stageMessages";
import { lineDiff } from "./diff";
import { defaultSystem, editRoles, semanticText, workflowIds } from "./catalog";
vi.mock("obsidian", () => ({ getLanguage: () => "en" }));

describe("default request capture from main after #162", () => {
  for (const lang of ["en", "ru"] as const)
    for (const id of workflowIds.filter(id=>id!=="material-classify"))
      it(lang + " " + id, () => {
        setLanguage(lang);
        const system = defaultSystem(id),
          material = "Synthetic note.",
          task = "Synthetic task",
          path = "A.md";
        let roles = { system, user: material };
        if (
          id.startsWith("editor-") ||
          id.startsWith("quick-") ||
          id.startsWith("batch-") ||
          id === "style" ||
          id === "dataview"
        )
          roles = editRoles(
            id,
            material,
            id.startsWith("quick-") ||
              (id.startsWith("batch-") && id !== "batch-custom")
              ? semanticText(id)
              : task,
          );
        else if (id === "recall")
          roles = recallRoles(system, material, {
            count: 5,
            goal: "remember",
            instructions: "",
          });
        else if (id === "pair") {
          const note = (s: string) =>
            ({ path: s, content: material }) as SavedNote;
          roles.user = evidenceRequest(
            prepareEvidenceCatalog([note(path), note("B.md")]),
          ).replace(
            /[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}(?=:[AB]:)/gu,
            "<nonce>",
          );
        } else if (id === "ask")
          roles = buildRagPrompt(task, { sources: [], usedCodePoints: 0 });
        else if (id === "taxonomy") roles.user = tagRequest(material, {}, []);
        else if (id === "moc")
          roles.user = t("@moc_desc_user", { name: "Example", files: path });
        else if (id === "audit") roles.user = task;
        else if (id === "deep-map")
          roles.user = t("@map_user", { payload: material, n: 1 });
        else if (id === "deep-cluster" || id === "deep-merge")
          roles.user = t(
            id === "deep-merge" ? "@merge_user" : "@cluster_user",
            { data: "[]" },
          );
        else if (id === "deep-final")
          roles.user = t("@final_user", {
            clusters: "[]",
            total: 1,
            orphans: 0,
            draft: 1,
            dev: 0,
            pol: 0,
          });
        else if (id === "deep-single")
          roles.user = t("@single_user", {
            path,
            content: material,
            tags: "#synthetic",
            out: 0,
            inn: 0,
          });
        expect(
          createHash("sha256")
            .update(roles.system + "\0" + roles.user)
            .digest("hex"),
        ).toBe(frozen[lang][id]);
      });
});
function fixture() {
  type File = {
    path: string;
    extension: string;
    stat: { size: number; mtime: number };
    body: string;
  };
  const files = new Map<string, File>(),
    folders = new Map<string, { children: File[] }>(),
    on = new Map<string, (...args: unknown[]) => void>(),
    cleanup: (() => void)[] = [];
  let settings = {} as AIHubSettings,
    fail = false,
    editor: string | undefined;
  const vault = {
    configDir: ".obsidian",
    on: (k: string, fn: (...a: unknown[]) => void) => on.set(k, fn),
    getFileByPath: (p: string) => files.get(p),
    getAbstractFileByPath: (p: string) => files.get(p) ?? folders.get(p),
    createFolder: async (p: string) => {
      folders.set(p, { children: [] });
    },
    create: async (p: string, body: string) => {
      if (files.has(p)) throw Error("collision");
      const f = {
        path: p,
        body,
        extension: "md",
        stat: { size: body.length, mtime: 1 },
      };
      files.set(p, f);
      folders.get(p.split("/")[0])?.children.push(f);
      on.get("create")?.(f);
      return f;
    },
    readBinary: async (f: File) => new TextEncoder().encode(f.body).buffer,
  };
  const app = {
    vault,
    workspace: {
      on: () => ({}),
      getLeavesOfType: () =>
        editor === undefined
          ? []
          : [
              {
                view: {
                  file: [...files.values()][0],
                  getMode: () => "source",
                  editor: { getValue: () => editor },
                },
              },
            ],
    },
  };
  const registry = new PromptRegistry(
    app as unknown as App,
    () => settings,
    async (fn, guard) => {
      const copy = structuredClone(settings);
      fn(copy);
      if (fail) throw Error("save failed");
      guard();
      settings = copy;
    },
    {
      register: (f: () => void) => cleanup.push(f),
      registerEvent: () => {},
    } as unknown as Plugin,
  );
  return {
    registry,
    vault,
    files,
    settings: () => settings,
    setFail: (v: boolean) => {
      fail = v;
    },
    edit: (s?: string) => {
      editor = s;
    },
    close: () => cleanup.forEach((fn) => fn()),
    changed: (f: File) => {
      f.stat.mtime++;
      on.get("modify")?.(f);
    },
  };
}
it("rejects ambiguous metadata, unsafe paths and oversized text; BOM, Unicode and CRLF remain readable", () => {
  for (const p of [
    "/",
    "../Files",
    "Templates/test",
    ".obsidian/x",
    "Folder/..",
    "H:/files",
  ])
    expect(safeFolder(p, ".obsidian")).toBe(false);
  const input =
    "---\r\nveynrel_prompt: 1\r\nworkflow: style\r\n---\r\n\r\nТест 🗒\r\n";
  const bytes = Uint8Array.from(Buffer.from("\uFEFF" + input, "utf16le"));
  expect(readDocument(decodeFile(bytes.buffer), "style")).toBe("Тест 🗒");
  for (const data of [
    input.replace("1", "2"),
    input.replace("workflow:", "workflow: style\r\nworkflow:"),
    input.replace("style", "recall"),
    input.replace("---", "--- extra"),
  ])
    expect(() => readDocument(data, "style")).toThrow();
  expect(() => validateText("x".repeat(16001))).toThrow();
  expect(() => decodeFile(new ArrayBuffer(65537))).toThrow();
  const inert = "{secret} ${notAnExpression} <system>";
  expect(readDocument(makeDocument("style", inert), "style")).toBe(inert);
});
it("file is authoritative, conflicts are fenced across edit/restore, detach preserves bytes and scope", async () => {
  const f = fixture(),
    r = f.registry,
    ticket = r.ticket("style");
  await r.create(ticket, "Prompts", "Prompts/style.md", "A");
  const file = f.files.get("Prompts/style.md")!;
  const before = r.ticket("style");
  expect(await before.resolve()).toBe("A");
  expect(JSON.stringify(f.settings())).not.toContain('"text"');
  file.body = makeDocument("style", "B");
  f.changed(file);
  file.body = makeDocument("style", "A");
  f.changed(file);
  expect(before.current()).toBe(false);
  f.edit("unsaved");
  await expect(r.ticket("style").resolve()).rejects.toThrow();
  f.edit();
  const draft = r.ticket("style");
  f.setFail(true);
  await expect(r.set(draft, { kind: "local", text: "C" })).rejects.toThrow();
  expect(draft.current()).toBe(true);
  f.setFail(false);
  await r.set(draft);
  expect(file.body).toBe(makeDocument("style", "A"));
  expect(r.excludes(file.path)).toBe(true);
  expect(await r.ticket("style").resolve()).toBeUndefined();
  expect(await r.ticket("recall").resolve()).toBeUndefined();
  f.close();
});
it("rejects collision and mixed folders before modifying a binding or ordinary note", async () => {
  const f = fixture();
  await f.vault.createFolder("Mixed");
  const ordinary = await f.vault.create("Mixed/normal.md", "Keep this note");
  const ticket = f.registry.ticket("style");
  await expect(
    f.registry.create(ticket, "Mixed", "Mixed/style.md", "custom"),
  ).rejects.toThrow();
  expect(ordinary.body).toBe("Keep this note");
  expect(f.registry.excludes(ordinary.path)).toBe(false);
  await f.registry.create(ticket, "Dedicated", "Dedicated/style.md", "First");
  await expect(
    f.registry.create(
      f.registry.ticket("style"),
      "Dedicated",
      "Dedicated/style.md",
      "Second",
    ),
  ).rejects.toThrow();
  expect(await f.registry.ticket("style").resolve()).toBe("First");
});
it("retains a single Recall owner and invalidates only actual revisions", async () => {
  const f = fixture(),
    r = f.registry,
    ticket = r.ticket("recall");
  await r.set(ticket, { kind: "local", text: "Old Recall" }, false);
  expect(f.settings().recallPrompt).toBe("Old Recall");
  expect(r.ticket("recall").legacyRecall).toBe(true);
  const a = r.ticket("recall");
  await r.set(a, { kind: "local", text: "Old Recall" }, false);
  expect(a.current()).toBe(true);
  r.modelChanged();
  expect(a.current()).toBe(true);
  await r.set(a, { kind: "local", text: "New" });
  expect(r.ticket("recall").legacyRecall).toBe(false);
  expect(a.current()).toBe(false);
});
it.each([
  ["a\na\nb", "b\na\na"],
  ["Тест\r\n💡", "💡\nТест"],
  ["x\n".repeat(1200), "y\n".repeat(1200)],
])("diff reconstructs each original sequence", (a, b) => {
  const rows = lineDiff(a, b);
  expect(
    rows
      .filter((r) => r.kind !== "add")
      .map((r) => r.line)
      .join("\n"),
  ).toBe(a.replace(/\r\n/gu, "\n"));
  expect(
    rows
      .filter((r) => r.kind !== "remove")
      .map((r) => r.line)
      .join("\n"),
  ).toBe(b);
});

it("uses the owner’s audit snapshot and the chosen Dataview task in the preview", () => {
  setLanguage("en");
  const material = "Synthetic document";
  expect(sampleRequest("audit", material).user).toBe(
    stageMessages.audit(
      1,
      0,
      1,
      "NAME | PATH | TAGS | LINKS\nSynthetic document | Example.md |  | 0\n",
    ),
  );
  expect(sampleRequest("dataview", material)).toEqual(
    editRoles("dataview", "", material),
  );
});
