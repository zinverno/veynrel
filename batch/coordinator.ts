import { reviewRecallInsertion } from "../recallInsertPreview";
import { BATCH_DELAY_MS } from "../constants";
import type { App, TFile } from "obsidian";
import { ApiRequestError, buildChatBody, callOpenRouter } from "../api";
import { currentLanguage, t } from "../i18n";
import { batchIds, editRoles, systemWith } from "../instructions/catalog";
import { registryFor, type PromptTicket } from "../instructions/registry";
import type { LanguageModelSettingsSnapshot } from "../deep/product/languageModelSettingsPort";
import { validAnalysisSettings } from "../deep/product/validateLanguageModelSettings";
import {
  DEFAULT_GENERATION_OPTIONS,
  prepareRecallSource,
  recallRoles,
  RecallGenerationError,
} from "../recall/authoring";
import type { RecallProductPort } from "../recall/product/types";
import {
  BatchLedger,
  LIMIT,
  digest,
  ensure,
  jobId,
  lastAttempt,
  lastEvent,
  resultOf,
  type Job,
  type Item,
  type Manifest,
  type Operation,
  type Receipt,
  type Recipe,
} from "./ledger";
import { recallRequest, verifyMaterial, verifySavedCards } from "./material";
import { BatchSource } from "./source";

export type Action = "new" | "repeat" | "apply" | "import" | "verify";
export type State = Action | "unknown" | "done" | "changed";
interface Choice {
  index: number;
  state: State;
  observed?: string;
  file?: TFile;
  revision?: number;
}
export interface Plan {
  manifest: Manifest;
  revision?: number;
  choices: Choice[];
  assert: () => void;
  ticket: PromptTicket;
  instruction?: string;
  prompt: string;
  settings: LanguageModelSettingsSnapshot;
  remote: boolean;
}
export type Selection = { index: number; action: Action }[];
// Module instances can overlap briefly when Obsidian disables and re-enables the plugin.
const vaultLease = Symbol.for("veynrel.batch.active-owner");
type LeasedVault = App["vault"] & { [vaultLease]?: BatchCoordinator };
export function recordedState(job: Job, index: number): State {
  switch (lastEvent(job.rows[index])?.phase) {
    case "dispatch":
      return "unknown";
    case "interrupted":
    case "failed":
    case "incomplete":
      return "repeat";
    case "prepared":
    case "write":
      return "apply";
    case "saved":
      return job.head.op === "recall" ? "import" : "verify";
    case "unchanged":
    case "no-new":
    case "success":
      return "done";
    default:
      return "new";
  }
}
function folder(job: Job, i: number) {
  return ".ai-backup-" + job.head.id + "-" + lastAttempt(job.rows[i]).id;
}

