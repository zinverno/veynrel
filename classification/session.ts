import { prepareRouterAiPost } from "../routerAiTransport";
import { getFrontMatterInfo, parseYaml, type App, type TFile } from "obsidian";
import type { BufferedAttemptObserver, CallOptions } from "../apiOptions";
import { buildChatBody, callOpenRouter } from "../api";
import { validAnalysisSettings } from "../deep/product/validateLanguageModelSettings";
import type { LanguageModelSettingsPort, LanguageModelSettingsSnapshot } from "../deep/product/languageModelSettingsPort";
import type { OrganizationRegistry } from "../consolidation/organizationRegistry";
import {
  organizationTemplateFolder,
  serviceMarker,
} from "../consolidation/routingVault";
import {
  readSavedNote,
  sameSavedNote,
  type SavedNote,
} from "../consolidation/savedNote";
import { taxonomyFileEligible } from "../consolidation/taxonomyScan";
import { checksum } from "../consolidation/operationJournal";
import type { Literal, RouteResult } from "../consolidation/routing";
import { defaultSystem, sourceLabel } from "../instructions/catalog";
import type { PromptRegistry } from "../instructions/registry";
import type { EditorSource } from "../floating/editorSource";
import type { ObsidianSemanticController } from "../semantic/obsidianSemanticController";
import { observeInstructionScope } from "../utils/knowledgeScope";
import { usesRouterAiClassificationProfile } from "./routerAiProfile";
import {
  CLASSIFY_ID,
  bytes,
  catalogOf,
  check,
  limits,
  material,
  userRole,
  validFields,
  groundClassification,
  validateClassification,
  type Catalog,
  type Classification,
  type Fields,
  type Option,
} from "./contract";

