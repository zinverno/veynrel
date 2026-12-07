import { isRouterAiGenerationId } from "../apiOptions";
import type { DataAdapter } from "obsidian";
import { digest, ensure } from "../batch/ledger";
import {
  bytes,
  type Classification,
  type Fields,
  validateRetainedShape,
} from "../classification/contract";
import { routingPath } from "../consolidation/routing";
import { parseUniqueJson } from "../utils/parseUniqueJson";

export const quota = {
  files: 10000,
  batch: 20,
  attempts: 12,
  row: 65536,
  total: 4 * 1024 * 1024,
};
const phases = ["dispatch", "result", "failed", "incomplete", "not-sent"] as const;
export type Phase = (typeof phases)[number];
export interface Attempt {
  id: string;
  run: string;
  at: number;
  phase: Phase;
  requestSha256?: string;
  generationId?: string;
}
export interface ContextRef {
  method: "manual" | "local" | "embedding";
  path: string;
  digest: string;
  start: number;
  end: number;
}
export interface RecordEntry {
  version: 1;
  path: string;
  revision: number;
  ctime: number;
  mtime: number;
  size: number;
  digest: string | null;
  deferred: boolean;
  attempts: Attempt[];
  result: Classification | null;
  fields: Fields | null;
  option: number | null;
  rule: string | null;
  authority: string | null;
  authorityDigest: string | null;
  template: string | null;
  templateDigest: string | null;
  provenance: string | null;
  related: ContextRef[];
  destination: string | null;
}
export function blank(
  path: string,
  stat: { ctime: number; mtime: number; size: number },
): RecordEntry {
  return {
    version: 1,
    path,
    revision: 0,
    ctime: stat.ctime,
    mtime: stat.mtime,
    size: stat.size,
    digest: null,
    deferred: false,
    attempts: [],
    result: null,
    fields: null,
    option: null,
    rule: null,
    authority: null,
    authorityDigest: null,
    template: null,
    templateDigest: null,
    provenance: null,
    related: [],
    destination: null,
  };
}
const hash = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/u.test(v);
const uuid = (v: unknown) =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u.test(v);
const num = (v: unknown) => Number.isSafeInteger(v) && Number(v) >= 0;
function keys(v: unknown, expected: string[]) {
  ensure(
    v &&
      typeof v === "object" &&
      !Array.isArray(v) &&
      Object.keys(v).length === expected.length &&
      expected.every((k) => Object.prototype.hasOwnProperty.call(v, k)),
    "storage",
  );
}
function validate(r: RecordEntry) {
  keys(r, Object.keys(blank("x", { ctime: 0, mtime: 0, size: 0 })));
  ensure(
    r.version === 1 &&
      routingPath(r.path) &&
      num(r.revision) &&
      num(r.ctime) &&
      num(r.mtime) &&
      num(r.size) &&
      typeof r.deferred === "boolean",
    "storage",
  );
  ensure(
    [r.digest, r.authorityDigest, r.templateDigest, r.provenance].every(
      (v) => v === null || hash(v),
    ) &&
      [r.authority, r.template, r.destination].every(
        (v) => v === null || routingPath(v),
      ),
    "storage",
  );
  ensure(
    r.rule === null || (typeof r.rule === "string" && r.rule.length <= 80),
    "storage",
  );
  ensure(r.option === null || (num(r.option) && r.option <= 2), "storage");
  if (r.fields) {
    keys(r.fields, ["typeId", "projectId", "title"]);
    ensure(
      routingPath(r.fields.title) &&
        !r.fields.title.includes("/") &&
        typeof r.fields.typeId === "string" &&
        r.fields.typeId.length <= 80 &&
        (r.fields.projectId === null ||
          (typeof r.fields.projectId === "string" &&
            r.fields.projectId.length <= 128)),
      "storage",
    );
  } else ensure(r.fields === null && r.option === null, "storage");
  if (r.result !== null) {
    validateRetainedShape(r.result);
    ensure(
      Array.isArray(r.attempts) &&
        r.attempts.at(-1)?.phase === "result" &&
        !!r.provenance,
      "storage",
    );
  }
  ensure(
    Array.isArray(r.attempts) &&
      r.attempts.length <= quota.attempts &&
      new Set(r.attempts.map((a) => a.id)).size === r.attempts.length,
    "storage",
  );
  for (const a of r.attempts) {
    const fields = ["id", "run", "at", "phase"];
    if (a.requestSha256 !== undefined) {
      ensure(hash(a.requestSha256), "storage");
      fields.push("requestSha256");
    }
    if (a.generationId !== undefined) {
      ensure(isRouterAiGenerationId(a.generationId) && a.phase !== "not-sent", "storage");
      fields.push("generationId");
    }
    keys(a, fields);
    ensure(
      uuid(a.id) && uuid(a.run) && num(a.at) && phases.includes(a.phase),
      "storage",
    );
  }
  ensure(Array.isArray(r.related) && r.related.length <= 8, "storage");
  for (const c of r.related) {
    keys(c, ["path", "digest", "start", "end", "method"]);
    ensure(
      ["manual", "local", "embedding"].includes(c.method) &&
        routingPath(c.path) &&
        hash(c.digest) &&
        num(c.start) &&
        num(c.end) &&
        c.end > c.start &&
        c.end - c.start <= 800,
      "storage",
    );
  }
  ensure(
    !(r.result || r.fields) ||
      (!!r.digest && !!r.authorityDigest && !!r.authority),
    "storage",
  );
  ensure(bytes(JSON.stringify(r)) <= quota.row, "capacity");
}
type IO = Pick<
  DataAdapter,
  "stat" | "read" | "write" | "mkdir" | "list" | "remove"
