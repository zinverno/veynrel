import { describe, expect, it, vi } from "vitest";
import { digest } from "../batch/ledger";
import { blank, InboxStore, quota } from "./store";

vi.mock("obsidian", () => ({ getLanguage: () => "en" }));
function fixture() {
  const files = new Map<string, string>();
  let exists = false;
  const io = {
    read: async (p: string) => files.get(p)!,
    write: async (p: string, v: string) => {
      files.set(p, v);
    },
    remove: async (p: string) => {
      files.delete(p);
    },
    list: async () => ({ files: [...files.keys()], folders: [] }),
    mkdir: async () => {
      exists = true;
    },
    stat: async (p: string) =>
      p === "inbox"
        ? exists
          ? { type: "folder" as const, size: 0, ctime: 0, mtime: 0 }
          : null
        : files.has(p)
          ? {
              type: "file" as const,
              ctime: 0,
              mtime: 0,
              size: new TextEncoder().encode(files.get(p)).length,
            }
          : null,
  };
  const open = () => new InboxStore(io, "inbox");
  return { files, io, open, store: open() };
}
const row = () => blank("Inbox/A.md", { ctime: 1, mtime: 2, size: 3 });
const guard = () => {};
describe("Inbox witnessed commits", () => {
  it("reopens legacy attempts and preserves only validated request fingerprints and receipt IDs", async () => {
    const { store, open } = fixture(), entry = row();
    await store.load();
    const legacy = { id: crypto.randomUUID(), run: crypto.randomUUID(), at: 1, phase: "dispatch" as const };
    const recent = { ...legacy, id: crypto.randomUUID(), requestSha256: await digest("consented request"),
      generationId: "rai-1234-example", phase: "failed" as const };
    entry.attempts.push(legacy, recent);
    await store.put(entry.path, 0, entry, guard);
    const fresh = open();
    await fresh.load();
    expect(fresh.records.get(entry.path)?.attempts).toEqual([legacy, recent]);
    recent.requestSha256 = "arbitrary input";
    await expect(fresh.put(entry.path, 1, entry, guard)).rejects.toThrow("storage");
  });
  it("serializes readers, rejects a competing revision and clears one item", async () => {
    const { store, open } = fixture(),
      a = row(),
      b = { ...row(), path: "Inbox/B.md" };
    await store.load();
    const first = store.put(a.path, 0, a, guard),
      race = store.put(a.path, 0, a, guard);
    await first;
    await expect(race).rejects.toThrow("stale");
    await Promise.all([
      store.put(b.path, 0, b, guard),
      store.verify(),
      store.load(),
    ]);
    await store.put(a.path, 1, null, guard);
    const fresh = open();
    await fresh.load();
    expect([...fresh.records.keys()]).toEqual([b.path]);
    expect(fresh.used).toBeGreaterThan(0);
  });
  it.each(["full", "witness", "readback"])(
    "recovers the prior committed generation after %s",
    async (mode) => {
      const { store, io, open, files } = fixture(),
        a = row();
      await store.load();
      await store.put(a.path, 0, a, guard);
      const original = io.write;
      io.write = async (p, t) => {
        if (
          (mode === "full" && p.endsWith("alternate")) ||
          (mode === "witness" && p.endsWith("witness"))
        )
          throw Error("ENOSPC");
        await original(
          p,
          mode === "readback" && p.endsWith("alternate") ? "torn" : t,
        );
      };
      await expect(
        store.put(a.path, 1, { ...a, deferred: true }, guard),
      ).rejects.toThrow();
      expect(store.failed).toBe(true);
      const reopened = open();
      await reopened.load();
      expect(reopened.records.get(a.path)?.deferred).toBe(false);
      expect(files.get("inbox/records")).toBeTruthy();
    },
  );
  it.each([
    "empty",
    "orphan",
    "keys",
    "schema",
    "version",
    "duplicate",
    "result",
    "attempts",
    "path",
    "witness",
    "oversize",
  ])("rejects %s without replacing bytes", async (reason) => {
    const { files, io, store } = fixture(),
      a = row();
    const raw =
      reason === "empty"
        ? ""
        : reason === "keys"
          ? '{"version":1,"version":1,"items":[]}'
          : reason === "oversize"
            ? "x".repeat(quota.total + 1)
            : JSON.stringify({
                version: reason === "version" ? 2 : 1,
                remaining: [],
                items:
                  reason === "schema"
                    ? null
                    : reason === "duplicate"
                      ? [a, a]
                      : reason === "attempts"
                        ? [{ ...a, attempts: Array(13).fill({}) }]
                        : reason === "result"
                          ? [{ ...a, result: {} }]
                          : reason === "path"
                            ? [{ ...a, path: "../x.md" }]
                            : [a],
              });
    await io.mkdir();
    files.set("inbox/records", raw);
    if (reason !== "orphan")
      files.set(
        "inbox/witness",
        reason === "witness" ? "0".repeat(64) : await digest(raw),
      );
    const before = [...files];
    await expect(store.load()).rejects.toThrow("storage");
    await expect(store.put(a.path, 0, a, guard)).rejects.toThrow("storage");
    expect([...files]).toEqual(before);
  });
  it("separates vaults and guards deletion and limits", async () => {
    const A = fixture(),
      B = fixture(),
      a = row();
    await A.store.put(a.path, 0, a, guard);
    await B.store.load();
    expect(B.store.records.size).toBe(0);
    await expect(
      A.store.put(a.path, 1, null, () => {
        throw Error("expired");
      }),
    ).rejects.toThrow("expired");
    expect(A.store.records.size).toBe(1);
    await expect(
      A.store.put(
        a.path,
        1,
        {
          ...a,
          related: Array.from({ length: 9 }, () => ({
            method: "manual" as const,
            path: "B.md",
            digest: "a".repeat(64),
            start: 0,
            end: 1,
          })),
        },
        guard,
      ),
    ).rejects.toThrow();
  });
});
