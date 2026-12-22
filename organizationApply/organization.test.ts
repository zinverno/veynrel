import { describe, it, expect, vi } from "vitest";
import { TFile, TFolder } from "obsidian";
import { localNoteFixture } from "../tests/localNoteFixture";
import { formatOrganization, byteLength } from "./format";
import { assertIndependent, validPath, linkProof, type Input } from "./plan";
import { replaceReference } from "./dependencies";
import { ApplyPreferences } from "./preferences";
import { OrganizationApply, validateRecord } from "./service";
import { checksum } from "../consolidation/operationJournal";
import type { ClassificationProposal } from "../classification/session";
import type { OrganizationRegistry } from "../consolidation/organizationRegistry";
import type { RouteResult } from "../consolidation/routing";
vi.mock("obsidian", async () => {
  const yaml = await vi.importActual<{ load(s: string): unknown }>("js-yaml");
  return {
    TFile: class {},
    TFolder: class {},
    MarkdownView: class {},
    getLanguage: () => "en",
    parseYaml: (s: string) => yaml.load(s),
    parseLinktext: (s: string) => ({ path: s.split("#")[0], subpath: s.match(/#.*$/u)?.[0] }),
    resolveSubpath: (_: unknown, part: string) => part === "#Anchor" ? {} : null,
  };
});
const route: RouteResult = {
  status: "resolved",
  revision: 1,
  reason: "type",
  ruleIds: ["knowledge"],
  folder: "Folder",
  path: "Folder/Reviewed.md",
  properties: { kind: "note" },
  tags: ["topic"],
};
async function fixture() {
  const f = localNoteFixture(),
    { app, vault, files, contents, adapter } = f;
  const source = "Source.md",
    target = route.path!,
    original = "My note.\n",
    rules = "Rules.md";
  const put = (path: string, body: string) => {
    const file = Object.assign(new TFile(), {
      path,
      name: path.split("/").pop()!,
      basename: path.split("/").pop()!.slice(0, -3),
      extension: "md",
      stat: { ctime: 1, mtime: 2, size: byteLength(body) },
    });
    files.set(path, file);
    contents.set(path, body);
    f.cache(path);
    return file;
  };
  put(source, original);
  put(rules, "Organization rules");
  for (const file of files.values()) file.name = file.path.split("/").pop()!;
  const folder = Object.assign(new TFolder(), {
    name: "Folder",
    path: "Folder",
  });
  const folders = (p: string) =>
    [...files.values()].filter(
      (x) => x.path.slice(0, Math.max(0, x.path.lastIndexOf("/"))) === p,
    );
  Object.defineProperty(folder, "children", { get: () => folders("Folder") });
  const root = Object.assign(new TFolder(), { path: "/", name: "/" });
  Object.defineProperty(root, "children", {
    get: () => [...folders(""), folder],
  });
  Object.assign(vault, {
    getFiles: () => [...files.values()],
    getRoot: () => root,
    getAbstractFileByPath: (p: string) =>
      files.get(p) ?? (p === "Folder" ? folder : null),
    readBinary: async (n: TFile) =>
      new TextEncoder().encode(contents.get(n.path)).buffer,
    on: () => ({}),
    offref: () => {},
  });
  adapter.exists.mockImplementation(
    async (p) =>
      f.disk.has(p) || f.folders.has(p) || files.has(p) || p === "Folder",
  );
  Object.assign(adapter, {
    getResourcePath: (p: string) => "app://window/test-vault/" + p,
  });
  const rename = vi.fn(async (file: TFile, dst: string) => {
    if (files.has(dst)) throw Error("occupied");
    const text = contents.get(file.path)!;
    files.delete(file.path);
    contents.delete(file.path);
    file.path = dst;
    file.name = dst.split("/").pop()!;
    files.set(dst, file);
    contents.set(dst, text);
    f.cache(dst);
  });
  Object.assign(vault, { rename });
  Object.assign(app.metadataCache, {
    resolvedLinks: {},
    unresolvedLinks: {},
    on: () => ({}),
    offref: () => {},
  });
  const registry = {
    path: rules,
    generation: 1,
    revision: 1,
    isManaged: () => false,
    definitions: { routing: { rules: [] } },
    verifyRevision: () => Promise.resolve(true),
  } as unknown as OrganizationRegistry;
  const owner = f.restart();
  const attach = () => {
    owner.attachOrganization(
      (gate) =>
        new OrganizationApply(app, "ai-knowledge-hub", () => registry, gate),
    );
    return owner.organization!;
  };
  const service = attach();
  const proposal: ClassificationProposal = {
    source: {
      kind: "saved-note",
      path: source,
      digest: await checksum(original),
    },
    registry: { path: rules, revision: 1, sourceRevision: "current" },
    fields: { typeId: "note", projectId: null, title: "Reviewed" },
    origin: "manual",
    existingMetadata: {},
    route,
    related: [],
  };
  const input: Input = {
    label: source,
    read: async () => ({ proposal: structuredClone(proposal) }),
  };
  const prepare = () => service.review(input, false, () => true),
    apply = async (t: Awaited<ReturnType<typeof prepare>>) =>
      service.apply(
        [t],
        () => false,
        () => {},
      );

  return {
    ...f,
    source,
    target,
    original,
    put,
    service,
    prepare,
    apply,
    rename,
    owner,
    registry,
    input,
    attach,
    proposal,
  };
}
describe("Organization journal and authority boundaries", () => {
  it("a reviewed move is one-use and Undo restores exact paths and bytes", async () => {
    const f = await fixture(),
      t = await f.prepare();
    expect(f.disk.size).toBe(0);
    await f.apply(t);
    expect(f.contents.get(f.target)).toBe(f.original);
    expect(f.contents.has(f.source)).toBe(false);
    await expect(f.apply(t)).rejects.toThrow("used");
    const [row] = await f.service.history();
    expect(row.state).toBe("after");
    await f.service.undo(await f.service.undoReview(row.id, () => true));
    expect(f.contents.get(f.source)).toBe(f.original);
    expect(f.contents.has(f.target)).toBe(false);
    expect((await f.service.history())[0].state).toBe("undone");
  });
  it("manifest tampering cannot change reviewed destination", async () => {
    const f = await fixture(),
      t = await f.prepare();
    t.plan.destination = "Folder/Other.md";
    await expect(f.apply(t)).rejects.toThrow();
    expect(f.rename).not.toHaveBeenCalled();
  });
  it.each([
    "editor",
    "identity",
    "source",
    "occupied",
    "rules",
    "consent",
    "bytes",
  ])("refuses a late %s before the first file mutation", async (kind) => {
    const f = await fixture();
    let active = true;
    const t = await f.service.review(f.input, false, () => active);
    if (kind === "editor") f.editor();
    if (kind === "identity") f.put(f.source, f.original);
    if (kind === "source") f.edit(f.source, "User edit");
    if (kind === "occupied") f.put(f.target, "Existing");
    if (kind === "rules") f.edit("Rules.md", "Edited rules");
    if (kind === "consent") active = false;
    if (kind === "bytes") f.contents.set(f.source, "Changed");
    await expect(f.apply(t)).rejects.toThrow();
    expect(f.rename).not.toHaveBeenCalled();
  });
  it.each(["backup", "intent", "witness"])(
    "storage failure at %s cannot trigger a file replay",
    async (fault) => {
      const f = await fixture(),
        t = await f.prepare();
      if (fault === "backup")
        f.adapter.copy.mockRejectedValueOnce(Error("disk full"));
      else {
        const write = f.adapter.write.getMockImplementation()!;
        f.adapter.write.mockImplementation(async (p, r) => {
          if (
            (fault === "intent" && p.endsWith("record.json")) ||
            (fault === "witness" && p.includes("/mark-"))
          )
            throw Error("disk full");
          return write(p, r);
        });
      }
      await expect(f.apply(t)).rejects.toThrow();
      expect(f.rename).toHaveBeenCalledTimes(fault === "witness" ? 1 : 0);
      const rows = await f.service.history();
      expect(rows[0].state).toBe(fault === "witness" ? "after" : "damaged");
      await f.service.history();
      expect(f.rename).toHaveBeenCalledTimes(fault === "witness" ? 1 : 0);
    },
  );
  it("preserves later user edits on inverse and rejects a replaced journal", async () => {
    const f = await fixture();
    await f.apply(await f.prepare());
    const [row] = await f.service.history();
    const t = await f.service.undoReview(row.id, () => true);
    f.edit(f.target, "User edit");
    await expect(f.service.undo(t)).rejects.toThrow();
    expect(f.contents.get(f.target)).toBe("User edit");
    const path = [...f.disk.keys()].find((p) => p.endsWith("/record.json"))!;
    f.disk.set(path, "{");
    expect((await f.service.history())[0].damaged).toBe(true);
    await expect(f.service.blockers(["Other.md"])).rejects.toThrow();
  });
  it("both requests share the existing exclusive execution boundary", async () => {
    const f = await fixture(),
      a = await f.prepare(),
      b = await f.prepare();
    const outcomes = await Promise.allSettled([f.apply(a), f.apply(b)]);
    expect(outcomes.map((x) => x.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    expect(f.rename).toHaveBeenCalledTimes(1);
  });
  it("changing the plan and public checksum together cannot replace confirmed bytes", async () => {
    const f = await fixture(),
      t = await f.prepare();
    t.plan.destination = "Folder/Other.md";
    t.hash = await checksum(JSON.stringify(t.plan));
    await expect(f.apply(t)).rejects.toThrow("stale");
    expect(f.disk.size).toBe(0);
  });
  it("refuses a destination occupied while writing the backup", async () => {
    const f = await fixture(),
      t = await f.prepare(),
      copy = f.adapter.copy.getMockImplementation()!;
    f.adapter.copy.mockImplementation(async (a, b) => {
      await copy(a, b);
      f.put(f.target, "Keep the other file");
    });
    await expect(f.apply(t)).rejects.toThrow();
    expect(f.contents.get(f.target)).toBe("Keep the other file");
    expect(f.rename).not.toHaveBeenCalled();
  });
  it("inverse denies a new incoming link without mutating either note", async () => {
    const f = await fixture();
    await f.apply(await f.prepare());
    const [row] = await f.service.history(),
      t = await f.service.undoReview(row.id, () => true);
    f.put("New.md", "[[Reviewed]]");
    await expect(f.service.undo(t)).rejects.toThrow();
    expect(f.contents.get("New.md")).toBe("[[Reviewed]]");
    expect(f.contents.get(f.target)).toBe(f.original);
  });
  it("inverse storage interruption preserves actual files and blocks automatic replay", async () => {
    const f = await fixture();
    await f.apply(await f.prepare());
    const [row] = await f.service.history(),
      t = await f.service.undoReview(row.id, () => true);
    f.rename.mockRejectedValueOnce(Error("interruption"));
    await expect(f.service.undo(t)).rejects.toThrow();
    expect(f.contents.get(f.target)).toBe(f.original);
    expect((await f.service.history())[0]).toMatchObject({
      pending: true,
      undo: true,
    });
    await expect(f.service.blockers([f.target])).rejects.toThrow("recovery");
    await f.service.undo(await f.service.undoReview(row.id, () => true));
    expect(f.contents.get(f.source)).toBe(f.original);
    expect((await f.service.history())[0].state).toBe("undone");
  });
  it("preferences require explicit storage, the same scope and the current rule", async () => {
    const f = await fixture(),
      rule = {
        id: "one",
        enabled: true,
        match: { typeId: "idea" },
        destination: { folder: "Folder" },
      };
    Object.assign(f.registry, {
      definitions: { routing: { rules: [rule] } },
      sourceRevision: "one/1",
    });
    const prefs = new ApplyPreferences(
      f.app,
      "ai-knowledge-hub",
      () => f.registry,
      Promise.resolve("here"),
    );
    expect(await prefs.list()).toEqual([]);
    await prefs.change("idea", null, "one");
    const [row] = await prefs.list();
    expect(await prefs.active(row)).toBe(true);
    const other = new ApplyPreferences(
      f.app,
      "ai-knowledge-hub",
      () => f.registry,
      Promise.resolve("elsewhere"),
    );
    expect(await other.active(row)).toBe(false);
    Object.assign(f.registry, { sourceRevision: "two/2" });
    expect(await prefs.active(row)).toBe(false);
    await expect(prefs.change("idea", null, "missing")).rejects.toThrow();
    await prefs.change("idea", null, null);
    expect(await prefs.list()).toEqual([]);
  });
  it("batch limits and overlapping read and write sets are checked before dispatch", async () => {
    const f = await fixture(),
      p = (await f.prepare()).plan;
    const make = (i: number) => ({
      ...p,
      source: { ...p.source, path: "Inbox/" + i + ".md" },
      destination: "Folder/" + i + ".md",
    });
    const twenty = Array.from({ length: 20 }, (_, i) => make(i));
    expect(() => assertIndependent(twenty)).not.toThrow();
    expect(() => assertIndependent([...twenty, make(20)])).toThrow("limit");
    expect(() => assertIndependent([])).toThrow("limit");
    expect(() => assertIndependent([p, p])).toThrow("overlap");
    expect(() =>
      assertIndependent([p, { ...make(21), destination: "Other/Reviewed.md" }]),
    ).toThrow("overlap");
    expect(() =>
      assertIndependent([p, { ...make(21), inputs: [p.destination] }]),
    ).toThrow("overlap");
  });
  it("independently rejects recalculated records with invalid path or corrupted hashes", async () => {
    const f = await fixture();
    await f.apply(await f.prepare());
    const r = (await f.service.history())[0].record!;
    r.plan.destination = "../private.md";
    r.id = await checksum(JSON.stringify({ ...r, id: "" }));
    await expect(validateRecord(r, r.id)).rejects.toThrow("storage");
  });
  it("moves a unique short wiki target only while both paths resolve the same physical note", async () => {
    const f = await fixture();
    const reference = f.put("Notes/Guide.md", "# Anchor");
    const resolve = vi.fn(() => reference);
    f.app.metadataCache.getFirstLinkpathDest = resolve;
    const proof = () =>
      linkProof(f.app, f.source, f.target, "[[Guide#Anchor|read]]", new Set());
    expect(proof()).toEqual([reference.path]);
    expect(() => linkProof(f.app, f.source, f.target, "[[Guide#Missing]]", new Set())).toThrow("links");
    expect(resolve).toHaveBeenCalledWith("Guide", f.source);
    expect(resolve).toHaveBeenCalledWith("Guide", f.target);
    f.put("Other/Guide.md", "# Another");
    expect(proof).toThrow("links");
  });

  it("link proof refuses incomplete coverage, inbound references, unsafe relative links and embeds", async () => {
    const f = await fixture();
    const check = (s: string) =>
      linkProof(f.app, f.source, f.target, s, new Set());
    expect(() => check("[x](../other.md)")).toThrow("links");
    expect(() => check("![[audio.ogg]]")).toThrow("links");
    expect(() => check("[[x#heading|text]]")).toThrow("links");
    f.app.metadataCache.unresolvedLinks = { "Consumer.md": { Reviewed: 1 } };
    expect(() => check("plain")).toThrow("links");
    f.app.metadataCache.unresolvedLinks = {};
    f.caches.delete(f.files.get("Rules.md")!);
    expect(() => check("plain")).toThrow("coverage");
  });
  it("normalization and traversal never produce writable destinations", () => {
    for (const p of [
      "../evil.md",
      "/outside.md",
      "A/e\u0301.md",
      "Folder/CON.md",
      "A/.private.md",
      "A/a\0.md",
    ])
      expect(validPath(p)).toBe(false);
  });
});
describe("Deterministic formatting", () => {
  it("preserves BOM CRLF unknown scalar keys, comments, fenced code and existing tags", () => {
    const t =
      "\uFEFF---\r\n# keep\r\nmy_key: true\r\ntags: [personal] # existing\r\n---\r\n\x60\x60\x60js\r\na();\r\n\x60\x60\x60\r\n";
    expect(formatOrganization(t, route, "", "Name")).toBe(
      t.replace(
        "tags: [personal] # existing",
        'tags: ["personal","topic"] # existing\r\nkind: "note"',
      ),
    );
  });
  it.each([
    "kind: another",
    "kind: one\nkind: two",
    "unknown: |\n  paragraph",
    "bad: [not-closed",
    "tags: {b: 1}",
    "other: [a, {nested: value}]",
    "tag: existing",
  ])("blocks uncertain frontmatter without coercion: %s", (yaml) => {
    expect(() =>
      formatOrganization("---\n" + yaml + "\n---\nbody", route, "", "Name"),
    ).toThrow();
  });
  it("renders literal title and one body; rejects executable and duplicate placeholders", () => {
    expect(
      formatOrganization(
        "body",
        { ...route, properties: {}, tags: [] },
        "# {{title}}\n\n{{content}}",
        "Name",
      ),
    ).toBe("# Name\n\nbody");
    expect(() =>
      formatOrganization("# Name", route, "# {{title}}", "Name"),
    ).toThrow("template");
    expect(
      formatOrganization(
        "body",
        { ...route, properties: {}, tags: [] },
        "# {{title}}\n{{content}}",
        "{{content}}",
      ),
    ).toBe("# {{content}}\nbody");
    for (const t of [
      "<% tp %>",
      "{{unknown}}",
      "{{content}}{{content}}",
      "<script>unsafe</script>",
    ])
      expect(() => formatOrganization("body", route, t, "Name")).toThrow(
        "template",
      );
  });
});
describe("Explicit inbound move plan", () => {
  it.each([
    ["[[Source#Anchor|alias]]", "[[Folder/Reviewed#Anchor|alias]]"],
    ["[alias](Source#Anchor)", "[alias](Folder/Reviewed.md#Anchor)"],
    ["![[Source#Anchor]]", "![[Folder/Reviewed#Anchor]]"],
  ])("shows exactly the planned target, alias and fragment for %s", (original, after) => {
    expect(replaceReference({ offset: 0, original, link: "Source#Anchor" },
      "Ref.md", "Source.md", "Folder/Reviewed.md")).toBe(after);
  });
  async function linked() {
    const f = await fixture();
    for (const p of ["First.md", "Second.md"]) f.put(p, "Note [[Source]]!");
    const cache = f.app.metadataCache;
    Object.defineProperty(cache, "resolvedLinks", {
      get() {
        const result: Record<string, Record<string, number>> = {};
        for (const [path, file] of f.files) {
          const links = cache.getFileCache(file)?.links ?? [];
          for (const ref of links) {
            const to = cache.getFirstLinkpathDest(ref.link, path);
            if (to) (result[path] ??= {})[to.path] = 1;
          }
        }
        return result;
      },
    });
    return f;
  }
  it("rejects an outgoing target replaced under the same name and timestamps", async () => {
    const f = await linked();
    const text = "[[Guide]]";
    f.put("Guide.md", "old");
    f.put(f.source, text);
    f.proposal.source.digest = await checksum(text);
    const t = await f.prepare();
    expect(t.plan.links).toEqual(["Guide.md"]);
    f.put("Guide.md", "new");
    await expect(f.apply(t)).rejects.toThrow("stale");
    expect(f.rename).not.toHaveBeenCalled();
  });
  it("pins outgoing references again for a separate Undo review", async () => {
    const f = await linked();
    f.put("Guide.md", "old");
    f.put(f.source, "[[Guide]]");
    f.proposal.source.digest = await checksum("[[Guide]]");
    await f.apply(await f.prepare());
    const [row] = await f.service.history();
    const inverse = await f.service.undoReview(row.id, () => true);
    f.put("Guide.md", "new");
    await expect(f.service.undo(inverse)).rejects.toThrow("stale");
    expect(f.rename).toHaveBeenCalledTimes(1);
    expect(f.contents.get(f.target)).toBe("[[Guide]]");
    expect(f.contents.get("First.md")).toBe("Note [[Folder/Reviewed]]!");
  });
  it("binds exact dependency images to preview, backup, Apply and Undo", async () => {
    const f = await linked(),
      t = await f.prepare();
    expect(t.plan.dependencies?.map((d) => d.path)).toEqual([
      "First.md",
      "Second.md",
    ]);
    await f.apply(t);
    expect(f.contents.get("First.md")).toBe("Note [[Folder/Reviewed]]!");
    const [row] = await f.service.history();
    const inverse = await f.service.undoReview(row.id, () => true);
    await f.service.undo(inverse);
    expect(f.contents.get("Second.md")).toBe("Note [[Source]]!");
    expect(f.contents.get("First.md")).toBe("Note [[Source]]!");
  });
  it("rejects ambiguous stems, unindexed inbound paths and changed dependencies", async () => {
    const f = await linked(),
      t = await f.prepare();
    f.put("Second.md", "edited [[Source]]!");
    await expect(f.apply(t)).rejects.toThrow();
    expect(f.rename).not.toHaveBeenCalled();
    f.app.metadataCache.unresolvedLinks["Other.md"] = { Source: 1 };
    await expect(f.prepare()).rejects.toThrow();
    delete f.app.metadataCache.unresolvedLinks["Other.md"];
    f.put("Folder/Source.md", "twin");
    await expect(f.prepare()).rejects.toThrow();
  });
  it("keeps an interrupted prefix recoverable after restart without replay", async () => {
    const f = await linked(),
      t = await f.prepare();
    const process = f.vault.process.getMockImplementation()!;
    f.vault.process
      .mockImplementationOnce(process)
      .mockRejectedValueOnce(Error("offline"));
    await expect(f.apply(t)).rejects.toThrow("offline");
    const fresh = f.attach(),
      [row] = await fresh.history();
    expect(row).toMatchObject({ state: "mixed", undo: true, pending: true });
    const inverse = await fresh.undoReview(row.id, () => true);
    expect(inverse.restore).toEqual(["First.md"]);
    await fresh.undo(inverse);
    expect(f.contents.get(f.source)).toBe(f.original);
    expect(f.contents.get("First.md")).toBe("Note [[Source]]!");
    expect(f.vault.process).toHaveBeenCalledTimes(3);
  });
  it("refuses a rewritten dependency even when a later save restored the same bytes", async () => {
    const f = await linked();
    await f.apply(await f.prepare());
    const [row] = await f.service.history();
    await f.vault.process(f.files.get("First.md")!, (s) => s);
    await expect(f.attach().undoReview(row.id, () => true)).rejects.toThrow(
      "undo-conflict",
    );
    expect(f.contents.get(f.target)).toBe(f.original);
  });
  it("keeps the inverse recoverable when restoring a prefix is interrupted", async () => {
    const f = await linked();
    await f.apply(await f.prepare());
    const [row] = await f.service.history();
    const inverse = await f.service.undoReview(row.id, () => true);
    f.vault.process
      .mockImplementationOnce(f.vault.process.getMockImplementation()!)
      .mockRejectedValueOnce(Error("offline"));
    await expect(f.service.undo(inverse)).rejects.toThrow("offline");
    const fresh = f.attach(),
      [recovered] = await fresh.history();
    expect(recovered).toMatchObject({
      state: "mixed",
      undo: true,
      pending: true,
    });
    const next = await fresh.undoReview(row.id, () => true);
    expect(next.restore).toEqual(["Second.md"]);
    await fresh.undo(next);
    expect(f.contents.get(f.source)).toBe(f.original);
  });
  it("rejects forged replacement text even with recomputed hashes", async () => {
    const f = await linked();
    await f.apply(await f.prepare());
    const [row] = await f.service.history(),
      r = structuredClone(row.record!);
    const d = r.plan.dependencies![0];
    d.after += " unplanned";
    d.afterHash = await checksum(d.after);
    r.id = await checksum(JSON.stringify({ ...r, id: "" }));
    await expect(validateRecord(r, r.id)).rejects.toThrow("storage");
  });
  it("never overwrites a late edit during an inverse or a new incoming link", async () => {
    const f = await linked();
    await f.apply(await f.prepare());
    const [row] = await f.service.history();
    const inverse = await f.service.undoReview(row.id, () => true);
    f.put("Third.md", "[[Folder/Reviewed]]");
    await expect(f.service.undo(inverse)).rejects.toThrow();
    f.put("Third.md", "plain");
    f.put("First.md", "late change");
    await expect(f.service.undoReview(row.id, () => true)).rejects.toThrow();
    expect(f.contents.get("First.md")).toBe("late change");
  });
});