>;
const writers = new WeakMap<object, Promise<unknown>>();
/** Same checked write/read-back protocol as Resume Batch, isolated from note journals. */
export class InboxStore {
  records = new Map<string, RecordEntry>();
  remaining: string[] = [];
  used = 0;
  failed = false;
  private witness: string | null = null;
  constructor(
    private readonly io: IO,
    private readonly root: string,
  ) {}
  private async read() {
    if (!(await this.io.stat(this.root)))
      return { hash: null, raw: "", active: null };
    const listing = await this.io.list(this.root),
      w = this.root + "/witness";
    const slots = [this.root + "/records", this.root + "/alternate"];
    ensure(
      !listing.folders.length &&
        listing.files.includes(w) &&
        listing.files.every((p) => p === w || slots.includes(p)),
      "storage",
    );
    const witness = await this.io.stat(w);
    ensure(witness?.type === "file" && witness.size === 64, "storage");
    const h = await this.io.read(w);
    ensure(hash(h), "storage");
    for (const active of slots.filter((p) => listing.files.includes(p))) {
      const file = await this.io.stat(active);
      ensure(file?.type === "file" && file.size <= quota.total, "storage");
      const raw = await this.io.read(active);
      if (raw && bytes(raw) === file.size && (await digest(raw)) === h)
        return { hash: h, raw, active };
    }
    throw Error("storage");
  }
  private async serialized(job: () => Promise<void>) {
    const next = Promise.resolve(writers.get(this.io))
      .catch(() => {})
      .then(job);
    writers.set(this.io, next);
    await next;
  }
  verify() {
    return this.serialized(() => this.verifyWitness());
  }
  private async verifyWitness() {
    try {
      ensure(
        !this.failed && (await this.read()).hash === this.witness,
        "storage",
      );
    } catch {
      this.failed = true;
      throw Error("storage");
    }
  }
  load() {
    return this.serialized(() => this.loadSnapshot());
  }
  private async loadSnapshot() {
    try {
      const data = await this.read(),
        parsed = data.raw
          ? parseUniqueJson(data.raw)
          : { version: 1, items: [], remaining: [] };
      ensure(this.witness === null || data.hash === this.witness, "storage");
      keys(parsed, ["version", "items", "remaining"]);
      const doc = parsed as {
        version: number;
        items: RecordEntry[];
        remaining: string[];
      };
      ensure(
        doc.version === 1 &&
          Array.isArray(doc.remaining) &&
          doc.remaining.length <= quota.files &&
          doc.remaining.every(routingPath) &&
          new Set(doc.remaining).size === doc.remaining.length &&
          Array.isArray(doc.items) &&
          doc.items.length <= quota.files,
        "storage",
      );
      const next = new Map<string, RecordEntry>();
      for (const row of doc.items) {
        validate(row);
        ensure(!next.has(row.path), "storage");
        next.set(row.path, row);
      }
      this.records = next;
      this.remaining = doc.remaining;
      this.witness = data.hash;
      this.used = bytes(data.raw);
      this.failed = false;
    } catch {
      this.failed = true;
      throw Error("storage");
    }
  }
  async put(
    path: string,
    expected: number,
    row: RecordEntry | null,
    guard: () => void,
    following: readonly string[] = [],
  ) {
    const commit = async () => {
      guard();
      ensure(!this.failed, "storage");
      ensure((this.records.get(path)?.revision ?? 0) === expected, "stale");
      const next = new Map(this.records);
      if (row) {
        const r = structuredClone(row);
        ensure(path === r.path, "storage");
        r.revision = expected + 1;
        validate(r);
        next.set(path, r);
      } else next.delete(path);
      ensure(
        following.length <= quota.batch && following.every(routingPath),
        "capacity",
      );
      const remaining = [...new Set([...this.remaining, ...following])].filter(
        (p) => p !== path,
      );
      ensure(remaining.length <= quota.files, "capacity");
      const raw = JSON.stringify({
        version: 1,
        items: [...next.values()],
        remaining,
      });
      ensure(bytes(raw) <= quota.total && next.size <= quota.files, "capacity");
      try {
        const before = await this.read();
        guard();
        ensure(before.hash === this.witness, "storage");
        if (before.hash === null) await this.io.mkdir(this.root);
        const h = await digest(raw);
        const target =
          this.root +
          (before.active === this.root + "/records"
            ? "/alternate"
            : "/records");
        await this.io.write(target, raw);
        ensure((await this.io.read(target)) === raw, "storage");
        guard();
        await this.io.write(this.root + "/witness", h);
        ensure((await this.read()).hash === h, "storage");
        if (before.active && before.active !== target)
          await this.io.remove(before.active);
        this.witness = h;
        this.records = next;
        this.remaining = remaining;
        this.used = bytes(raw);
      } catch (e) {
        this.failed = true;
        throw e;
      }
    };
    await this.serialized(commit);
  }
}
