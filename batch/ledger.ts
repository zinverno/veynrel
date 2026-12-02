import type { DataAdapter } from "obsidian";
import { batchIds } from "../instructions/catalog";
import {
  isRecord,
  isTimestamp,
  isVaultPath,
} from "../health/domain/validation";
import { isRecallId } from "../recall/domain/identity";

export type Operation = (typeof batchIds)[number] | "batch-custom";
export const LIMIT = {
  files: 10000,
  jobs: 10000,
  page: 64,
  attempts: 12,
  ledger: 128 * 1024 * 1024,
  manifest: 8 * 1024 * 1024,
  payload: 2 * 1024 * 1024,
  pageBytes: 2 * 1024 * 1024,
};
const bytes = (s: string) => new TextEncoder().encode(s);
export async function digest(text: string) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes(text))),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
export const phases = [
  "dispatch",
  "interrupted",
  "failed",
  "incomplete",
  "no-new",
  "unchanged",
  "prepared",
  "write",
  "saved",
  "success",
] as const;
export type Phase = (typeof phases)[number];
export interface Receipt {
  phase: Phase;
  at: number;
  run: string;
  mode: "new" | "resume" | "supplement";
  after?: string;
  cards?: string[];
  reason?: string;
}
export interface Attempt {
  id: string;
  events: Receipt[];
}
export interface Item {
  path: string;
  ctime: number;
  before: string;
  material: string;
}
export interface Recipe {
  op: Operation;
  supplement: boolean;
  query: string;
  provider: string;
  model: string;
  endpoint: string;
  recipient: string;
  language: string;
  temperature: number;
  maxTokens: number;
  frequencyPenalty: number | null;
  repetitionPenalty: number | null;
  instruction: string;
  roles: string;
  source: string;
}
export interface Manifest {
  version: 1;
  id: string;
  at: number;
  recipe: Recipe;
  files: Item[];
}
interface Header {
  version: 1;
  id: string;
  at: number;
  manifest: string;
  pages: (string | null)[];
  used: number;
  stop: boolean;
  files: number;
  op: Operation;
  supplement: boolean;
  done: number;
  intents: number;
  revision: number;
}
export interface Job {
  manifest: Manifest;
  head: Header;
  rows: Attempt[][];
}
type IO = Pick<DataAdapter, "stat" | "list" | "mkdir" | "write" | "read">;
const validId = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/u.test(v);
export const jobId = () => Date.now() + "-" + crypto.randomUUID();
const hash = (v: unknown): v is string =>
  typeof v === "string" && /^[\da-f]{64}$/u.test(v);
const number = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const str = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length <= max && !v.includes("\0");
export function safeNote(path: unknown): path is string {
  return (
    isVaultPath(path) &&
    /\.md$/iu.test(path) &&
    !path.split("/").some((part) => part.startsWith(".")) &&
    !/^templates\//iu.test(path)
  );
}
function op(v: unknown): v is Operation {
  return v === "batch-custom" || batchIds.some((id) => id === v);
}
export function ensure(ok: unknown, code = "ledger"): asserts ok {
  if (!ok) throw new Error(code);
}
function validateManifest(m: Manifest, id: string) {
  ensure(m && m.version === 1 && m.id === id && isTimestamp(m.at));
  const r = m.recipe;
  ensure(
    r &&
      op(r.op) &&
      typeof r.supplement === "boolean" &&
      (!r.supplement || r.op === "recall") &&
      str(r.query, 16000) &&
      str(r.provider, 128) &&
      str(r.model, 512) &&
      str(r.endpoint, 1024) &&
      hash(r.recipient) &&
      str(r.language, 16) &&
      Number.isFinite(r.temperature) &&
      number(r.maxTokens, 1, 1000000) &&
      (r.frequencyPenalty === null || Number.isFinite(r.frequencyPenalty)) &&
      (r.repetitionPenalty === null || Number.isFinite(r.repetitionPenalty)) &&
      hash(r.instruction) &&
      hash(r.roles) &&
      str(r.source, 4096),
  );
  ensure(
    Array.isArray(m.files) &&
      number(m.files.length, 1, LIMIT.files) &&
      m.files.every(
        (f) =>
          f &&
          safeNote(f.path) &&
          isTimestamp(f.ctime) &&
          hash(f.before) &&
          hash(f.material),
      ) &&
      new Set(m.files.map((f) => f.path)).size === m.files.length,
  );
}
const next: Record<Phase, Phase[]> = {
  interrupted: [],
  dispatch: [
    "interrupted",
    "incomplete",
    "failed",
    "prepared",
    "no-new",
    "unchanged",
  ],
  prepared: ["write"],
  write: ["saved"],
  saved: ["success"],
  failed: [],
  incomplete: [],
  "no-new": [],
  unchanged: [],
  success: [],
};
export const lastAttempt = (row: Attempt[]) => row[row.length - 1];
export const lastEvent = (row: Attempt[]) =>
  lastAttempt(row)?.events.slice(-1)[0];