export class BatchCoordinator {
  private get vault(): LeasedVault {
    return this.app.vault;
  }
  readonly ledger: BatchLedger;
  readonly source: BatchSource;
  active?: { id: string; index?: number; stopping: boolean; job?: Job };
  error = "";
  errorJob?: string;
  private disposed = false;
  private cleanups = new Set<() => void>();
  onDispose(fn: () => void) {
    this.cleanups.add(fn);
    return () => this.cleanups.delete(fn);
  }
  private readonly abort = new AbortController();
  private preview?: AbortController;
  private used = new WeakSet<Plan>();
  private endDelay?: () => void;
  private listeners = new Set<() => void>();
  private queue: Promise<unknown> = Promise.resolve();
  constructor(
    readonly app: App,
    pluginId: string,
    private settings: () => LanguageModelSettingsSnapshot,
    private recall: () => RecallProductPort | undefined,
    private readonly review = reviewRecallInsertion,
  ) {
    this.ledger = new BatchLedger(
      app.vault.adapter,
      app.vault.configDir + "/plugins/" + pluginId + "/batch-jobs",
    );
    this.source = new BatchSource(app);
  }
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    if (!this.disposed)
      for (const fn of this.listeners) {
        try {
          fn();
        } catch {
          /* A detached view cannot interrupt a durable transition. */
        }
      }
  }
  dispose() {
    this.disposed = true;
    this.abort.abort();
    this.preview?.abort();
    this.endDelay?.();
    this.source.dispose();
    this.listeners.clear();
    for (const close of this.cleanups) close();
    this.cleanups.clear();
  }
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(() => {
      ensure(!this.disposed, "stale");
      return fn();
    });
    this.queue = next.catch(() => {});
    return next;
  }
  private async auth(
    op: Operation,
    query: string,
    supplement: boolean,
    given?: PromptTicket,
    remote = true,
  ) {
    const ticket = given ?? registryFor(this.app)?.ticket(op);
    ensure(ticket && ticket.id === op, "stale");
    const settings = { ...this.settings() },
      assert = () => {
        ensure(!this.disposed, "stale");
        ticket.assert();
      };
    const instruction = remote ? await ticket.resolve() : undefined;
    const prompt =
      ticket.legacyRecall && instruction !== undefined
        ? instruction
        : systemWith("recall", t("@flashcards_prompt"), instruction);
    const roles =
      op === "recall"
        ? recallRoles(prompt, "", DEFAULT_GENERATION_OPTIONS)
        : editRoles(op, "", query, instruction);
    if (remote) ensure(validAnalysisSettings(settings), "provider");
    let recipe: Recipe | undefined;
    if (remote) {
      const url = new URL(settings.baseUrl);
      const effective = buildChatBody(settings, roles.system, roles.user, {});
      recipe = {
        op,
        query,
        supplement,
        provider: settings.provider,
        model: settings.model,
        endpoint: url.origin,
        recipient: await digest(url.href),
        language: currentLanguage(),
        temperature: settings.temperature,
        maxTokens: Number(effective.max_tokens),
        repetitionPenalty:
          typeof effective.repetition_penalty === "number"
            ? effective.repetition_penalty
            : null,
        frequencyPenalty:
          typeof effective.frequency_penalty === "number"
            ? effective.frequency_penalty
            : null,
        instruction: await digest(instruction ?? roles.system),
        roles: await digest(JSON.stringify([1, effective, supplement])),
        source:
          ticket.binding?.kind === "file"
            ? ticket.binding.path
            : (ticket.binding?.kind ?? "builtin"),
      };
    }
    assert();
    return { ticket, settings, assert, instruction, prompt, recipe, remote };
  }
  async prepare(
    files: readonly TFile[],
    query: string,
    op: Operation,
    supplement = false,
    ticket?: PromptTicket,
    signal?: AbortSignal,
  ): Promise<Plan> {
    ensure(
      files.length > 0 &&
        files.length <= LIMIT.files &&
        new Set(files.map((f) => f.path)).size === files.length,
      "capacity",
    );
    ensure(
      (op === "batch-custom" || batchIds.includes(op)) &&
        (!supplement || op === "recall"),
      "scope",
    );
    const auth = await this.auth(op, query, supplement, ticket);
    const frozen = files.map((file) => ({
        path: file.path,
        file,
        revision: this.source.revision(file),
      })),
      template = await this.source.template(),
      items: Item[] = [];
    for (let offset = 0; offset < frozen.length; offset += 8) {
      ensure(!signal?.aborted, "stale");
      const captured = await Promise.all(
        frozen
          .slice(offset, offset + 8)
          .map(async ({ file, path, revision }) => {
            auth.assert();
            const snap = await this.source.capture(path, template, file);
            const before = await digest(snap.text),
              material =
                op === "recall"
                  ? await digest(prepareRecallSource(snap.text))
                  : before;
            if (supplement)
              await recallRequest(path, snap.text, auth.prompt, true);
            snap.check(snap.text);
            ensure(revision === this.source.revision(file), "source");
            return { path, ctime: file.stat.ctime, before, material };
          }),
      );
      items.push(...captured);
    }
    auth.assert();
    ensure(!signal?.aborted, "stale");
    return {
      ...auth,
      manifest: {
        version: 1,
        id: jobId(),
        at: Date.now(),
        recipe: auth.recipe!,
        files: items,
      },
      choices: frozen.map(({ file, revision }, index) => ({
        index,
        file,
        revision,
        state: "new",
      })),
    };
  }
  async inspect(job: Job, i: number): Promise<Choice> {
    const item = job.manifest.files[i];
    ensure(item);
    const row = job.rows[i],
      phase = lastEvent(row)?.phase,
      result = resultOf(row);
    await this.ledger.checkUnacknowledgedResult(job, i);
    const retained = result ? await this.ledger.payload(job, i) : undefined;
    if (phase === "write" || phase === "saved" || phase === "success") {
      const backup = await this.source.verifyBackup(folder(job, i), item.path);
      ensure((await digest(backup)) === item.before, "backup");
      if (job.head.op === "recall") {
        ensure(
          (await digest(prepareRecallSource(backup))) === item.material,
          "backup",
        );
        verifyMaterial(backup, retained!);
      }
    }
    let file: TFile, actual: string;
    try {
      const snap = await this.source.capture(
        item.path,
        await this.source.template(),
      );
      file = snap.file;
      actual = await digest(snap.text);
      snap.check(snap.text);
      ensure(file.stat.ctime === item.ctime, "source");
    } catch {
      return { index: i, state: "changed" };
    }
    let state = recordedState(job, i);
    if (
      result &&
      (phase === "write" || phase === "saved" || phase === "success") &&
      actual === result.after
    ) {
      if (phase !== "success")
        state = job.head.op === "recall" ? "import" : "verify";
      else if (
        job.head.op === "recall" &&
        !(await this.recall()?.containsCards?.(item.path, result.cards!))
      )
        state = "changed";
    } else if (
      actual !== item.before ||
      phase === "saved" ||
      phase === "success"
    )
      state = "changed";
    return {
      index: i,
      state,
      file,
      observed: actual,
      revision: this.source.revision(file),
    };
  }
  async resume(
    id: string,
    indices?: readonly number[],
    remote = true,
    allowUnknown = false,
  ): Promise<Plan> {
    const job = await this.ledger.load(id),
      r = job.manifest.recipe;
    const auth = await this.auth(
      r.op,
      r.query,
      r.supplement,
      undefined,
      remote,
    );
    if (remote)
      ensure(JSON.stringify(auth.recipe) === JSON.stringify(r), "recipe");
    const choices: Choice[] = [];
    for (const i of indices ?? job.rows.keys()) {
      auth.assert();
      const c = await this.inspect(job, i);
      if (c.state === "unknown" && allowUnknown && indices?.length === 1)
        c.state = "repeat";
      choices.push(c);
    }
    auth.assert();
    return {
      ...auth,
      manifest: job.manifest,
      revision: job.head.revision,
      choices,
    };
  }
  async reconcileInterrupted(id: string, i: number) {
    ensure(!this.disposed && !this.vault[vaultLease], "busy");
    this.vault[vaultLease] = this;
    try {
      const job = await this.ledger.load(id),
        choice = await this.inspect(job, i);
      ensure(
        !this.disposed && choice.state === "unknown" && choice.file,
        "source",
      );
      await this.ledger.record(job, i, lastAttempt(job.rows[i]).id, {
        at: Date.now(),
        phase: "interrupted",
        mode: "resume",
        run: crypto.randomUUID(),
      });
    } finally {
      delete this.vault[vaultLease];
    }
  }
  async removeCompleted(id: string) {
    ensure(!this.vault[vaultLease] && !this.disposed, "busy");
    this.vault[vaultLease] = this;
    try {
      const job = await this.ledger.load(id);
      ensure(job.head.done === job.head.files, "scope");
      for (const i of job.rows.keys()) {
        ensure(!this.disposed, "stale");
        ensure((await this.inspect(job, i)).state === "done", "source");
      }
      ensure(!this.disposed, "stale");
      await this.ledger.trashCompleted(job, (path) =>
        this.app.vault.adapter.trashLocal(path),
      );
    } finally {
      delete this.vault[vaultLease];
    }
  }
  async stop() {
    const active = this.active;
    if (!active || active.stopping) return;
    active.stopping = true;
    this.endDelay?.();
    this.emit();
    try {
      await this.serial(async () => {
        if (active.job) await this.ledger.updateStop(active.job, true);
      });
    } catch {
      this.error = "ledger";
      this.emit();
      throw Error("ledger");
    }
  }
  async run(plan: Plan, selection: Selection) {
    ensure(!this.vault[vaultLease] && !this.used.has(plan), "busy");
    plan.assert();
    ensure(
      selection.length &&
        new Set(selection.map((s) => s.index)).size === selection.length,
      "scope",
    );
    const allowed = new Map(plan.choices.map((c) => [c.index, c]));
    for (const { index, action } of selection)
      ensure(
        allowed.get(index)?.state === action &&
          (plan.remote || !["new", "repeat"].includes(action)),
        "scope",
      );
    this.vault[vaultLease] = this;
    this.used.add(plan);
    const active: NonNullable<typeof this.active> = {
      id: plan.manifest.id,
      stopping: false,
    };
    this.active = active;
    this.error = "";
    this.errorJob = active.id;
    this.emit();
    const run = crypto.randomUUID();
    const guard = () => {
      plan.assert();
      ensure(this.active === active, "stale");
    };
    try {
      const job =
        plan.revision === undefined
          ? await this.ledger.create({
              ...plan.manifest,
              files: selection.map((s) => plan.manifest.files[s.index]),
            })
          : await this.ledger.load(active.id);
      if (plan.revision !== undefined)
        ensure(job.head.revision === plan.revision, "stale");
      active.job = job;
      guard();
      if (job.head.stop || active.stopping)
        await this.serial(() => this.ledger.updateStop(job, active.stopping));
      let lastDispatch = 0;
      for (const [position, selected] of selection.entries()) {
        const { action } = selected,
          index = plan.revision === undefined ? position : selected.index;
        const network = action === "new" || action === "repeat";
        const delay = BATCH_DELAY_MS - (Date.now() - lastDispatch);
        if (network && delay > 0 && !active.stopping)
          await new Promise<void>((resolve) => {
            const timer = window.setTimeout(() => {
              this.endDelay = undefined;
              resolve();
            }, delay);
            this.endDelay = () => {
              window.clearTimeout(timer);
              this.endDelay = undefined;
              resolve();
            };
          });
        guard();
        if (active.stopping) break;
        active.index = index;
        this.emit();
        const choice = allowed.get(selected.index)!;
        ensure(
          choice.file && choice.revision === this.source.revision(choice.file),
          "source",
        );
        await this.unit(job, index, action, choice.file, plan, guard, run);
        if (network) lastDispatch = Date.now();
      }
    } catch (e) {
      this.error =
        e instanceof Error &&
        [
          "remote-unknown",
          "capacity",
          "backup",
          "source",
          "stale",
          "editor",
          "import",
          "recipe",
        ].includes(e.message)
          ? e.message
          : "ledger";
      throw e;
    } finally {
      await this.queue;
      this.active = undefined;
      delete this.vault[vaultLease];
      this.emit();
    }
  }
  private async unit(
    job: Job,
    i: number,
    action: Action,
    file: TFile | undefined,
    plan: Plan,
    guard: () => void,
    run: string,
  ) {
    const item = job.manifest.files[i],
      r = job.manifest.recipe,
      recall = r.op === "recall";
    const snap = await this.source.capture(
      item.path,
      await this.source.template(),
      file,
    );
    ensure(snap.file.stat.ctime === item.ctime, "source");
    guard();
    const state = recordedState(job, i);
    let id = lastAttempt(job.rows[i])?.id;
    const record = async (
      event: Omit<Receipt, "at" | "mode" | "run">,
      payload?: string,
      backupBytes?: number,
    ) => {
      await this.serial(async () => {
        guard();
        await this.ledger.record(
          job,
          i,
          id,
          {
            ...event,
            at: Date.now(),
            run,
            mode:
              plan.revision !== undefined
                ? "resume"
                : r.supplement
                  ? "supplement"
                  : "new",
          },
          payload,
          backupBytes,
        );
      });
      this.emit();
      guard();
    };
    const checkOriginal = async () => {
      await this.source.capture(
        item.path,
        await this.source.template(),
        snap.file,
      );
      const current = await this.app.vault.read(snap.file);
      ensure(
        current === snap.text && (await digest(current)) === item.before,
        "source",
      );
      guard();
      snap.check(current);
    };
    if (action === "new" || action === "repeat") {
      ensure(
        state === action || (action === "repeat" && state === "unknown"),
        "stale",
      );
      await this.ledger.checkUnacknowledgedResult(job, i);
      await checkOriginal();
      const request = recall
        ? await recallRequest(item.path, snap.text, plan.prompt, r.supplement)
        : undefined;
      const roles =
        request?.roles ?? editRoles(r.op, snap.text, r.query, plan.instruction);
      ensure(
        job.head.used + LIMIT.payload + snap.file.stat.size + 4096 <=
          LIMIT.ledger,
        "capacity",
      );
      id = crypto.randomUUID();
      await record({ phase: "dispatch" });
      await checkOriginal();
      let generated: { text: string; cards: string[] };
      try {
        const raw = await callOpenRouter(
          plan.settings,
          roles.system,
          roles.user,
          { requireFinishReason: true, signal: this.abort.signal },
        );
        guard();
        generated = request
          ? await request.finish(raw)
          : { text: raw, cards: [] };
        guard();
        ensure(
          generated.text.trim() &&
            new TextEncoder().encode(generated.text).length <= LIMIT.payload,
          "output",
        );
      } catch (e) {
        guard();
        if (
          e instanceof ApiRequestError &&
          ["http", "provider", "refused"].includes(e.reason)
        )
          await record({ phase: "failed", reason: "provider" });
        else if (
          e instanceof RecallGenerationError ||
          (e instanceof ApiRequestError && e.reason !== "network") ||
          (e instanceof Error &&
            ["question-conflict", "output"].includes(e.message))
        )
          await record({
            phase: "incomplete",
            reason:
              e instanceof Error && e.message === "question-conflict"
                ? "question-conflict"
                : "output",
          });
        else throw Error("remote-unknown");
        return;
      }
      if (recall ? !generated.cards.length : generated.text === snap.text) {
        await checkOriginal();
        await record({ phase: recall ? "no-new" : "unchanged" });
        return;
      }
      await record(
        {
          phase: "prepared",
          after: await digest(generated.text),
          cards: generated.cards,
        },
        generated.text,
      );
    }
    const result = resultOf(job.rows[i]);
    ensure(result, "ledger");
    const after = await this.ledger.payload(job, i),
      backup = folder(job, i);
    if (recall) await verifySavedCards(item.path, after, result.cards!);
    let phase = lastEvent(job.rows[i]).phase;
    if (["write", "saved"].includes(phase))
      ensure(
        (await digest(await this.source.verifyBackup(backup, item.path))) ===
          item.before,
        "backup",
      );
    const verifyAfter = async () => {
      const saved = await this.source.capture(
        item.path,
        await this.source.template(),
        snap.file,
      );
      ensure(
        saved.text === after && saved.file.stat.ctime === item.ctime,
        "source",
      );
      guard();
      saved.check(after);
    };
    if (phase === "prepared" || (phase === "write" && snap.text !== after)) {
      ensure(action !== "import" && action !== "verify", "source");
      await checkOriginal();
      if (recall) {
        this.preview = new AbortController();
        let approved: boolean;
        try {
          approved = await this.review(this.app, item.path, snap.text, after, this.preview.signal);
        } finally {
          this.preview = undefined;
        }
        guard();
        if (!approved) { await this.stop(); return; }
        await checkOriginal();
      }
      const size = new TextEncoder().encode(snap.text).length;
      ensure(job.head.used + size + 2048 <= LIMIT.ledger, "capacity");
      await this.source.backup(backup, item.path, snap.text);
      if (phase === "prepared")
        await record({ phase: "write" }, undefined, size);
      await checkOriginal();
      await this.serial(() => this.ledger.verifyWrite(job, i, after));
      guard();
      await this.source.write(snap, after, recall, guard);
    }
    await verifyAfter();
    phase = lastEvent(job.rows[i]).phase;
    if (phase === "write") await record({ phase: "saved" });
    if (recall) {
      const service = this.recall();
      ensure(service && typeof service.containsCards === "function", "import");
      if (!(await service.containsCards(item.path, result.cards!))) {
        await verifyAfter();
        ensure((await service.refreshNote(item.path)) === "updated", "import");
        ensure(await service.containsCards(item.path, result.cards!), "import");
      }
    }
    await verifyAfter();
    await record({ phase: "success" });
  }
}
