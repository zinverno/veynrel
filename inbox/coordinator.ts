import { TFile, type App, type EventRef, type TAbstractFile } from "obsidian";
import { ApiRequestError } from "../api";
import { digest, ensure } from "../batch/ledger";
import type {
  MaterialSession,
  ClassificationProposal,
  Consent,
} from "../classification/session";
import type { Fields } from "../classification/contract";
import type { OrganizationRegistry } from "../consolidation/organizationRegistry";
import { readSavedNote } from "../consolidation/savedNote";
import { routeFacts } from "../consolidation/routingVault";
import { observeInstructionScope } from "../utils/knowledgeScope";
import {
  blank,
  InboxStore,
  quota,
  type RecordEntry,
  type ContextRef,
  type Attempt,
} from "./store";
import { InboxInventory, onlyAttachment, under } from "./inventory";

export type Status =
  | "new"
  | "preparing"
  | "running"
  | "ready"
  | "ambiguous"
  | "unclassified"
  | "unmatched"
  | "conflict"
  | "blocked"
  | "failed"
  | "incomplete"
  | "not-sent"
  | "unknown-dispatch"
  | "stale"
  | "unsupported"
  | "deferred"
  | "orphan"
  | "organized";
export type Group = "all" | "new" | "ready" | "review" | "deferred";
export const groupOf = (s: Status): Group =>
  s === "new" || s === "ready" || s === "deferred" ? s : "review";
