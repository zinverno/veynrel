import "../tests/protectedMarkdownFixture";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { App, TFile } from "obsidian";
import { ApiRequestError, callOpenRouter } from "../api";
import { batchIds } from "../instructions/catalog";
import { BatchCoordinator, recordedState, type Plan } from "./coordinator";
import { digest, LIMIT, lastEvent, type Operation } from "./ledger";
import { recallRequest, verifyMaterial } from "./material";
import { serializeRecallInsertion } from "../recall/authoring";
import type { RecallProductPort } from "../recall/product/types";

const rev = vi.hoisted(() => ({ epoch: 0 }));
vi.mock("obsidian", () => ({
  MarkdownView: class {},
  getLanguage: () => "en",
  parseYaml: () => ({}),
  normalizePath: (p: string) => p,
}));
vi.mock("../api", async (original) => ({
  ...(await original<typeof import("../api")>()),
  callOpenRouter: vi.fn(),
}));
vi.mock("../instructions/registry", () => ({
  instructionPath: (_v: object, p: string) => p.startsWith("Prompts/"),
  registryFor: () => ({
    ticket: (id: string) => {
      const v = rev.epoch;
      return {
        id,
        resolve: async () => undefined,
        assert: () => {
          if (v !== rev.epoch) throw Error("stale");
        },
      };
    },
  }),
}));
const api = vi.mocked(callOpenRouter);
const original = "Learning material and examples.\n";
const choice = (p: Plan) =>
  p.choices.map(({ index }) => ({ index, action: "new" as const }));