export interface Fragment {
  path: string;
  start: number;
  end: number;
  quote: string;
  heading: string;
  line: number;
  score?: number;
  method: "manual" | "local" | "embedding";
}
interface Candidate extends Fragment {
  saved: SavedNote;
  selected: boolean;
  current?: () => boolean;
}
export interface ClassificationProposal {
  source: {
    kind: "pasted" | "saved-note" | "selection";
    path?: string;
    range?: readonly [number, number];
    digest: string;
  };
  registry: { path: string; revision: number; sourceRevision: string };
  fields: Fields;
  origin: "manual" | "model";
  instructionRevision?: number;
  basis?: Option;
  existingMetadata: Record<string, unknown>;
  related: Fragment[];
  route: RouteResult;
}
export interface Consent {
  kind: "llm" | "embedding";
  recipient: string;
  model: string;
  payload: string;
  instruction: string;
  source: string;
  contextCount: number;
}
type Semantic = ReturnType<ObsidianSemanticController["classificationContext"]>;
const options = {
  maxTokens: limits.tokens,
  temperature: 0,
  requireFinishReason: true,
  maxResponseBytes: limits.response,
  timeoutMs: 60000,
};
function classificationOptions(settings: LanguageModelSettingsSnapshot): CallOptions {
  return usesRouterAiClassificationProfile(settings) ? { ...options, routerAiClassification: "v1" } : options;
}
function metadata(text: string): Record<string, unknown> {
  const info = getFrontMatterInfo(text);
  check(info.exists || !/^---(?:\s*\r?\n|$)/u.test(text), "metadata");
  const parsed: unknown = info.exists ? parseYaml(info.frontmatter) : {};
  check(
    parsed === null || (typeof parsed === "object" && !Array.isArray(parsed)),
    "metadata",
  );
  return (parsed ?? {}) as Record<string, unknown>;
}
function clipped(s: string, max: number) {
  let result = s.slice(0, max);
  if (/[\uD800-\uDBFF]$/u.test(result)) result = result.slice(0, -1);
  return result;
}
export class MaterialSession {
  captured?: EditorSource;
  selection?: EditorSource;
  private editorRevision = 0;
  text = "";
  saved?: SavedNote;
  candidates: Candidate[] = [];
  result?: Classification;
  proposal?: ClassificationProposal;
  private proposalRule?: string;
  private sourceExpired = false;
  private routeEpoch = 0;
  clearRoute() {
    this.routeEpoch++;
    this.proposal = undefined;
  }
  private inputRevision = 0;
  private epoch = 0;
  private abort = new AbortController();
  private disposed = false;
  private releases: (() => void)[] = [];
  private pending?: {
    consent: Consent;
    run: (beforeSend?: () => Promise<void>, observer?: BufferedAttemptObserver) => Promise<void>;
  };
  private resultGuard?: () => Promise<void>;
  private routeGuard?: () => Promise<void>;
  private modelRevision?: number;
  private rulesStamp?: string;
  private savedMetadata: Record<string, unknown> = {};
  readyCatalog?: Catalog;
  constructor(
    readonly app: App,
    readonly registry: OrganizationRegistry,
    private prompts: PromptRegistry,
    private model: LanguageModelSettingsPort,
    private semantic: () => Semantic,
    private changed: (expired: boolean) => void,
    private send = callOpenRouter,
  ) {
    const changedPath = (file: { path: string }, old?: string) => {
      const touches = (p: string) =>
        [file.path, old].some((x) => x && (p === x || p.startsWith(x + "/")));
      if (this.captured && touches(this.captured.path))
        this.captured = undefined;
      if (this.saved && touches(this.saved.path)) this.sourceExpired = true;
      const affected = this.candidates.some((c) => touches(c.path));
      if (affected)
        this.candidates = this.candidates.filter((c) => !touches(c.path));
      if (
        this.sourceExpired ||
        affected ||
        (this.registry.path && touches(this.registry.path)) ||
        (this.readyCatalog &&
          this.registry.definitions?.routing?.rules.some(
            (r) =>
              r.destination.templatePath && touches(r.destination.templatePath),
          )) ||
        (this.proposal?.route.path && touches(this.proposal.route.path))
      )
        this.invalidate(true);
    };
    const v = app.vault,
      w = app.workspace;
    for (const ref of [
      v.on("rename", changedPath),
      v.on("modify", changedPath),
      v.on("create", changedPath),
      v.on("delete", changedPath),
    ])
      this.releases.push(() => v.offref(ref));
    const editor = w.on("editor-change", (_e, info) => {
      this.editorRevision++;
      if (info.file) changedPath(info.file);
    });
    this.releases.push(
      () => w.offref(editor),
      registry.subscribe(() => {
        this.invalidate(true);
        this.readyCatalog = undefined;
      }),
      model.subscribe(() => this.invalidate(true)),
      prompts.subscribe((id) => {
        if (id === CLASSIFY_ID) this.invalidate(true);
      }),
      observeInstructionScope(v, () => {
        this.candidates = [];
        this.invalidate(true);
      }),
    );
  }
  get configured() {
    return validAnalysisSettings(this.model.get());
  }
  get active() {
    return !this.disposed;
  }
  private invalidate(report: boolean) {
    const had = !!(
      this.pending ||
      this.result ||
      this.proposal ||
      this.readyCatalog
    );
    this.epoch++;
    this.abort.abort();
    this.abort = new AbortController();
    this.pending = undefined;
    this.result = undefined;
    this.proposal = undefined;
    this.resultGuard = undefined;
    this.routeGuard = undefined;
    if (report && !this.disposed) this.changed(had);
  }
  cancel() {
    this.inputRevision++;
    this.invalidate(false);
  }
  paste(text: string) {
    this.selection = undefined;
    this.cancel();
    this.saved = undefined;
    this.sourceExpired = false;
    this.savedMetadata = {};
    this.text = text;
    this.candidates = [];
  }
  async templateFolder() {
    return organizationTemplateFolder(this.app);
  }
  eligible(file: TFile | null, templates: string) {
    if (
      !file ||
      !taxonomyFileEligible(this.app, file, templates ? [templates] : [])
    )
      return false;
    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
    return !serviceMarker(fm?.["veynrel-service"]) && fm?.veynrel_prompt !== 1;
  }
  private async read(path: string) {
    const templates = await this.templateFolder(),
      f = this.app.vault.getFileByPath(path);
    check(
      f && f.stat.size <= limits.material * 4 && this.eligible(f, templates),
      "excluded",
    );
    const s = await readSavedNote(this.app, path);
    check(s.state === "ready", "source");
    material(s.content);
    const props = metadata(s.content);
    check(
      !serviceMarker(props["veynrel-service"]) && props.veynrel_prompt !== 1,
      "excluded",
    );
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view as unknown as {
        file: TFile;
        getViewData?: () => string;
      };
      if (view.file === f && view.getViewData)
        check(
          view.getViewData().replace(/\r\n/g, "\n") ===
            s.content.replace(/\r\n/g, "\n"),
          "dirty",
        );
    }
    return { s, props };
  }
  private guard() {
    const e = this.epoch,
      signal = this.abort.signal;
    return () => {
      check(!this.disposed && !signal.aborted && this.epoch === e, "stale");
    };
  }
  async selectNote(path: string) {
    this.cancel();
    const current = this.guard(),
      generation = this.registry.generation,
      editor = this.editorRevision;
    const { s, props } = await this.read(path);
    current();
    check(
      this.registry.generation === generation && editor === this.editorRevision,
      "stale",
    );
    this.selection = undefined;
    this.saved = s;
    this.savedMetadata = props;
    this.text = s.content;
    this.sourceExpired = false;
    this.candidates = [];
  }
  async selectCapture() {
    const c = this.captured;
    check(c && c.current() && c.selection && c.ranges.length === 1, "stale");
    await this.selectNote(c.path);
    check(
      c === this.captured &&
        c.current() &&
        this.saved?.file === c.file &&
        this.saved.content === c.original &&
        c.original.slice(c.from, c.to) === c.selection,
      "stale",
    );
    this.selection = c;
    this.text = c.selection;
  }
  async prepareCatalog() {
    const input = this.inputRevision;
    material(this.text);
    if (!this.registry.definitions) {
      try {
        await this.registry.load(this.abort.signal);
      } catch {
        throw Error("registry-" + this.registry.state);
      }
    }
    check(input === this.inputRevision, "stale");
    check(!this.disposed, "stale");
    const c = catalogOf(this.registry.definitions?.routing);
    this.rulesStamp = this.registry.sourceRevision;
    this.readyCatalog = c;
    return c;
  }
  private async verifySource() {
    material(this.text);
    check(!this.sourceExpired, "stale");
    if (this.selection)
      check(
        this.selection.current() && this.selection.selection === this.text,
        "stale",
      );
    if (this.saved)
      check(
        sameSavedNote(this.saved, (await this.read(this.saved.path)).s),
        "stale",
      );
    for (const c of this.candidates.filter((c) => c.selected))
      check(
        (!c.current || c.current()) &&
          sameSavedNote(c.saved, (await this.read(c.path)).s) &&
          c.saved.content.slice(c.start, c.end) === c.quote,
        "stale",
      );
  }
  private snapshot() {
    const current = this.guard(),
      ticket = this.prompts.ticket(CLASSIFY_ID),
      revision = this.registry.revision,
      stamp = this.rulesStamp,
      generation = this.registry.generation;
    const verify = async () => {
      current();
      ticket.assert();
      check(
        this.registry.revision === revision &&
          this.registry.sourceRevision === stamp &&
          this.registry.generation === generation &&
          !!this.registry.definitions,
        "stale",
      );
      await this.verifySource();
      check(await this.registry.verifyRevision(revision), "stale");
      current();
      ticket.assert();
      check(this.registry.generation === generation, "stale");
    };
    return { verify, ticket, revision };
  }
  private selected() {
    return this.candidates.filter((c) => c.selected);
  }
  chooseContext(index: number, on: boolean) {
    const c = this.candidates[index];
    check(
      c && (!on || c.selected || this.selected().length < limits.contexts),
      "limit",
    );
    this.cancel();
    c.selected = on;
  }
  async excerptSource(path: string) {
    const current = this.guard();
    const { s } = await this.read(path);
    current();
    return s;
  }
  async manualContext(
    path: string,
    start = 0,
    end?: number,
    expected?: SavedNote,
    method: Fragment["method"] = "manual",
  ) {
    const current = this.guard();
    const { s } = await this.read(path);
    current();
    if (expected) check(sameSavedNote(expected, s), "stale");
    check(
      path !== this.saved?.path &&
        this.candidates.length < 8 &&
        !this.candidates.some((c) => c.path === path),
      "context",
    );
    const quote = s.content.slice(
      start,
      end ?? start + clipped(s.content.slice(start), limits.excerpt).length,
    );
    check(
      Number.isSafeInteger(start) &&
        start >= 0 &&
        (!end || end <= s.content.length) &&
        quote.trim() &&
        quote.length <= limits.excerpt &&
        !/\p{Cs}/u.test(quote),
      "context",
    );
    this.cancel();
    this.candidates.push({
      path,
      start,
      end: start + quote.length,
      quote,
      saved: s,
      line: s.content.slice(0, start).split("\n").length,
      heading: "",
      selected: false,
      method,
    });
  }
  async instructionFingerprint() {
    const ticket = this.prompts.ticket(CLASSIFY_ID),
      settings = this.model.get();
    const system = ticket.system(
      defaultSystem(CLASSIFY_ID),
      await ticket.resolve(),
    );
    ticket.assert();
    return checksum(
      JSON.stringify([
        settings.provider,
        settings.baseUrl,
        settings.model,
        system,
        sourceLabel(ticket.binding),
        classificationOptions(settings),
      ]),
    );
  }
  async restoreClassification(value: Classification) {
    const catalog = await this.prepareCatalog(),
      { verify, ticket } = this.snapshot();
    await verify();
    this.result = validateClassification(
      JSON.stringify(value),
      this.text,
      catalog,
      this.selected().map((c, i) => ({ id: "E" + (i + 1), quote: c.quote })),
    );
    this.resultGuard = verify;
    this.modelRevision = ticket.revision;
  }
  async prepareClassification(): Promise<Consent> {
    this.cancel();
    const catalog = await this.prepareCatalog(),
      { verify, ticket } = this.snapshot();
    await verify();
    check(
      this.registry.definitions?.routing?.rules.some((rule) => rule.enabled),
      "rules",
    );
    const settings = this.model.get();
    check(validAnalysisSettings(settings), "model");
    if (settings.provider === "routerai") prepareRouterAiPost(settings.baseUrl + "/chat/completions", "", {});
    const selected = this.selected().map((c, i) => ({
      id: "E" + (i + 1),
      quote: c.quote,
    }));
    const system = ticket.system(
        defaultSystem(CLASSIFY_ID),
        await ticket.resolve(),
      ),
      source = this.text,
      user = userRole(source, catalog, selected),
      requestOptions = classificationOptions(settings);
    const payload = JSON.stringify(
      buildChatBody(settings, system, user, requestOptions),
    );
    check(bytes(payload) <= limits.request, "limit");
    const consent: Consent = Object.freeze({
      kind: "llm",
      recipient: settings.baseUrl + "/chat/completions",
      model: settings.model,
      payload,
      instruction: sourceLabel(ticket.binding),
      source: this.saved?.path ?? "pasted",
      contextCount: selected.length,
    });
    await verify();
    this.pending = {
      consent,
      run: async (beforeSend, observer) => {
        await verify();
        if (beforeSend) {
          await beforeSend();
          await verify();
        }
        const raw = await this.send(settings, system, user, {
          ...requestOptions,
          observer,
          signal: this.abort.signal,
        });
        await verify();
        check(this.text === source, "stale");
        try {
          this.result = groundClassification(
            raw,
            source,
            catalog,
            selected,
          );
        } catch {
          throw Error("invalid");
        }
        this.resultGuard = verify;
        this.modelRevision = ticket.revision;
      },
    };
    return consent;
  }
  async classifyAfterConsent(
    consent: Consent,
    beforeSend?: () => Promise<void>,
    observer?: BufferedAttemptObserver,
  ) {
    const p = this.pending;
    check(p && p.consent === consent, "stale");
    this.pending = undefined;
    await p.run(beforeSend, observer);
  }
  async prepareRelated(): Promise<Consent | undefined> {
    this.cancel();
    material(this.text);
    const guard = this.guard(),
      owner = this.semantic();
    check(owner, "index");
    await this.verifySource();
    const templates = await this.templateFolder();
    guard();
    const path = this.saved?.path,
      state =
        !this.selection && path ? owner.indexed(path, this.text) : "missing",
      local = state === "ready",
      query = this.text.trim();
    check(state !== "stale", "stale");
    const verify = () => {
        guard();
        check(owner.current(), "stale");
      },
      allowed = (p: string) =>
        p !== path &&
        !!this.app.metadataCache.getCache(p) &&
        this.eligible(this.app.vault.getFileByPath(p), templates);
    const run = async () => {
      await this.verifySource();
      verify();
      const rows = await owner.related(
        local ? path : undefined,
        query,
        allowed,
        () => {
          try {
            verify();
            return true;
          } catch {
            return false;
          }
        },
      );
      const next: Candidate[] = [];
      for (const row of rows) {
        verify();
        if (!allowed(row.document.path)) continue;
        const { s } = await this.read(row.document.path);
        const { startOffset: start, endOffset: end } = row.match.source;
        const quote = clipped(s.content.slice(start, end), limits.excerpt);
        if (!quote.trim()) continue;
        next.push({
          path: s.path,
          start,
          end: start + quote.length,
          quote,
          heading: row.match.headingPath.join(" / "),
          line: row.match.source.startLine + 1,
          score: row.document.score,
          saved: s,
          selected: false,
          method: local ? "local" : "embedding",
          current: owner.current,
        });
      }
      verify();
      this.candidates = next;
    };
    if (local) {
      await run();
      return;
    }
    check(Array.from(query).length <= 2000, "query");
    const payload = JSON.stringify({
      model: owner.model,
      input: [query],
      ...(owner.provider === "ollama" ? {} : { encoding_format: "float" }),
    });
    const consent: Consent = Object.freeze({
      kind: "embedding",
      recipient: owner.endpoint,
      model: owner.model,
      payload,
      instruction: "embedding",
      source: path ?? "pasted",
      contextCount: 0,
    });
    verify();
    this.pending = { consent, run };
    return consent;
  }
  async resolveProposal(
    fields: Fields,
    option?: Option,
    chosenRuleId?: string,
    inPlace = false,
  ): Promise<ClassificationProposal> {
    const epoch = ++this.routeEpoch;
    this.proposal = undefined;
    const catalog = this.readyCatalog;
    check(catalog, "rules");
    validFields(fields, catalog);
    const { verify, revision } = this.snapshot();
    await verify();
    if (option) {
      await this.resultGuard?.();
      check(
        this.result &&
          [this.result.primary, ...this.result.alternatives].includes(option) &&
          fields.title === option.title &&
          fields.projectId === option.projectId &&
          fields.typeId === option.typeId,
        "fields",
      );
    }
    const existing: Record<string, Literal> = Object.create(null) as Record<
        string,
        Literal
      >,
      complex: string[] = [];
    for (const [k, v] of Object.entries(this.savedMetadata)) {
      if (
        typeof v === "string" ||
        typeof v === "boolean" ||
        (typeof v === "number" && Number.isFinite(v))
      )
        existing[k] = v;
      else complex.push(k);
    }
    const input = {
      typeId: fields.typeId,
      title: fields.title,
      projectId: fields.projectId ?? undefined,
      existingProperties: existing,
    };
    let route = await this.registry.resolve(input, revision, inPlace?this.saved:undefined);
    if (chosenRuleId) {
      check(
        route.status === "conflict" && route.ruleIds.includes(chosenRuleId),
        "rule",
      );
      route = await this.registry.resolve({ ...input, chosenRuleId }, revision, inPlace?this.saved:undefined);
    }
    if (
      route.status === "resolved" &&
      complex.some((k) =>
        Object.prototype.hasOwnProperty.call(route.properties ?? {}, k),
      )
    )
      route = { ...route, status: "blocked", reason: "property-conflict" };
    if (route.reason === "collision" && this.saved) {
      const rule = this.registry.definitions?.routing?.rules.find((r) =>
        route.ruleIds.includes(r.id),
      );
      if (
        rule?.destination.folder +
          "/" +
          fields.title.replace(/(?:\.md)?$/iu, ".md") ===
        this.saved.path
      )
        route = { ...route, reason: "same-source" };
    }
    const digest = await checksum(this.text);
    await verify();
    const related = this.selected().map(
      ({ path, start, end, quote, line, heading, method, score }) => ({
        path,
        start,
        end,
        quote,
        line,
        heading,
        method,
        score,
      }),
    );
    const proposal: ClassificationProposal = {
      source: {
        kind: this.selection
          ? "selection"
          : this.saved
            ? "saved-note"
            : "pasted",
        path: this.saved?.path,
        range: this.selection
          ? [this.selection.from, this.selection.to]
          : undefined,
        digest,
      },
      registry: {
        path: this.registry.path!,
        revision,
        sourceRevision: this.rulesStamp!,
      },
      fields: { ...fields },
      existingMetadata: structuredClone(this.savedMetadata),
      origin: option ? "model" : "manual",
      basis: option ? structuredClone(option) : undefined,
      instructionRevision: option ? this.modelRevision : undefined,
      related,
      route,
    };
    check(epoch === this.routeEpoch, "stale");
    this.routeGuard = verify;
    this.proposal = proposal;
    this.proposalRule = chosenRuleId;
    return structuredClone(proposal);
  }
  async organizationProposal() {
    const p=this.proposal;
    if(p?.route.reason==="same-source" && this.saved && !this.selection){
      const option=p.basis?[this.result?.primary,...this.result?.alternatives??[]].find(o=>o&&JSON.stringify(o)===JSON.stringify(p.basis)):undefined;
      if(p.basis)check(option,"stale");
      await this.resolveProposal(p.fields,option??undefined,this.proposalRule,true);
    }
    return this.finish();
  }
  async finish() {
    const p = this.proposal;
    check(p?.route.status === "resolved" && this.routeGuard, "route");
    await this.routeGuard();
    check(this.proposal === p, "stale");
    return structuredClone(p);
  }
  dispose() {
    this.disposed = true;
    this.captured = undefined;
    this.selection = undefined;
    this.cancel();
    for (const f of this.releases.splice(0)) f();
    this.saved = undefined;
    this.text = "";
    this.candidates = [];
    this.savedMetadata = {};
  }
}