interface Prepared {
  path: string;
  revision: number;
  session: MaterialSession;
  consent: Consent;
  record: RecordEntry;
  retry: boolean;
}
export interface InboxHandoff {
  proposal: ClassificationProposal;
  ctime: number;
  mtime: number;
  authorityDigest: string;
  templateDigest: string | null;
  chosenRuleId: string | null;
  limitations: string[];
  context: ContextRef[];
}
export interface Review {
  readonly items: readonly { path: string; consent: Consent; retry: boolean }[];
}
interface Proof {
  authority: string;
  authorityDigest: string;
  template: string | null;
  templateDigest: string | null;
}
export class InboxCoordinator {
  private outcomes: {moved:Set<string>;formatted:Set<string>;pending?:boolean} = {moved:new Set(),formatted:new Set()};
  get overviewStatus() { return this.state === "ready" && this.outcomes.pending ? "pending" : this.state; }
  readonly inventory: InboxInventory;
  readonly store: InboxStore;
  private readonly listeners = new Set<() => void>();
  private readonly cleanup: (() => void)[] = [];
  private readonly verified = new Map<
    string,
    { status: Status; revision: number }
  >();
  private readonly sessions = new Set<MaterialSession>();
  private pending?: { review: Review; items: Prepared[] };
  private serial = 0;
  private scanning?: Promise<void>;
  private loaded = false;
  private disposed = false;
  private scanGeneration = 0;
  private timer?: number;
  state: "idle" | "loading" | "ready" | "setup" | "storage-error" = "idle";
  progress?: { path: string; done: number; total: number; stop: boolean };
  preparing = false;
  private preparingPath?: string;
  constructor(
    readonly app: App,
    readonly registry: OrganizationRegistry,
    readonly make: (changed?: (expired: boolean) => void) => MaterialSession,
    root: string,
    private readOutcomes?:()=>Promise<{moved:Set<string>;formatted:Set<string>;pending?:boolean}>,
  ) {
    this.inventory = new InboxInventory(app);
    this.store = new InboxStore(app.vault.adapter, root);
    const event = (f: TAbstractFile, old?: string) => {
      this.outcomes.formatted.delete(f.path);if(old)this.outcomes.formatted.delete(old);
      for (const [path, r] of this.store.records)
        if (
          [
            path,
            r.authority,
            r.template,
            r.destination,
            ...r.related.map((c) => c.path),
          ].some((p) => p && (under(p, f.path) || (old && under(p, old))))
        )
          this.verified.delete(path);
      if (f instanceof TFile) this.inventory.update(f, old);
      else if (
        under(f.path, this.inventory.folder) ||
        under(this.inventory.folder, f.path) ||
        (old && under(old, this.inventory.folder))
      )
        this.scheduleScan();
      this.notify();
    };
    const vault = app.vault,
      refs: EventRef[] = [
        vault.on("create", event),
        vault.on("delete", event),
        vault.on("modify", event),
        vault.on("rename", event),
      ];
    const meta = app.metadataCache.on("changed", (file) => {
      this.inventory.update(file);
      this.notify();
    });
    const editor = app.workspace.on("editor-change", (_e, info) => {
      if (info.file) {
        this.verified.delete(info.file.path);
        this.notify();
      }
    });
    this.cleanup.push(
      () => refs.forEach((r) => vault.offref(r)),
      () => app.metadataCache.offref(meta),
      () => app.workspace.offref(editor),
      registry.subscribe(() => {
        this.verified.clear();
        if (this.loaded && !this.scanning) this.scheduleScan();
      }),
      observeInstructionScope(vault, () => {
        this.verified.clear();
        this.scheduleScan();
      }),
    );
  }
  private scheduleScan() {
    if (!this.loaded || this.disposed) return;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(
      () => void this.refresh().catch(() => this.notify()),
      80,
    );
  }
  private redraw?: number;
  notify() {
    if (this.disposed || this.redraw !== undefined) return;
    this.redraw = window.setTimeout(() => {
      this.redraw = undefined;
      for (const f of this.listeners) f();
    }, 20);
  }
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private alive() {
    ensure(!this.disposed, "stale");
  }
  private assertPath(path: string) {
    this.alive();
    ensure(this.state === "ready" && !this.store.failed, "storage");
    ensure(
      this.registry.definitions?.routing?.inbox === this.inventory.folder &&
        this.inventory.allowed(path) &&
        this.inventory.rows.has(path),
      "source",
    );
  }
  async refresh() {
    if (this.scanning) return this.scanning;
    if (this.progress || this.preparing) return;
    this.scanning = this.scan().finally(() => {
      this.scanning = undefined;
      this.notify();
    });
    return this.scanning;
  }
  private async scan() {
    this.alive();
    const generation = ++this.scanGeneration;
    this.state = "loading";
    this.notify();
    try {
      await this.store.load();
      if(this.readOutcomes)this.outcomes=await this.readOutcomes();
    } catch {
      this.state = "storage-error";
      return;
    }
    this.loaded = true;
    try {
      if (!this.registry.definitions)
        await this.registry.load(new AbortController().signal);
      const path = this.registry.definitions?.routing?.inbox,
        folder = path ? this.app.vault.getFolderByPath(path) : null;
      ensure(
        folder && path && routeFacts(this.app).kind(path) === "folder",
        "rules",
      );
      await this.inventory.scan(
        folder,
        () => !this.disposed && generation === this.scanGeneration,
      );
      this.alive();
      this.state = "ready";
    } catch {
      this.inventory.folder = "";
      this.inventory.rows.clear();
      this.state = "setup";
    }
  }
  session(changed?: (expired: boolean) => void) {
    this.alive();
    const s = this.make(changed);
    this.sessions.add(s);
    return s;
  }
  release(s: MaterialSession) {
    if (this.sessions.delete(s)) s.dispose();
  }
  async source(path: string, s: MaterialSession) {
    this.assertPath(path);
    const row = this.inventory.rows.get(path);
    ensure(row?.metadata, "metadata");
    ensure(!row.unsupported, "unsupported");
    await s.selectNote(path);
    this.assertPath(path);
    if (onlyAttachment(s.text)) {
      row.unsupported = true;
      this.notify();
      throw Error("unsupported");
    }
  }
  status(path: string): Status {
    if (this.progress?.path === path) return "running";
    if (this.preparingPath === path) return "preparing";
    const row = this.inventory.rows.get(path),
      r = this.store.records.get(path);
    if (!row) return "orphan";
    if(this.outcomes.formatted.has(path))return "organized";
    if (r?.deferred) return "deferred";
    if (row.unsupported) return "unsupported";
    const last = r?.attempts.at(-1)?.phase;
    if (r?.result || r?.fields) {
      const v = this.verified.get(path);
      return v?.revision === r.revision ? v.status : "stale";
    }
    if (last === "dispatch") return "unknown-dispatch";
    if (last === "failed" || last === "incomplete" || last === "not-sent") return last;
    return "new";
  }
  remaining() {
    return this.store.remaining
      .filter(
        (p) => this.inventory.rows.get(p)?.metadata && this.status(p) === "new",
      )
      .slice(0, quota.batch);
  }
  paths() {
    return [
      ...new Set([...this.inventory.rows.keys(), ...Array.from(this.store.records.keys()).filter(p=>!this.outcomes.moved.has(p))]),
    ];
  }
  private proposalProof(proposal: ClassificationProposal) {
    // A collision with this same file precedes the resolver's template projection.
    const rule = proposal.route.reason === "same-source"
      ? this.registry.definitions?.routing?.rules.find(r => proposal.route.ruleIds.includes(r.id))
      : undefined;
    return this.proof(proposal.route.templatePath ?? rule?.destination.templatePath);
  }
  private async proof(template?: string): Promise<Proof> {
    const authority = this.registry.path;
    ensure(authority, "rules");
    const sha = async (path: string) => {
      const a = await readSavedNote(this.app, path, "registry");
      ensure(a.state === "ready", "stale");
      return digest(a.content);
    };
    return {
      authority,
      authorityDigest: await sha(authority),
      template: template ?? null,
      templateDigest: template ? await sha(template) : null,
    };
  }
  private record(path: string) {
    const f = this.app.vault.getFileByPath(path);
    ensure(f, "source");
    return structuredClone(this.store.records.get(path) ?? blank(path, f.stat));
  }
  private async put(
    r: RecordEntry,
    guard = () => this.alive(),
    following: string[] = [],
  ) {
    try {
      await this.store.put(r.path, r.revision, r, guard, following);
      r.revision++;
    } catch (e) {
      if (this.store.failed) this.state = "storage-error";
      throw e;
    } finally {
      this.notify();
    }
  }
  private async identity(s: MaterialSession) {
    const f = s.saved;
    ensure(f, "source");
    return {
      ctime: f.file.stat.ctime,
      mtime: f.modified,
      size: f.bytes,
      digest: await digest(f.content),
    };
  }
  discard(review?: Review) {
    if (review && this.pending?.review !== review) return;
    this.serial++;
    for (const p of this.pending?.items ?? []) this.release(p.session);
    this.pending = undefined;
  }
  async prepare(
    paths: readonly string[],
    contextSession?: MaterialSession,
  ): Promise<Review> {
    ensure(!this.progress && !this.preparing, "busy");
    ensure(
      paths.length > 0 &&
        paths.length <= quota.batch &&
        new Set(paths).size === paths.length,
      "limit",
    );
    this.discard();
    const serial = this.serial,
      items: Prepared[] = [];
    this.preparing = true;
    this.notify();
    try {
      await this.verifyStore();
      for (const path of paths) {
        this.preparingPath = path;
        this.notify();
        const s = contextSession ?? this.session();
        try {
          if (contextSession) {
            ensure(paths.length === 1 && s.saved?.path === path, "context");
            this.assertPath(path);
          } else await this.source(path, s);
          const r = this.record(path);
          ensure(!r.deferred && r.attempts.length < quota.attempts, "limit");
          const consent = await s.prepareClassification();
          const contexts = await Promise.all(
            s.candidates
              .filter((c) => c.selected)
              .map(async (c) => ({
                path: c.path,
                method: c.method,
                digest: await digest(c.saved.content),
                start: c.start,
                end: c.end,
              })),
          );
          const retry = r.attempts.some(a => a.phase !== "not-sent");
          Object.assign(r, await this.identity(s), await this.proof(), {
            provenance: await s.instructionFingerprint(),
            result: null,
            fields: null,
            option: null,
            rule: null,
            related: contexts,
            destination: null,
          });
          ensure(serial === this.serial && !this.disposed, "stale");
          items.push({
            path,
            revision: r.revision,
            session: s,
            consent,
            record: r,
            retry,
          });
        } catch (e) {
          this.release(s);
          throw e;
        }
      }
      const review = Object.freeze({
        items: Object.freeze(
          items.map((i) =>
            Object.freeze({ path: i.path, consent: i.consent, retry: i.retry }),
          ),
        ),
      });
      this.pending = { review, items };
      return review;
    } catch (e) {
      for (const i of items) this.release(i.session);
      throw e;
    } finally {
      this.preparingPath = undefined;
      this.preparing = false;
      this.notify();
    }
  }
  stop() {
    if (this.progress) this.progress.stop = true;
    this.notify();
  }
  async run(review: Review, permitRepeat = false) {
    const plan = this.pending;
    ensure(!this.progress && plan?.review === review, "stale");
    ensure(permitRepeat || !plan.items.some((i) => i.retry), "retry");
    this.pending = undefined;
    const progress = {
      path: "",
      done: 0,
      total: plan.items.length,
      stop: false,
    };
    this.progress = progress;
    const run = crypto.randomUUID();
    try {
      for (const item of plan.items) {
        if (progress.stop) break;
        const { path, consent, session: s, record: r } = item;
        this.assertPath(path);
        progress.path = path;
        this.notify();
        ensure(
          (this.store.records.get(path)?.revision ?? 0) === item.revision,
          "stale",
        );
        const attempt: Attempt = {
          id: crypto.randomUUID(),
          run,
          at: Date.now(),
          phase: "dispatch",
          requestSha256: await digest(consent.payload),
        };
        let recorded = false, dispatched = false;
        try {
          await s.classifyAfterConsent(consent, async () => {
            this.assertPath(path);
            r.attempts.push(attempt);
            await this.put(
              r,
              () => this.assertPath(path),
              plan.items.slice(progress.done + 1).map((i) => i.path),
            );
            recorded = true;
            this.assertPath(path);
          }, {
            onDispatch: () => { dispatched = true; },
            onGenerationId: id => { attempt.generationId = id; },
          });
        } catch (e) {
          if (!recorded || this.disposed || this.store.failed) throw e;
          if (!dispatched) attempt.phase = "not-sent";
          else if (
            e instanceof ApiRequestError &&
            ["outputLimit", "unexpectedCompletion"].includes(e.reason)
          )
            attempt.phase = "incomplete";
          else if (
            (e instanceof ApiRequestError && e.reason !== "network") ||
            (e instanceof Error && e.message === "invalid")
          )
            attempt.phase = "failed";
          if (attempt.phase !== "dispatch" || attempt.generationId) await this.put(r);
          throw e;
        }
        this.assertPath(path);
        ensure(s.result, "invalid");
        attempt.phase = "result";
        r.result = structuredClone(s.result);
        r.fields =
          s.result.primary && s.result.status === "classified"
            ? fieldsOf(s.result.primary)
            : null;
        r.option = r.fields ? 0 : null;
        await this.put(r);
        if (r.fields) await this.resolveAndSave(s, r, r.fields, r.option, null);
        else
          this.mark(
            r,
            s.result.status === "ambiguous" ? "ambiguous" : "unclassified",
          );
        progress.done++;
        this.notify();
      }
    } finally {
      this.progress = undefined;
      for (const i of plan.items) this.release(i.session);
      this.notify();
    }
  }
  private mark(r: RecordEntry, status: Status) {
    this.verified.set(r.path, { status, revision: r.revision });
    this.notify();
  }
  private options(s: MaterialSession) {
    return s.result ? [s.result.primary, ...s.result.alternatives] : [];
  }
  private async resolveAndSave(
    s: MaterialSession,
    r: RecordEntry,
    fields: Fields,
    option: number | null,
    rule: string | null,
  ) {
    const o = option === null ? undefined : this.options(s)[option];
    ensure(option === null || o, "fields");
    const p = await s.resolveProposal(
        fields,
        o ?? undefined,
        rule ?? undefined,
      ),
      proof = await this.proposalProof(p);
    this.assertPath(r.path);
    ensure(s.proposal && s.saved?.path === r.path, "stale");
    Object.assign(r, proof, {
      fields: fieldsOf(fields),
      option,
      rule,
      destination: p.route.path ?? null,
    });
    await this.put(r, () => {
      this.assertPath(r.path);
      ensure(s.proposal, "stale");
    });
    this.mark(r, p.route.status === "resolved" ? "ready" : p.route.status);
    return p;
  }
  async save(
    path: string,
    s: MaterialSession,
    fields: Fields,
    option: number | null = null,
    rule: string | null = null,
    expected = 0,
  ) {
    this.assertPath(path);
    ensure(!this.progress && s.saved?.path === path, "busy");
    const r = this.record(path);
    ensure(r.revision === expected, "stale");
    if (option === null) {
      Object.assign(r, await this.identity(s), {
        result: null,
        related: [],
        provenance: null,
        option: null,
      });
    }
    ensure(!r.deferred, "deferred");
    await s.prepareCatalog();
    return this.resolveAndSave(s, r, fields, option, rule);
  }
  private async verifyStore() {
    try {
      await this.store.verify();
    } catch (e) {
      this.state = "storage-error";
      this.notify();
      throw e;
    }
  }
  invalidateProposals() {
    this.verified.clear();
    this.notify();
  }
  async restore(path: string, s: MaterialSession) {
    await this.verifyStore();
    const r = this.record(path);
    await this.source(path, s);
    const id = await this.identity(s);
    ensure(
      r.digest === id.digest &&
        r.ctime === id.ctime &&
        r.mtime === id.mtime &&
        r.size === id.size,
      "stale",
    );
    await s.prepareCatalog();
    if (r.result) {
      ensure(r.provenance === (await s.instructionFingerprint()), "provenance");
      for (const c of r.related) {
        const saved = await s.excerptSource(c.path);
        ensure((await digest(saved.content)) === c.digest, "stale");
        await s.manualContext(c.path, c.start, c.end, saved, c.method);
        s.chooseContext(s.candidates.length - 1, true);
      }
      await s.restoreClassification(r.result);
    }
    return r;
  }
  async recheck(path: string, expected: number, recalculate = false, inPlace = false) {
    const s = this.session();
    try {
      const r = await this.restore(path, s);
      ensure(r.revision === expected && !r.deferred, "stale");
      if (!r.fields) {
        const proof = await this.proof();
        ensure(
          proof.authority === r.authority &&
            proof.authorityDigest === r.authorityDigest,
          "stale",
        );
        ensure(r.result, "stale");
        this.mark(
          r,
          r.result.status === "ambiguous" ? "ambiguous" : "unclassified",
        );
        return;
      }
      const o = r.option === null ? undefined : this.options(s)[r.option];
      ensure(r.option === null || o, "fields");
      const p = await s.resolveProposal(
          r.fields,
          o ?? undefined,
          r.rule ?? undefined,
          inPlace,
        ),
        proof = await this.proposalProof(p);
      ensure(
        recalculate ||
          (Object.keys(proof) as (keyof Proof)[]).every(
            (k) => proof[k] === r[k],
          ),
        "stale",
      );
      if (recalculate)
        return await this.resolveAndSave(s, r, r.fields, r.option, r.rule);
      ensure(
        s.proposal && this.store.records.get(path)?.revision === expected,
        "stale",
      );
      this.mark(r, p.route.status === "resolved" ? "ready" : p.route.status);
      return p;
    } catch (e) {
      this.verified.delete(path);
      throw e;
    } finally {
      this.release(s);
    }
  }
  async prepareHandoff(path: string, expected: number, inPlace = false): Promise<InboxHandoff> {
    this.assertPath(path);
    ensure(
      !this.inventory.partial &&
        ![...this.inventory.rows.values()].some((i) => !i.metadata) &&
        this.status(path) !== "deferred" &&
        !this.progress,
      "stale",
    );
    await this.verifyStore();
    let p = await this.recheck(path, expected);
    if(inPlace && p?.route.reason==="same-source")p=await this.recheck(path,expected,false,true);
    if(inPlace && p && p.route.status!=="resolved"){
      if(p.route.reason==="collision")throw Error("collision");
      if(p.route.status==="conflict")throw Error("rule");
      if(p.route.reason==="property-conflict")throw Error("property");
    }
    ensure(
      p?.route.status === "resolved" && this.status(path) === "ready",
      "stale",
    );
    const r = this.record(path);
    ensure(r.revision === expected && r.authorityDigest, "stale");
    return structuredClone({
      proposal: p,
      ctime: r.ctime,
      mtime: r.mtime,
      authorityDigest: r.authorityDigest,
      templateDigest: r.templateDigest,
      chosenRuleId: r.rule,
      limitations: r.result?.limitations ?? [],
      context: r.related,
    });
  }
  async defer(path: string, value: boolean, expected: number) {
    this.assertPath(path);
    ensure(!this.progress, "busy");
    const r = this.record(path);
    ensure(r.revision === expected, "stale");
    r.deferred = value;
    await this.put(r);
  }
  async forget(path: string, expected: number) {
    this.alive();
    ensure(!this.progress && !this.preparing, "busy");
    try {
      await this.store.put(path, expected, null, () => this.alive());
    } finally {
      if (this.store.failed) this.state = "storage-error";
      this.verified.delete(path);
      this.notify();
    }
  }
  dispose() {
    this.disposed = true;
    this.scanGeneration++;
    this.stop();
    this.discard();
    for (const s of this.sessions) this.release(s);
    for (const off of this.cleanup) off();
    window.clearTimeout(this.timer);
    window.clearTimeout(this.redraw);
    this.listeners.clear();
  }
}
function fieldsOf(f: Fields): Fields {
  return { typeId: f.typeId, projectId: f.projectId, title: f.title };
}