function fixture(n = 1, body = original) {
  const disk = new Map<string, string>(),
    dirs = new Set<string>(),
    objects = new Map<string, TFile>(),
    imported = new Set<string>();
  const files = Array.from(
    { length: n },
    (_, i) =>
      ({
        path: "Notes/" + i + ".md",
        stat: { ctime: 123, mtime: 123, size: Buffer.byteLength(body) },
      }) as TFile,
  );
  for (const f of files) {
    objects.set(f.path, f);
    disk.set(f.path, body);
  }
  const adapter = {
    read: async (p: string) => {
      if (!disk.has(p)) throw Error("missing");
      return disk.get(p)!;
    },
    stat: async (p: string) =>
      disk.has(p)
        ? { type: "file", size: Buffer.byteLength(disk.get(p)!) }
        : dirs.has(p)
          ? { type: "folder", size: 0 }
          : null,
    write: vi.fn(async (p: string, s: string) => {
      disk.set(p, s);
    }),
    exists: async (p: string) => dirs.has(p) || disk.has(p),
    mkdir: async (p: string) => {
      if (dirs.has(p)) throw Error("exists");
      dirs.add(p);
    },
    list: async (p: string) => ({
      folders: [...dirs].filter((k) => k.slice(0, k.lastIndexOf("/")) === p),
      files: [...disk.keys()].filter(
        (k) => k.slice(0, k.lastIndexOf("/")) === p,
      ),
    }),
  };
  const vault = {
    adapter,
    configDir: ".custom",
    getFileByPath: (p: string) => objects.get(p),
    getAbstractFileByPath: (p: string) => objects.get(p),
    read: (f: TFile) => adapter.read(f.path),
    process: vi.fn(async (f: TFile, fn: (s: string) => string) => {
      disk.set(f.path, fn(disk.get(f.path)!));
    }),
  };
  const app = {
    vault,
    workspace: { getLeavesOfType: () => [] },
  } as unknown as App;
  const settings = {
    provider: "ollama" as const,
    apiKey: "private-auth-fixture",
    baseUrl: "http://localhost:12345/v1",
    model: "local",
    temperature: 0.3,
    topK: 5,
  };
  const containsCards = vi.fn(async (p: string) => imported.has(p)),
    refreshNote = vi.fn(async (p: string) => {
      imported.add(p);
      return "updated";
    });
  const review = vi.fn(async (_app: unknown, _path: string, _before: string, _after: string, _signal: AbortSignal) => true);
  const owner = () =>
    new BatchCoordinator(
      app,
      "plugin",
      () => settings,
      () => ({ containsCards, refreshNote }) as unknown as RecallProductPort,
      review,
    );
  const c = owner(),
    prepare = (op: Operation = "batch-custom", supplement = false) =>
      c.prepare(files, "Task", op, supplement);
  return {
    c,
    owner,
    files,
    disk,
    dirs,
    adapter,
    objects,
    vault,
    prepare,
    settings,
    containsCards,
    review,
    refreshNote,
  };
}
beforeEach(() => {
  api.mockReset();
  rev.epoch = 0;
  api.mockResolvedValue("Transformed note.");
});
describe("Durable Batch execution", () => {
  it("requires an explicit generated-card review for new and recovered batch output", async () => {
    const f = fixture();
    f.review.mockResolvedValueOnce(false);
    api.mockResolvedValue("A factual question?::An answer.");
    const plan = await f.prepare("recall");
    await f.c.run(plan, choice(plan));
    expect(f.review).toHaveBeenCalledOnce();
    expect(f.disk.get(f.files[0].path)).toBe(original);
    expect(f.refreshNote).not.toHaveBeenCalled();
    const owner = f.owner(), saved = await owner.resume(plan.manifest.id, [0], false);
    await owner.run(saved, [{index: 0, action: "apply"}]);
    expect(f.review).toHaveBeenCalledTimes(2);
    expect(f.disk.get(f.files[0].path)).toBe(f.review.mock.calls[1][3]);
    expect(api).toHaveBeenCalledOnce();
  });
  it("rejects an untracked service source before a batch can be confirmed or sent", async () => {
    const f = fixture(1, "---\nveynrel-service: organization-report\n---\nPrivate report");
    await expect(f.prepare()).rejects.toThrow("source");
    expect(api).not.toHaveBeenCalled();
  });
  it.each([...batchIds, "batch-custom"] as Operation[])(
    "single dispatch, verified local effects, frozen inventory for %s",
    async (op) => {
      const f = fixture(),
        p = await f.prepare(op);
      if (op === "recall") api.mockResolvedValue("Question?::Answer.");
      expect(await f.c.ledger.ids()).toEqual([]);
      f.objects.set("Notes/Later.md", {} as TFile);
      await f.c.run(p, choice(p));
      const restarted = f.owner(),
        job = await restarted.ledger.load(p.manifest.id);
      expect(job.head).toMatchObject({ files: 1, done: 1, intents: 1 });
      expect(job.rows[0][0].events.map((e) => e.phase)).toEqual([
        "dispatch",
        "prepared",
        "write",
        "saved",
        "success",
      ]);
      expect((await restarted.inspect(job, 0)).state).toBe("done");
      expect(api).toHaveBeenCalledTimes(1);
      expect(api.mock.calls[0][3]).toMatchObject({ requireFinishReason: true });
      expect([...f.disk.values()].join(" ")).not.toContain(
        "private-auth-fixture",
      );
      expect(f.refreshNote).toHaveBeenCalledTimes(Number(op === "recall"));
      f.disk.set(f.files[0].path, "human replacement");
      expect((await restarted.inspect(job, 0)).state).toBe("changed");
    },
  );
  it.each([
    ["dispatch", false, "new", 0],
    ["dispatch", true, "unknown", 0],
    ["prepared", false, "unknown", 1],
    ["prepared", true, "apply", 1],
    ["write", false, "apply", 1],
    ["write", true, "apply", 1],
    ["saved", false, "import", 1],
    ["saved", true, "import", 1],
    ["success", false, "import", 1],
    ["success", true, "done", 1],
  ] as const)(
    "fault at %s after acknowledgement=%s",
    async (stage, after, expected, calls) => {
      const f = fixture();
      api.mockResolvedValue("Question?::Answer.");
      const p = await f.prepare("recall");
      const actual = f.c.ledger.record.bind(f.c.ledger);
      vi.spyOn(f.c.ledger, "record").mockImplementation(async (...args) => {
        if (args[3].phase === stage && !after) throw Error("power");
        await actual(...args);
        if (args[3].phase === stage && after) throw Error("power");
      });
      await expect(f.c.run(p, choice(p))).rejects.toThrow();
      expect(api).toHaveBeenCalledTimes(calls);
      const c = f.owner(),
        job = await c.ledger.load(p.manifest.id);
      expect((await c.inspect(job, 0)).state).toBe(expected);
      if (expected === "apply" || expected === "import") {
        const imports = f.refreshNote.mock.calls.length,
          writes = f.vault.process.mock.calls.length;
        f.settings.model = "";
        const local = await c.resume(job.head.id, [0], false);
        await c.run(local, [{ index: 0, action: expected }]);
        expect(api).toHaveBeenCalledTimes(calls);
        expect(f.vault.process.mock.calls.length).toBe(
          writes + Number(expected === "apply"),
        );
        expect(f.refreshNote.mock.calls.length).toBe(Math.max(imports, 1));
        expect((await c.ledger.load(job.head.id)).head.done).toBe(1);
      }
    },
  );
  it("fails closed on a third source, wrong or missing backup and torn or missing page", async () => {
    const f = fixture(),
      p = await f.prepare();
    vi.spyOn(f.c.source, "write").mockRejectedValue(Error("interrupt"));
    await expect(f.c.run(p, choice(p))).rejects.toThrow();
    const c = f.owner(),
      job = await c.ledger.load(p.manifest.id);
    const path = f.files[0].path;
    f.disk.set(path, "Third state");
    expect((await c.inspect(job, 0)).state).toBe("changed");
    const backup = [...f.disk.keys()].find((k) => k.startsWith(".ai-backup-"))!;
    f.disk.set(backup, "damaged");
    await expect(c.inspect(job, 0)).rejects.toThrow("backup");
    f.disk.delete(backup);
    await expect(c.inspect(job, 0)).rejects.toThrow();
    const page = [...f.disk.keys()].find((k) => k.endsWith("/page-0"))!;
    f.disk.set(page, "{}");
    await expect(c.ledger.load(job.head.id)).rejects.toThrow();
    f.disk.delete(page);
    await expect(c.ledger.load(job.head.id)).rejects.toThrow();
    expect(f.disk.get(path)).toBe("Third state");
    expect(api).toHaveBeenCalledTimes(1);
  });
  it.each([
    "unexpectedCompletion",
    "outputLimit",
    "emptyResponse",
    "http",
    "invalidEnvelope",
  ] as const)("records %s without writing or replaying", async (code) => {
    const f = fixture(),
      p = await f.prepare();
    api.mockRejectedValue(new ApiRequestError(code, "private provider body"));
    await f.c.run(p, choice(p));
    const job = await f.c.ledger.load(p.manifest.id);
    expect(lastEvent(job.rows[0]).phase).toBe(
      code === "http" ? "failed" : "incomplete",
    );
    expect(f.disk.get(f.files[0].path)).toBe(original);
    expect([...f.disk.values()].join(" ")).not.toContain(
      "private provider body",
    );
    expect(api).toHaveBeenCalledTimes(1);
  });
  it("reconciles an unknown remote outcome and retains separately confirmed repeat attempts", async () => {
    const f = fixture(),
      p = await f.prepare();
    api.mockRejectedValueOnce(Error("socket"));
    await expect(f.c.run(p, choice(p))).rejects.toThrow();
    const c = f.owner(),
      ordinary = await c.resume(p.manifest.id);
    await expect(
      c.run(ordinary, [{ index: 0, action: "repeat" }]),
    ).rejects.toThrow("scope");
    const retry = await c.resume(p.manifest.id, [0], true, true);
    await c.run(retry, [{ index: 0, action: "repeat" }]);
    const j = await c.ledger.load(p.manifest.id);
    expect(j.rows[0]).toHaveLength(2);
    expect(j.rows[0][0].id).not.toBe(j.rows[0][1].id);
    expect(api).toHaveBeenCalledTimes(2);
  });
  it("stops after the active unit and serializes simultaneous starts across views", async () => {
    const f = fixture(2),
      p = await f.prepare();
    let finish: (s: string) => void;
    api.mockImplementationOnce(
      () =>
        new Promise((r) => {
          finish = r;
        }),
    );
    const run = f.c.run(p, choice(p));
    await vi.waitFor(() => expect(api).toHaveBeenCalledTimes(1));
    await expect(f.owner().run(p, choice(p))).rejects.toThrow("busy");
    await f.c.stop();
    finish!("Good.");
    await run;
    const job = await f.owner().ledger.load(p.manifest.id);
    expect(job.head).toMatchObject({ stop: true, intents: 1, done: 1 });
  });
  it.each(["dispose", "ticket", "recreate", "move", "edit"] as const)(
    "no late write after %s",
    async (change) => {
      const f = fixture(),
        p = await f.prepare();
      api.mockImplementationOnce(async () => {
        if (change === "dispose") f.c.dispose();
        if (change === "ticket") rev.epoch++;
        if (change === "move") f.objects.delete(f.files[0].path);
        if (change === "recreate")
          f.objects.set(f.files[0].path, { ...f.files[0] });
        if (change === "edit") f.disk.set(f.files[0].path, "human");
        return "AI";
      });
      await expect(f.c.run(p, choice(p))).rejects.toThrow();
      expect(f.vault.process).not.toHaveBeenCalled();
      expect(f.disk.get(f.files[0].path)).toBe(
        change === "edit" ? "human" : original,
      );
    },
  );
  it("identical generic output has its own receipt and never rewrites the note", async () => {
    const f = fixture(),
      p = await f.prepare();
    api.mockResolvedValue(original);
    await f.c.run(p, choice(p));
    const j = await f.c.ledger.load(p.manifest.id);
    expect(lastEvent(j.rows[0]).phase).toBe("unchanged");
    expect(j.head.done).toBe(1);
    expect(f.vault.process).not.toHaveBeenCalled();
    expect(api).toHaveBeenCalledTimes(1);
  });
  it("freezes only the checked subset as the complete new inventory", async () => {
    const f = fixture(3),
      p = await f.prepare();
    await f.c.run(p, [{ index: 2, action: "new" }]);
    const j = await f.c.ledger.load(p.manifest.id);
    expect(j.manifest.files.map((f) => f.path)).toEqual([f.files[2].path]);
    expect(j.head).toMatchObject({ files: 1, done: 1, intents: 1 });
    expect(api).toHaveBeenCalledTimes(1);
    expect(f.disk.get(f.files[0].path)).toBe(original);
  });
  it("records local interruption without acquiring consent to repeat", async () => {
    const f = fixture(),
      p = await f.prepare();
    api.mockRejectedValueOnce(Error("offline"));
    await expect(f.c.run(p, choice(p))).rejects.toThrow();
    await f.c.reconcileInterrupted(p.manifest.id, 0);
    const j = await f.c.ledger.load(p.manifest.id);
    expect(lastEvent(j.rows[0]).phase).toBe("interrupted");
    expect(api).toHaveBeenCalledTimes(1);
    expect(f.vault.process).not.toHaveBeenCalled();
    const next = await f.c.resume(j.head.id);
    expect(next.choices[0].state).toBe("repeat");
    await expect(f.c.run(next, [{ index: 0, action: "new" }])).rejects.toThrow(
      "scope",
    );
  });
  it("detects storage failure before payload and before backup, exposes the original file", async () => {
    for (const boundary of [".result", ".ai-backup-"]) {
      const f = fixture(),
        p = await f.prepare(),
        write = f.adapter.write.getMockImplementation()!;
      f.adapter.write.mockImplementation(async (path, s) => {
        if (path.includes(boundary)) throw Error("space");
        await write(path, s);
      });
      await expect(f.c.run(p, choice(p))).rejects.toThrow();
      expect(f.vault.process).not.toHaveBeenCalled();
      expect(f.disk.get(f.files[0].path)).toBe(original);
    }
  });
  it("refuses a request when the budget cannot retain the result, and does not erase the ledger", async () => {
    const f = fixture(),
      p = await f.prepare();
    const j = await f.c.ledger.create(p.manifest);
    const path = [...f.disk.keys()].find((k) => k.endsWith("/head"))!;
    const head = JSON.stringify({ ...j.head, used: LIMIT.ledger - 1024 });
    f.disk.set(path, head);
    f.disk.set(path + ".check", await digest(head));
    const plan = await f.c.resume(j.head.id);
    await expect(f.c.run(plan, choice(plan))).rejects.toThrow("capacity");
    expect(api).not.toHaveBeenCalled();
    expect(f.disk.get(path)).toBe(head);
  });
  it("blocks an orphan response, unsupported version, changed endpoint and aborted preparation", async () => {
    const f = fixture(),
      p = await f.prepare();
    api.mockRejectedValueOnce(Error("no receipt"));
    await expect(f.c.run(p, choice(p))).rejects.toThrow();
    const j = await f.c.ledger.load(p.manifest.id);
    const base = [...f.disk.keys()]
      .find((k) => k.endsWith("/head"))!
      .slice(0, -4);
    f.disk.set(base + j.rows[0][0].id + ".result", "orphan evidence");
    await expect(f.c.resume(j.head.id, [0], true, true)).rejects.toThrow();
    f.settings.baseUrl += "other";
    await expect(f.c.resume(j.head.id)).rejects.toThrow("recipe");
    const header = JSON.stringify({ ...j.head, version: 2 });
    f.disk.set(base + "head", header);
    f.disk.set(base + "head.check", await digest(header));
    await expect(f.c.ledger.load(j.head.id)).rejects.toThrow();
    const controller = new AbortController();
    controller.abort();
    await expect(
      f.c.prepare(
        f.files,
        "task",
        "batch-custom",
        false,
        undefined,
        controller.signal,
      ),
    ).rejects.toThrow("stale");
    expect(api).toHaveBeenCalledTimes(1);
    expect(f.vault.process).not.toHaveBeenCalled();
  });
  it("keeps local cleanup explicit and preserves backups", async () => {
    const f = fixture(),
      p = await f.prepare(),
      trash = vi.fn(async () => {});
    Object.assign(f.adapter, { trashLocal: trash });
    await f.c.run(p, choice(p));
    f.disk.set(f.files[0].path, "human");
    await expect(f.c.removeCompleted(p.manifest.id)).rejects.toThrow("source");
    expect(trash).not.toHaveBeenCalled();
    f.disk.set(f.files[0].path, "Transformed note.");
    await f.c.removeCompleted(p.manifest.id);
    expect(trash).toHaveBeenCalledExactlyOnceWith(
      ".custom/plugins/plugin/batch-jobs/" + p.manifest.id,
    );
    expect(
      [...f.disk.keys()].some((path) => path.startsWith(".ai-backup-")),
    ).toBe(true);
  });
  it("validates exact limits, corrupt controls, template and instruction exclusion", async () => {
    const f = fixture();
    await expect(
      f.c.prepare(Array(LIMIT.files + 1).fill(f.files[0]), "task", "recall"),
    ).rejects.toThrow("capacity");
    for (const path of [
      "../escape.md",
      "Prompts/private.md",
      "templates/a.md",
      ".custom/foo.md",
      "Custom Templates/T.md",
    ]) {
      f.files[0].path = path;
      f.disk.set(
        ".custom/templates.json",
        JSON.stringify({ folder: "Custom Templates" }),
      );
      await expect(f.prepare()).rejects.toThrow();
    }
    expect(api).not.toHaveBeenCalled();
  });
});
describe("Recall material and supplement", () => {
  it.each([
    "plain",
    "Юникод 😀\r\n",
    "\uFEFF---\r\ntags: []\r\n---\r\nЮникод😀",
    "A\n\n## Flashcards\nOld::Card\n## Notes\nB\n## Flashcards\nX::Y\n",
  ])("checks exact generated separators for %j", (source) => {
    const out = serializeRecallInsertion(source, ["Q::A"], "").newContent;
    verifyMaterial(source, out);
    expect(() =>
      verifyMaterial(source, out.replace(source.slice(0, 1), "altered")),
    ).toThrow();
  });
  it("preserves existing bytes, exact schedules and deduplicates conflicts and repeated output", async () => {
    const source =
      "Material\n\n## Flashcards\n#flashcards/topic Old?::Old.\n## Next\nMore.";
    const req = await recallRequest("Folder/A.md", source, "Prompt", true);
    expect(req.roles.user).toContain("Old?::Old.");
    await expect(req.finish("Old?::Different.\nNew?::New.")).rejects.toThrow(
      "question-conflict",
    );
    const result = await req.finish("Old?::Old.\nNew?::New.\nNew?::New.");
    expect(result.cards).toHaveLength(1);
    expect(result.text.split("New?::New.")).toHaveLength(2);
    expect(result.text).toContain("#flashcards/topic Old?::Old.");
    const dup = await req.finish("Old?::Old.");
    expect(dup).toEqual({ text: source, cards: [] });
  });
  it("receipt of all duplicates is independent of generation and repeat admission", async () => {
    const f = fixture(1, "Material.\n## Flashcards\nQ?::A.\n");
    api.mockResolvedValue("Q?::A.");
    const p = await f.prepare("recall", true);
    await f.c.run(p, choice(p));
    const j = await f.c.ledger.load(p.manifest.id);
    expect(lastEvent(j.rows[0]).phase).toBe("no-new");
    expect(f.vault.process).not.toHaveBeenCalled();
    expect(recordedState(j, 0)).toBe("done");
    expect(await digest(f.disk.get(f.files[0].path)!)).toBe(
      j.manifest.files[0].before,
    );
  });
});