export const resultOf = (row: Attempt[]) =>
  lastAttempt(row)?.events.find((e) => e.phase === "prepared");
function validRow(value: unknown, recall: boolean): asserts value is Attempt[] {
  const row = value as Attempt[];
  ensure(Array.isArray(row) && row.length <= LIMIT.attempts);
  const seen = new Set<string>();
  for (const [i, a] of row.entries()) {
    ensure(
      a &&
        validId(a.id) &&
        !seen.has(a.id) &&
        Array.isArray(a.events) &&
        number(a.events.length, 1, 5),
    );
    seen.add(a.id);
    if (i)
      ensure(
        ["dispatch", "interrupted", "failed", "incomplete"].includes(
          row[i - 1].events.slice(-1)[0].phase,
        ),
      );
    for (const [j, e] of a.events.entries()) {
      ensure(
        e &&
          isTimestamp(e.at) &&
          validId(e.run) &&
          ["new", "resume", "supplement"].includes(e.mode) &&
          (j
            ? next[a.events[j - 1].phase].includes(e.phase)
            : e.phase === "dispatch"),
      );
      ensure(recall ? e.phase !== "unchanged" : e.phase !== "no-new");
      if (e.phase === "prepared")
        ensure(
          hash(e.after) &&
            Array.isArray(e.cards) &&
            e.cards.length <= 15 &&
            (!recall ? !e.cards.length : e.cards.length > 0) &&
            e.cards.every(isRecallId) &&
            new Set(e.cards).size === e.cards.length,
        );
      else ensure(e.after === undefined && e.cards === undefined);
      ensure(
        e.reason === undefined ||
          ["provider", "output", "question-conflict"].includes(e.reason),
      );
    }
  }
}

