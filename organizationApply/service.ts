import {
  moveLinked,
  revisions,
  validateDependencies,
  type Revision,
} from "./dependencies";
import { atomIdentity } from "../consolidation/atomizationPlan";
import type { App, EventRef } from "obsidian";
import { checksum } from "../consolidation/operationJournal";
import {
  VerifiedPlanJournal,
  type PlanEntry,
} from "../consolidation/registryJournal";
import {
  routeFacts,
  organizationTemplateFolder,
  serviceMarker,
} from "../consolidation/routingVault";
import { guardSavedEditors } from "../consolidation/obsidianSafeApply";
import { readSavedNote } from "../consolidation/savedNote";
import type { OrganizationRegistry } from "../consolidation/organizationRegistry";
import type { MultiOwner } from "../consolidation/multiFileApply";
import { byteLength, insist } from "./format";
import {
  assertIndependent,
  buildPlan,
  footprint,
  linkProof,
  reads,
  saved,
  settings,
  validPath,
  type Plan,
  type Input,
  type OrganizationRecord,
} from "./plan";
import { ApplyPreferences } from "./preferences";

const hash = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/u.test(v);
export async function validateRecord(
  value: unknown,
  id: string,
): Promise<OrganizationRecord> {
  const r = value as OrganizationRecord | undefined,
    p = r?.plan;
  insist(
    r?.version === 1 &&
      r.operation === "organize_material" &&
      r.id === id &&
      hash(id) &&
      typeof r.nonce === "string" &&
      Number.isSafeInteger(r.createdAt) &&
      p?.version === 1,
    "storage",
  );
  insist(
    validPath(p.destination) &&
      validPath(p.authority) &&
      (!p.template || validPath(p.template)) &&
      ["move", "format", "create"].includes(p.action) &&
      (p.action === "create"
        ? p.source.path === "" && p.source.content === ""
        : validPath(p.source.path)) &&
      typeof p.after === "string" &&
      typeof p.source.content === "string" &&
      byteLength(p.after) <= 512 * 1024 &&
      byteLength(p.source.content) <= 256 * 1024 &&
      Array.isArray(p.inputs) &&
      p.inputs.every(validPath) &&
      p.inputHashes &&
      Object.keys(p.inputHashes).length === p.inputs.length &&
      p.inputs.every((path) => hash(p.inputHashes[path])) &&
      Array.isArray(p.links) &&
      p.links.every((x) => typeof x === "string") &&
      Array.isArray(p.rules) &&
      p.rules.length > 0 &&
      p.rules.every((x) => typeof x === "string") &&
      Array.isArray(r.remaining) &&
      r.remaining.length <= 19 &&
      r.remaining.every(validPath),
    "storage",
  );
  await validateDependencies(p);
  const expectedSteps =
    p.action === "create"
      ? ["create"]
      : [
          ...(p.destination !== p.source.path ? ["rename"] : []),
          ...(p.after !== p.source.content ? ["format"] : []),
          ...(p.dependencies ?? []).map(() => "links"),
        ];
  insist(
    hash(p.scope) &&
      hash(p.authorityHash) &&
      hash(p.templateHash) &&
      hash(p.proposalHash) &&
      hash(p.material?.digest) &&
      ["saved-note", "selection", "pasted"].includes(p.material.kind) &&
      Number.isSafeInteger(p.authorityRevision) &&
      JSON.stringify(p.steps) === JSON.stringify(expectedSteps) &&
      p.steps.length > 0 &&
      p.afterHash === r.hashes.after &&
      p.beforeHash === r.hashes.before,
    "storage",
  );
  insist(
    (await checksum(p.after)) === r.hashes.after &&
      (await checksum(p.source.content)) === r.hashes.before &&
      (await checksum(JSON.stringify({ ...r, id: "" }))) === id,
    "storage",
  );
  return r;
}
export interface Review {
  plan: Plan;
  restore?: string[];
  hash: string;
  trash?: { path: string; createFolder: boolean };
}
export interface HistoryRow {
  id: string;
  record?: OrganizationRecord;
  damaged: boolean;
  state: "before" | "after" | "mixed" | "undone" | "damaged" | "changed";
  undo: boolean;
  pending: boolean;
  observed?: { path: string; hash: string | null }[];
}
type Gate = Pick<MultiOwner, "active" | "exclusive" | "blockers">;
export class OrganizationApply {
  readonly journal: VerifiedPlanJournal<OrganizationRecord>;
  readonly preferences: ApplyPreferences;
  private tickets = new WeakMap<
    Review,
    {
      input: Input;
      format: boolean;
      current: () => boolean;
      canonical: string;
      digest: string;
    }
  >();
  private inverse = new WeakMap<
    Review,
    {
      id: string;
      current: () => boolean;
      modified: number;
      identity: object;
      revisions?: Revision[];
      digest: string;
      trash?: Review["trash"];
    }
  >();
  private dirty = new Set<string>();
  private scope: Promise<string>;
  resumeInputs?: (paths: readonly string[]) => Promise<Input[]>;
  private off: (() => void)[] = [];
  private closed = false;
  constructor(
    readonly app: App,
    pluginId: string,
    readonly registry: () => OrganizationRegistry,
    private owner: Gate,
  ) {
    this.journal = new VerifiedPlanJournal(
      app.vault.adapter,
      app.vault.configDir,
      pluginId,
      "organization",
      validateRecord,
    );
    this.scope = checksum(
      JSON.stringify([
        this.journal.root,
        new URL(app.vault.adapter.getResourcePath("veynrel-vault-scope"))
          .pathname,
      ]),
    );
    this.preferences = new ApplyPreferences(
      app,
      pluginId,
      registry,
      this.scope,
    );
    const v = app.vault,
      m = app.metadataCache;
    const refs: EventRef[] = [
      v.on("modify", (f) => {
        if (f.path.endsWith(".md")) this.dirty.add(f.path);
      }),
      v.on("delete", (f) => this.dirty.delete(f.path)),
      v.on("rename", (_f, old) => this.dirty.delete(old)),
    ];
    const changed = m.on("changed", (f) => this.dirty.delete(f.path));
    this.off = [
      () => refs.forEach((ref) => v.offref(ref)),
      () => m.offref(changed),
    ];
  }
  dispose() {
    this.closed = true;
    this.off.forEach((fn) => fn());
    this.tickets = new WeakMap();
    this.inverse = new WeakMap();
  }
  private alive(current = () => true) {
    insist(!this.closed && current(), "cancelled");
    this.owner.active(current);
  }
  // A path may be reused between preview and confirmation. File object
  // identities are valid only for this session, so pin them on each ticket.
  private pinTargets(plan: Plan, current: () => boolean) {
    const targets = plan.links.map((path) => {
      const file = this.app.vault.getFileByPath(path);
      insist(file, "links");
      const modified = file.stat.mtime;
      const editable = plan.dependencies?.some((d) => d.path === path);
      return () =>
        this.app.vault.getFileByPath(path) === file &&
        (editable || file.stat.mtime === modified);
    });
    return () => {
      insist(targets.every((valid) => valid()), "stale");
      return current();
    };
  }
  async review(input: Input, format: boolean, current: () => boolean) {
    this.alive(current);
    const plan = await buildPlan(
      this.app,
      this.registry(),
      await this.scope,
      input,
      format,
      this.dirty,
    );
    this.alive(current);
    const t = {
      plan: structuredClone(plan),
      hash: await checksum(JSON.stringify(plan)),
    };
    this.tickets.set(t, {
      input,
      format,
      current: this.pinTargets(plan, current),
      canonical: JSON.stringify(plan),
      digest: t.hash,
    });
    return t;
  }
  discard(t: Review) {
    this.tickets.delete(t);
    this.inverse.delete(t);
  }
  private async contentAt(path: string) {
    if (!path) return null;
    if (!(await this.app.vault.adapter.exists(path))) {
      insist(!this.app.vault.getAbstractFileByPath(path), "stale");
      return null;
    }
    return await saved(this.app, path, 512 * 1024);
  }
  private async localTrash(p: Plan) {
    const a = this.app.vault.adapter,
      path = ".trash/" + p.destination.split("/").pop()!;
    const folder = await a.stat(".trash");
    insist(!folder || folder.type === "folder", "collision");
    if (folder) {
      const list = await a.list(".trash");
      insist(
        ![...list.files, ...list.folders].some(
          (x) =>
            x.normalize("NFKC").toLowerCase() ===
            path.normalize("NFKC").toLowerCase(),
        ),
        "collision",
      );
    }
    insist(!(await a.exists(path)), "collision");
    return { path, createFolder: !folder };
  }
  private async trashMatches(p: Plan) {
    const path = ".trash/" + p.destination.split("/").pop()!,
      a = this.app.vault.adapter;
    const stat = await a.stat(path);
    return (
      stat?.type === "file" &&
      stat.size === byteLength(p.after) &&
      new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        await a.readBinary(path),
      ) === p.after
    );
  }
  private async inspect(
    entry: PlanEntry<OrganizationRecord>,
  ): Promise<HistoryRow> {
    const { record: r, id } = entry;
    const row: HistoryRow = {
      id,
      record: r,
      damaged: entry.damaged,
      state: "damaged",
      undo: false,
      pending: true,
    };
    if (!r || entry.damaged || r.plan.scope !== (await this.scope)) return row;
    const p = r.plan,
      applied = entry.receipts.find((v) => v.state === "applied"),
      undoIntent = entry.receipts.some((v) => v.state === "undo_intent"),
      undone = entry.receipts.some((v) => v.state === "undone");
    try {
      const a = await this.contentAt(p.source.path),
        b =
          p.destination === p.source.path
            ? a
            : await this.contentAt(p.destination);
      row.observed = [];
      if (p.source.path)
        row.observed.push({
          path: p.source.path,
          hash: a ? await checksum(a.content) : null,
        });
      if (p.destination !== p.source.path)
        row.observed.push({
          path: p.destination,
          hash: b ? await checksum(b.content) : null,
        });
      let allBefore = true,
        allAfter = true,
        known = true;
      for (const [i, d] of (p.dependencies ?? []).entries()) {
        const n = await this.contentAt(d.path);
        row.observed.push({
          path: d.path,
          hash: n ? await checksum(n.content) : null,
        });
        const receipt = applied?.linked?.[i];
        const stamp =
          !receipt ||
          (n?.modified === receipt.modified &&
            n.file.stat.ctime === receipt.created);
        allBefore &&= n?.content === d.before;
        allAfter &&= n?.content === d.after && stamp;
        known &&= n?.content === d.before || (n?.content === d.after && stamp);
      }
      const before =
        p.action === "create"
          ? !b && (!undoIntent || (await this.trashMatches(p)))
          : allBefore &&
            a?.content === p.source.content &&
            (p.destination === p.source.path || !b);
      const moved =
        b?.content === p.after &&
        (!p.source.path || p.source.path === p.destination || !a);
      const after = moved && allAfter;
      const interrupted =
        moved && known && !allAfter && !undone && (!applied || undoIntent);
      row.state = interrupted
        ? "mixed"
        : before
          ? undone || undoIntent
            ? "undone"
            : applied
              ? "changed"
              : "before"
          : after && !undone
            ? "after"
            : applied || undone
              ? "changed"
              : "mixed";
      row.undo =
        (interrupted || row.state === "after") &&
        (!applied ||
          (applied.modified === b?.modified &&
            applied.created === b.file.stat.ctime));
      row.pending =
        !undone && (!applied || undoIntent) && row.state !== "undone";
    } catch {
      row.state = "mixed";
    }
    return row;
  }
  async inboxOutcomes() {
    let pending = false;
    const moved = new Set<string>(),
      formatted = new Set<string>();
    for (const entry of await this.journal.entries()) {
      const p = entry.record?.plan,
        mark = entry.receipts.find((v) => v.state === "applied");
      if (entry.damaged || (p && p.scope === await this.scope &&
        !entry.receipts.some(v => v.state === "undone") &&
        (!mark || entry.receipts.some(v => v.state !== "applied")))) pending = true;
      if (
        entry.damaged ||
        !p ||
        p.scope !== (await this.scope) ||
        !mark ||
        entry.receipts.some((v) => v.state !== "applied")
      )
        continue;
      const dest = this.app.vault.getFileByPath(p.destination);
      if (
        !dest ||
        dest.stat.ctime !== mark.created ||
        dest.stat.mtime !== mark.modified ||
        dest.stat.size !== mark.bytes
      )
        continue;
      if (
        p.source.path !== p.destination &&
        p.source.path &&
        !this.app.vault.getAbstractFileByPath(p.source.path)
      )
        moved.add(p.source.path);
      formatted.add(p.destination);
    }
    return { moved, formatted, pending };
  }
  async history() {
    const rows: HistoryRow[] = [];
    for (const e of await this.journal.entries())
      rows.push(await this.inspect(e));
    return rows;
  }
  async blockers(paths: readonly string[], own?: string) {
    for (const entry of await this.journal.entries()) {
      insist(!entry.damaged && entry.record, "storage");
      if (
        entry.id === own ||
        !footprint(entry.record.plan).some((p) => paths.includes(p))
      )
        continue;
      if (
        entry.receipts.some((v) => v.state === "undone") ||
        (entry.receipts.some((v) => v.state === "applied") &&
          !entry.receipts.some((v) => v.state === "undo_intent"))
      )
        continue;
      const row = await this.inspect(entry);
      // A byte-verified before state has no surviving write and no reusable consent.
      insist(row.state === "before" || row.state === "undone", "recovery");
    }
  }
  private async intact(r: OrganizationRecord) {
    const row = (await this.journal.entries()).find((e) => e.id === r.id);
    insist(
      row && !row.damaged && JSON.stringify(row.record) === JSON.stringify(r),
      "storage",
    );
    return row;
  }
  private async pathsNow(p: Plan) {
    const app = this.app,
      registry = this.registry(),
      templates = await organizationTemplateFolder(app);
    for (const path of footprint(p))
      insist(
        !registry.isManaged(path) &&
          path !== registry.path &&
          validPath(path) &&
          !["excluded", "ambiguous", "folder"].includes(
            routeFacts(app).kind(path),
          ) &&
          !(templates && path.startsWith(templates + "/")) &&
          !registry.definitions?.routing?.rules.some(
            (x) => x.destination.templatePath === path,
          ),
        "protected",
      );
    insist(
      p.scope === (await this.scope) && (await settings(app)) === p.linkSetting,
      "settings",
    );
    const a = await readSavedNote(app, p.authority, "registry");
    insist(
      a.state === "ready" &&
        registry.path === p.authority &&
        (await checksum(a.content)) === p.authorityHash,
      "stale",
    );
    for (const path of p.inputs)
      insist(
        (await checksum((await saved(app, path)).content)) ===
          p.inputHashes[path],
        "stale",
      );
    if (p.template) {
      const template = await saved(app, p.template);
      guardSavedEditors(app, [template]);
      insist((await checksum(template.content)) === p.templateHash, "stale");
    }
  }
  private async moveOrCreate(
    p: Plan,
    undo: boolean,
    current: () => boolean,
    trash?: Review["trash"],
    refreshInput?: () => Promise<void>,
    expected?: Revision[],
  ) {
    const v = this.app.vault,
      src = undo ? p.destination : p.source.path,
      dst = undo ? p.source.path : p.destination;
    const before = undo ? p.after : p.source.content,
      after = undo ? p.source.content : p.after;
    const note = await this.contentAt(src);
    const generation = this.registry().generation;
    const guard = () => {
      this.alive(current);
      insist(generation === this.registry().generation, "stale");
      if (note) {
        insist(
          v.getFileByPath(src) === note.file &&
            note.file.stat.mtime === note.modified &&
            note.file.stat.size === note.bytes,
          "stale",
        );
        guardSavedEditors(this.app, [note]);
      }
    };
    if (note && !undo)
      insist(
        note.file.stat.ctime === p.source.ctime &&
          note.modified === p.source.mtime &&
          atomIdentity(note.file) === p.source.identity,
        "stale",
      );
    if (src)
      insist(
        note &&
          note.content === before &&
          !serviceMarker(
            this.app.metadataCache.getFileCache(note.file)?.frontmatter?.[
              "veynrel-service"
            ],
          ),
        "stale",
      );
    await this.pathsNow(p);
    if (dst && src !== dst)
      insist(
        routeFacts(this.app).kind(dst) === "missing" &&
          !(await v.adapter.exists(dst)),
        "collision",
      );
    if (refreshInput) await refreshInput();
    if (note)
      insist(
        (await saved(this.app, src, 512 * 1024)).content === before,
        "stale",
      );
    if (dst && src !== dst)
      insist(
        routeFacts(this.app).kind(dst) === "missing" &&
          !(await v.adapter.exists(dst)),
        "collision",
      );
    guard();
    let linked: Awaited<ReturnType<typeof moveLinked>> | undefined;
    if (p.dependencies) {
      let writes = 0;
      linked = await moveLinked(
        this.app,
        p,
        undo,
        this.dirty,
        (completed = false) => {
          this.alive(current);
          const now = this.registry().generation;
          if (completed && now === generation + writes + 1) writes++;
          insist(generation + writes === now, "stale");
        },
        () => this.pathsNow(p),
        expected,
      );
    } else {
      const targets = linkProof(this.app, src, dst || src, p.after, this.dirty);
      insist(JSON.stringify(targets) === JSON.stringify(p.links), "links");
      if (!note) {
        insist(dst, "source");
        await v.create(dst, after);
      } else if (!dst) {
        insist(
          trash &&
            JSON.stringify(await this.localTrash(p)) === JSON.stringify(trash),
          "collision",
        );
        guard();
        // The inverse explicitly names the vault-local trash and verifies its bytes.
        await v.adapter.trashLocal(src);
        insist(await this.trashMatches(p), "recovery");
      } else {
        if (src !== dst) await v.rename(note.file, dst);
        if (before !== after) {
          const moved = await saved(this.app, dst, 512 * 1024);
          insist(moved.file === note.file && moved.content === before, "stale");
          await this.pathsNow(p);
          const epoch = this.registry().generation;
          if (before !== after && src !== dst)
            linkProof(this.app, dst, dst, after, this.dirty);
          await v.process(moved.file, (bytes) => {
            this.alive(current);
            guardSavedEditors(this.app, [moved]);
            insist(
              this.registry().generation === epoch &&
                v.getFileByPath(dst) === moved.file &&
                moved.file.stat.mtime === moved.modified &&
                bytes === before,
              "stale",
            );
            return after;
          });
        }
      }
    }
    const result = await this.contentAt(dst);
    insist(
      (dst ? result?.content === after : result === null) &&
        (!src || src === dst || !(await v.adapter.exists(src))),
      "recovery",
    );
    return result
      ? { ...result, created: result.file.stat.ctime, linked }
      : { modified: Date.now(), bytes: 0, created: 0, content: "" };
  }
  async apply(
    reviews: readonly Review[],
    stop: () => boolean,
    update: (done: number, id: string) => void,
  ) {
    assertIndependent(reviews.map((t) => t.plan));
    const jobs = reviews.map((t) => {
      const job = this.tickets.get(t);
      insist(job, "used");
      insist(
        t.hash === job.digest && JSON.stringify(t.plan) === job.canonical,
        "stale",
      );
      return { t, ...job, plan: JSON.parse(job.canonical) as Plan };
    });
    for (const { t } of jobs) this.discard(t);
    return this.owner.exclusive(async () => {
      let done = 0;
      for (const [i, job] of jobs.entries()) {
        if (stop()) break;
        const { t, input, format, current } = job,
          p = job.plan;
        const fresh = async () => {
          this.alive(current);
          if (p.source.path !== p.destination)
            insist(
              !(await this.app.vault.adapter.exists(p.destination)),
              "collision",
            );
          const rebuilt = await buildPlan(
            this.app,
            this.registry(),
            await this.scope,
            input,
            format,
            this.dirty,
          );
          insist(
            job.digest === t.hash &&
              JSON.stringify(t.plan) === job.canonical &&
              job.canonical === JSON.stringify(rebuilt),
            "stale",
          );
          this.alive(current);
        };
        await fresh();
        const paths = [...footprint(p), ...reads(p)];
        await this.owner.blockers(paths);
        const entries = await this.journal.entries();
        insist(entries.length < 128, "capacity");
        const r: OrganizationRecord = {
          version: 1,
          operation: "organize_material",
          id: "",
          createdAt: Date.now(),
          nonce: crypto.randomUUID(),
          plan: structuredClone(p),
          hashes: { before: p.beforeHash, after: p.afterHash },
          remaining: jobs
            .slice(i + 1)
            .map((j) => j.plan.source.path)
            .filter(Boolean),
        };
        r.id = await checksum(JSON.stringify(r));
        await this.journal.prepare(r);
        await this.intact(r);
        await fresh();
        const result = await this.moveOrCreate(
          r.plan,
          false,
          current,
          undefined,
          async () => {
            const { proposal } = await input.read();
            insist(
              (await checksum(JSON.stringify(proposal))) === p.proposalHash,
              "stale",
            );
          },
        );
        await this.journal.mark(r, "applied", result);
        await this.intact(r);
        update(++done, r.id);
      }
      return done;
    });
  }
  async undoReview(id: string, current: () => boolean) {
    this.alive(current);
    const e = (await this.journal.entries()).find((x) => x.id === id);
    insist(e?.record && (await this.inspect(e)).undo, "undo-conflict");
    const p = e.record.plan,
      n = await saved(this.app, p.destination, 512 * 1024);
    guardSavedEditors(this.app, [n]);
    await this.pathsNow(p);
    const state = p.dependencies
      ? await revisions(this.app, p, true, this.dirty)
      : undefined;
    const restore = state?.filter((r) => r.changed).map((r) => r.path);
    if (!state)
      linkProof(
        this.app,
        p.destination,
        p.source.path || p.destination,
        p.after,
        this.dirty,
      );
    const trash = p.action === "create" ? await this.localTrash(p) : undefined;
    const t = {
      plan: structuredClone(p),
      restore,
      trash,
      hash: await checksum(
        JSON.stringify(["undo", id, p, n.modified, trash, restore, state]),
      ),
    };
    this.inverse.set(t, {
      id,
      current: this.pinTargets(p, current),
      modified: n.modified,
      identity: n.file,
      revisions: state,
      digest: t.hash,
      trash: structuredClone(trash),
    });
    return t;
  }
  async undo(t: Review) {
    const job = this.inverse.get(t);
    this.discard(t);
    insist(job, "used");
    await this.owner.exclusive(async () => {
      const e = (await this.journal.entries()).find((x) => x.id === job.id);
      insist(e?.record && (await this.inspect(e)).undo, "undo-conflict");
      const r = e.record,
        n = await saved(this.app, r.plan.destination, 512 * 1024);
      insist(
        n.file === job.identity &&
          n.modified === job.modified &&
          JSON.stringify(r.plan) === JSON.stringify(t.plan) &&
          (await checksum(
            JSON.stringify([
              "undo",
              r.id,
              r.plan,
              n.modified,
              job.trash,
              t.restore,
              job.revisions,
            ]),
          )) === job.digest &&
          t.hash === job.digest &&
          JSON.stringify(t.trash) === JSON.stringify(job.trash),
        "undo-conflict",
      );
      await this.owner.blockers([...footprint(r.plan), ...reads(r.plan)], r.id);
      await this.pathsNow(r.plan);
      guardSavedEditors(this.app, [n]);
      if (r.plan.dependencies)
        insist(
          JSON.stringify(
            await revisions(this.app, r.plan, true, this.dirty),
          ) === JSON.stringify(job.revisions),
          "undo-conflict",
        );
      else
        linkProof(
          this.app,
          r.plan.destination,
          r.plan.source.path || r.plan.destination,
          r.plan.after,
          this.dirty,
        );
      this.alive(job.current);
      await this.journal.mark(r, "undo_intent", {
        ...n,
        created: n.file.stat.ctime,
      });
      await this.intact(r);
      const restored = await this.moveOrCreate(
        r.plan,
        true,
        job.current,
        job.trash,
        undefined,
        job.revisions,
      );
      await this.journal.mark(r, "undone", restored);
      await this.intact(r);
    });
  }
}