export class BatchLedger {
  constructor(
    private io: IO,
    private root: string,
  ) {
    ensure(isVaultPath(root));
  }
  private dir(id: string) {
    ensure(/^\d{13}-/u.test(id) && validId(id.slice(14)));
    return this.root + "/" + id;
  }
  private async read(path: string, limit: number) {
    const stat = await this.io.stat(path);
    ensure(stat?.type === "file" && number(stat.size, 1, limit));
    const text = await this.io.read(path);
    ensure(bytes(text).length === stat.size);
    return text;
  }
  private async put(path: string, text: string, limit: number) {
    ensure(bytes(text).length <= limit, "capacity");
    await this.io.write(path, text);
    ensure((await this.read(path, limit)) === text);
  }
  async trashCompleted(job: Job, trash: (dir: string) => Promise<void>) {
    const h = await this.header(job.head.id);
    ensure(h.revision === job.head.revision && h.files === h.done, "stale");
    await trash(this.dir(h.id));
  }
  async ids() {
    if (!(await this.io.stat(this.root))) return [];
    const list = await this.io.list(this.root);
    ensure(!list.files.length && list.folders.length <= LIMIT.jobs);
    return list.folders.map((dir) => {
      const id = dir.slice(this.root.length + 1);
      ensure(this.dir(id) === dir);
      return id;
    });
  }
  async header(id: string): Promise<Header> {
    const base = this.dir(id) + "/head";
    const text = await this.read(base, 65536);
    ensure((await this.read(base + ".check", 128)) === (await digest(text)));
    const h = JSON.parse(text) as Header;
    ensure(
      h &&
        h.version === 1 &&
        h.id === id &&
        isTimestamp(h.at) &&
        hash(h.manifest) &&
        op(h.op) &&
        typeof h.supplement === "boolean" &&
        typeof h.stop === "boolean" &&
        number(h.files, 1, LIMIT.files) &&
        number(h.done, 0, h.files) &&
        number(h.intents, 0, h.files * LIMIT.attempts) &&
        number(h.used, 0, LIMIT.ledger) &&
        number(h.revision, 0, Number.MAX_SAFE_INTEGER) &&
        Array.isArray(h.pages) &&
        h.pages.length === Math.ceil(h.files / LIMIT.page) &&
        h.pages.every((p) => p === null || hash(p)),
    );
    return h;
  }
  private async head(h: Header) {
    const base = this.dir(h.id) + "/head",
      text = JSON.stringify(h);
    await this.put(base, text, 65536);
    await this.put(base + ".check", await digest(text), 128);
  }
  async create(m: Manifest) {
    validateManifest(m, m.id);
    const dir = this.dir(m.id),
      ids = await this.ids();
    ensure(ids.length < LIMIT.jobs && !ids.includes(m.id), "capacity");
    if (!(await this.io.stat(this.root))) await this.io.mkdir(this.root);
    await this.io.mkdir(dir);
    const text = JSON.stringify(m);
    await this.put(dir + "/inventory", text, LIMIT.manifest);
    const h: Header = {
      version: 1,
      id: m.id,
      at: m.at,
      manifest: await digest(text),
      files: m.files.length,
      op: m.recipe.op,
      supplement: m.recipe.supplement,
      done: 0,
      intents: 0,
      revision: 0,
      stop: false,
      used: bytes(text).length + 65536,
      pages: Array<string | null>(Math.ceil(m.files.length / LIMIT.page)).fill(
        null,
      ),
    };
    await this.head(h);
    return { manifest: m, head: h, rows: m.files.map(() => [] as Attempt[]) };
  }
  private async page(h: Header, p: number): Promise<Attempt[][]> {
    const path = this.dir(h.id) + "/page-" + p,
      n = Math.min(LIMIT.page, h.files - p * LIMIT.page);
    if (h.pages[p] === null) {
      ensure(!(await this.io.stat(path)));
      return Array.from({ length: n }, () => []);
    }
    const text = await this.read(path, LIMIT.pageBytes);
    ensure((await digest(text)) === h.pages[p]);
    const v: unknown = JSON.parse(text);
    ensure(
      isRecord(v) &&
        v.id === h.id &&
        v.page === p &&
        Array.isArray(v.rows) &&
        v.rows.length === n,
    );
    const rows: unknown[] = v.rows;
    ensure(
      rows.every((row): row is Attempt[] => {
        validRow(row, h.op === "recall");
        return true;
      }),
    );
    return rows;
  }
  async load(id: string): Promise<Job> {
    const h = await this.header(id),
      text = await this.read(this.dir(id) + "/inventory", LIMIT.manifest);
    ensure((await digest(text)) === h.manifest);
    const m = JSON.parse(text) as Manifest;
    validateManifest(m, id);
    ensure(
      h.files === m.files.length &&
        h.at === m.at &&
        h.op === m.recipe.op &&
        h.supplement === m.recipe.supplement,
    );
    const rows: Attempt[][] = [];
    for (let p = 0; p < h.pages.length; p += 8) {
      const pages = await Promise.all(
        h.pages.slice(p, p + 8).map((_, i) => this.page(h, p + i)),
      );
      for (const page of pages) rows.push(...page);
    }
    ensure(
      rows.reduce((n, r) => n + r.length, 0) === h.intents &&
        rows.filter((r) =>
          ["no-new", "unchanged", "success"].includes(lastEvent(r)?.phase),
        ).length === h.done,
    );
    return { head: h, manifest: m, rows };
  }
  async verifyWrite(job: Job, i: number, after: string) {
    const h = await this.header(job.head.id);
    ensure(JSON.stringify(h) === JSON.stringify(job.head));
    const page = await this.page(h, Math.floor(i / LIMIT.page));
    ensure(
      lastEvent(page[i % LIMIT.page])?.phase === "write" &&
        (await this.payload(job, i)) === after,
    );
  }
  async updateStop(job: Job, stop: boolean) {
    const h = await this.header(job.head.id);
    ensure(JSON.stringify(h) === JSON.stringify(job.head));
    const updated = { ...h, stop, revision: h.revision + 1 };
    await this.head(updated);
    job.head = updated;
  }
  async record(
    job: Job,
    index: number,
    attempt: string,
    event: Receipt,
    payload?: string,
    backupBytes = 0,
  ) {
    const h = await this.header(job.head.id),
      p = Math.floor(index / LIMIT.page);
    ensure(
      JSON.stringify(h) === JSON.stringify(job.head) &&
        number(index, 0, h.files - 1),
    );
    const rows = await this.page(h, p),
      row = rows[index % LIMIT.page];
    if (event.phase === "dispatch") row.push({ id: attempt, events: [] });
    ensure(lastAttempt(row)?.id === attempt);
    lastAttempt(row).events.push(event);
    validRow(row, h.op === "recall");
    const pageText = JSON.stringify({ id: h.id, page: p, rows }),
      path = this.dir(h.id) + "/page-" + p;
    const size = bytes(pageText).length,
      previousSize = (await this.io.stat(path))?.size ?? 0;
    const used =
      h.used +
      size -
      previousSize +
      (payload === undefined ? 0 : bytes(payload).length) +
      backupBytes;
    ensure(size <= LIMIT.pageBytes && used <= LIMIT.ledger, "capacity");
    if (payload !== undefined) {
      ensure(
        event.phase === "prepared" && event.after === (await digest(payload)),
      );
      const target = this.dir(h.id) + "/" + attempt + ".result";
      ensure(!(await this.io.stat(target)));
      await this.put(target, payload, LIMIT.payload);
    }
    await this.put(path, pageText, LIMIT.pageBytes);
    const pages = [...h.pages];
    pages[p] = await digest(pageText);
    const updated = {
      ...h,
      pages,
      used,
      revision: h.revision + 1,
      intents: h.intents + Number(event.phase === "dispatch"),
      done:
        h.done +
        Number(["success", "unchanged", "no-new"].includes(event.phase)),
    };
    await this.head(updated);
    job.head = updated;
    job.rows[index] = row;
  }
  async checkUnacknowledgedResult(job: Job, index: number) {
    const attempt = lastAttempt(job.rows[index]);
    if (attempt && !resultOf(job.rows[index]))
      ensure(
        !(await this.io.stat(
          this.dir(job.head.id) + "/" + attempt.id + ".result",
        )),
      );
  }
  async payload(job: Job, index: number) {
    const row = job.rows[index],
      result = resultOf(row);
    ensure(result && validId(lastAttempt(row).id));
    const text = await this.read(
      this.dir(job.head.id) + "/" + lastAttempt(row).id + ".result",
      LIMIT.payload,
    );
    ensure((await digest(text)) === result.after);
    return text;
  }
}
