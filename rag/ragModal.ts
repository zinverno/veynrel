import {
  App,
  Component,
  MarkdownRenderer,
  MarkdownView,
  Modal,
  Notice,
  TFile,
} from "obsidian";
import { t as tr } from "../i18n";
import { semanticBreadcrumb } from "../semantic/semanticSearchModal";
import type {
  RagMode,
  RagAskCallbacks,
  RagAskResult,
  RagContext,
  RagSource,
} from "./types";

export interface RagModalDelegate {
  onAskInvalidated?(clear: () => void): () => void;
  askVault(
    question: string,
    callbacks: RagAskCallbacks,
    signal: AbortSignal,
  ): Promise<RagAskResult>;
  errorMessage(error: unknown): string;
}

function sourceSnippet(text: string, maxCodePoints = 240): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  const points = Array.from(normalized);
  return points.length <= maxCodePoints
    ? normalized
    : `${points.slice(0, maxCodePoints).join("")}…`;
}

export async function openRagSource(
  app: App,
  source: RagSource,
  current: () => boolean = () => true,
): Promise<void> {
  const file = app.vault.getFileByPath(source.path);
  if (!(file instanceof TFile)) {
    new Notice(tr("Заметка больше не существует."));
    return;
  }
  try {
    const leaf = app.workspace.getLeaf(false);
    const position = { line: source.source.startLine, ch: 0 };
    // Let Obsidian restore this location, not the last selection of this leaf.
    await leaf.openFile(file, { eState: { line: position.line } });
    const view = leaf.view;
    if (view instanceof MarkdownView) {
      const doc = view.containerEl?.ownerDocument;
      const host = doc?.defaultView;
      if (host && !doc.hidden) {
        await new Promise<void>(resolve => host.requestAnimationFrame(() => resolve()));
      }
      if (!current() || leaf.view !== view || view.file !== file || file.path !== source.path ||
          app.workspace.getActiveViewOfType(MarkdownView) !== view) return;
      try {
        view.editor.setCursor(position);
        view.editor.scrollIntoView(
          { from: position, to: position },
          true,
        );
        view.editor.focus();
      } catch {
        // Exact-path opening is primary; source-line navigation is best effort.
      }
    }
  } catch {
    new Notice(tr("Не удалось открыть найденную заметку."));
  }
}

export class AskVaultModal extends Modal {
  private questionEl: HTMLTextAreaElement | null = null;
  private askButton: HTMLButtonElement | null = null;
  private cancelButton: HTMLButtonElement | null = null;
  private statusEl: HTMLElement | null = null;
  private answerEl: HTMLElement | null = null;
  private sourcesEl: HTMLElement | null = null;
  private modeEl?: HTMLSelectElement;
  private deeperEl?: HTMLButtonElement;
  private deeper = false;
  private busy = false;
  private unwatch?: () => void;
  private visibleContext?: RagContext;
  private openState = false;
  private requestGeneration = 0;
  private navigation = 0;
  private abortController: AbortController | null = null;
  private streamedAnswer = "";
  private answerRenderComponent: Component | null = null;

  constructor(
    app: App,
    private readonly delegate: RagModalDelegate,
  ) {
    super(app);
  }

  onOpen(): void {
    this.openState = true;
    this.unwatch = this.delegate.onAskInvalidated?.(() => {
      if (!this.visibleContext && !this.busy) return;
      this.requestGeneration++;
      this.abortController?.abort();
      this.clearStaleResult();
    });
    this.unloadAnswerRenderComponent();
    this.titleEl.setText(tr("Спросить Vault"));
    this.contentEl.empty();
    this.modalEl.addClass("ai-rag-shell");
    this.contentEl.addClass("ai-semantic-search-modal", "ai-rag-modal");

    const compose = this.contentEl.createDiv({ cls: "ai-rag-compose" });
    this.questionEl = compose.createEl("textarea", {
      cls: "ai-rag-question",
      attr: {
        placeholder: tr("Задайте вопрос по содержимому Vault"),
        "aria-label": tr("Вопрос к Vault"),
        rows: "4",
      },
    });
    const controls = compose.createDiv({ cls: "ai-rag-modes" });
    const mode = this.modeEl = controls.createEl("select", {
      attr: { "aria-label": tr("@ask.mode") },
    });
    for (const value of ["smart", "fast", "research"]) {
      mode.createEl("option", { attr: { value }, text: tr("@ask." + value) });
    }
    mode.value = "smart";
    const deeper = this.deeperEl = controls.createEl("button", {
      text: tr("@ask.more"), attr: { type: "button" },
    });
    this.deeper = false;
    const hint = compose.createDiv({ cls: "ai-rag-hint", attr: { "aria-live": "polite" } });
    const refresh = () => {
      deeper.hidden = mode.value !== "smart";
      deeper.setAttribute("aria-pressed", String(this.deeper));
      hint.setText(tr("@ask." + (this.deeper ? "more" : mode.value) + "Hint"));
    };
    mode.addEventListener("change", () => { this.deeper = false; refresh(); });
    deeper.addEventListener("click", () => { this.deeper = !this.deeper; refresh(); });
    refresh();
    const actions = compose.createDiv({ cls: "ai-rag-actions" });
    this.cancelButton = actions.createEl("button", {
      text: tr("Отменить генерацию"),
      attr: { type: "button" },
    });
    this.cancelButton.disabled = true;
    this.askButton = actions.createEl("button", {
      text: tr("Спросить"),
      cls: "mod-cta",
      attr: { type: "button" },
    });
    this.statusEl = compose.createDiv({ cls: "ai-rag-status", attr: { role: "status" } });

    const results = this.contentEl.createDiv({ cls: "ai-rag-results" });
    this.answerEl = results.createDiv({ cls: "ai-rag-answer" });
    this.sourcesEl = results.createDiv({ cls: "ai-rag-sources" });

    this.questionEl.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        void this.runAsk();
      }
    });
    this.askButton.addEventListener("click", () => void this.runAsk());
    this.cancelButton.addEventListener("click", () => {
      this.abortController?.abort();
    });
    this.questionEl.focus();
  }

  onClose(): void {
    this.openState = false;
    this.unwatch?.();
    this.unwatch = undefined;
    this.visibleContext = undefined;
    this.requestGeneration++;
    this.abortController?.abort();
    this.abortController = null;
    this.busy = false;
    this.streamedAnswer = "";
    this.unloadAnswerRenderComponent();
    this.contentEl.empty();
    this.questionEl = null;
    this.askButton = null;
    this.cancelButton = null;
    this.statusEl = null;
    this.answerEl = null;
    this.sourcesEl = null;
    this.deeperEl = undefined;
    this.modeEl = undefined;
  }

  private clearStaleResult(): void {
    this.visibleContext = undefined;
    this.streamedAnswer = "";
    this.unloadAnswerRenderComponent();
    this.sourcesEl?.empty();
    this.answerEl?.empty();
    this.setStatus(tr("@ask.changed"), "error");
  }

  private async runAsk(): Promise<void> {
    if (this.busy || !this.questionEl) return;
    const question = this.questionEl.value.trim();
    if (!question) {
      this.setStatus(tr("Введите непустой вопрос."), "empty");
      return;
    }

    this.busy = true;
    this.visibleContext = undefined;
    this.streamedAnswer = "";
    const request = ++this.requestGeneration;
    const controller = new AbortController();
    this.abortController = controller;
    this.setBusy(true);
    this.unloadAnswerRenderComponent();
    this.answerEl?.removeClass("ai-rag-answer-markdown");
    if (this.answerEl) this.answerEl.scrollTop = 0;
    if (this.sourcesEl) this.sourcesEl.scrollTop = 0;
    this.answerEl?.empty();
    this.sourcesEl?.empty();
    this.setStatus(tr("Ищу контекст в Vault..."), "loading");

    const mode = (this.modeEl?.value ?? "smart") as RagMode;
    const callbacks: RagAskCallbacks = {
      mode,
      deeper: mode === "smart" && this.deeper,
      onProgress: (done, total) => {
        if (!this.isCurrent(request)) return;
        this.setGenerationActive(true);
        this.setStatus(tr("@ask.loading", { n: done, total }), "loading");
      },
      onContext: (context) => {
        if (!this.isCurrent(request)) return;
        this.setGenerationActive(true);
        this.setStatus(
          `${tr("Найдено релевантных источников: {n}.", {
            n: context.sources.length,
          })}\n${tr("Генерирую ответ...")}`,
          "loading",
        );
        if (mode === "research") this.setStatus(tr("@ask.review"), "loading");
        this.visibleContext = context;
        this.renderSources(context);
      },
      onToken: (token) => {
        if (!this.isCurrent(request)) return;
        this.streamedAnswer += token;
        this.answerEl?.setText(this.streamedAnswer);
      },
    };

    try {
      const result = await this.delegate.askVault(
        question,
        callbacks,
        controller.signal,
      );
      if (!this.isCurrent(request)) return;
      this.setGenerationActive(false);
      result.context.assertCurrent?.();
      this.visibleContext = result.context;
      await this.renderFinalAnswer(result.answer, request);
      if (!this.isCurrent(request)) return;
      if (this.visibleContext !== result.context) return;
      result.context.assertCurrent?.();
      if (result.evidence) this.renderSources(result.context, result);
      this.setStatus(
        tr("Ответ готов. Источников: {n}.", {
          n: result.context.sources.length,
        }),
        "ready",
      );
    } catch (error) {
      if (!this.isCurrent(request)) return;
      if (error instanceof Error && error.name === "RagScopeError") this.clearStaleResult();
      if (error instanceof Error && error.name === "AbortError") {
        this.setStatus(tr("Генерация отменена."), "empty");
      } else {
        this.setStatus(this.delegate.errorMessage(error), "error");
      }
    } finally {
      if (this.abortController === controller) {
        this.busy = false;
        this.abortController = null;
        this.setBusy(false);
        if (!this.contentEl.contains?.(this.contentEl.ownerDocument?.activeElement ?? null)) this.questionEl?.focus();
      }
    }
  }

  private async renderFinalAnswer(
    answer: string,
    request: number,
  ): Promise<void> {
    const answerEl = this.answerEl;
    if (!answerEl || !this.isCurrent(request)) return;

    this.unloadAnswerRenderComponent();
    answerEl.empty();
    answerEl.addClass("ai-rag-answer-markdown");

    const component = new Component();
    this.answerRenderComponent = component;

    try {
      component.load();
      // The answer is synthetic, so it must not inherit a retrieved note path.
      await MarkdownRenderer.render(this.app, answer, answerEl, "", component);
    } catch (error) {
      if (this.answerRenderComponent === component) {
        this.answerRenderComponent = null;
        component.unload();
      }
      if (this.isCurrent(request) && this.answerEl === answerEl) {
        answerEl.removeClass("ai-rag-answer-markdown");
        answerEl.empty();
        answerEl.setText(answer);
      }
      throw error;
    }

    if (
      !this.isCurrent(request) ||
      this.answerEl !== answerEl ||
      this.answerRenderComponent !== component
    ) {
      // A close/reset can finish while asynchronous post-processing is pending.
      answerEl.empty();
    }
  }

  private unloadAnswerRenderComponent(): void {
    const component = this.answerRenderComponent;
    if (!component) return;
    this.answerRenderComponent = null;
    component.unload();
  }

  private renderSources(context: RagContext, result?: RagAskResult, page = 0): void {
    if (!this.sourcesEl) return;
    this.sourcesEl.empty();
    // Put evidence warnings in the first visible row before coverage details.
    const trace = context.trace;
    const evidence = result?.evidence;
    if (trace) {
      if (trace.conflict) this.sourcesEl.createDiv({
        cls: "ai-rag-caution",
        text: tr("@ask.evidence.conflict", { values: trace.conflict.map(x => "[" + x.id + "] " + x.value).join(" / ") }),
      });
      if (trace.supportGap) this.sourcesEl.createDiv({
        cls: "ai-rag-caution", text: tr(trace.gap ? "@ask.evidence." + trace.gap : "@ask.supportGap"),
      });
      else if (trace.weak) this.sourcesEl.createDiv({
        cls: "ai-rag-caution", text: tr(trace.route === "links" ? "@ask.gap" : "@ask.weak"),
      });
    }
    if (evidence?.unknown.length) this.sourcesEl.createDiv({
      cls: "ai-rag-caution", text: tr("@ask.unknown", { list: evidence.unknown.slice(0, 10).join(", ") }),
    });
    this.sourcesEl.createEl("h3", { text: tr("Источники") });
    if (trace) {
      this.sourcesEl.createDiv({ cls: "ai-rag-hint", text: tr("@ask.coverage", {
        route: tr("@ask." + trace.route), n: trace.documents, graph: trace.graphHops, entity: trace.entityHops,
      }) });
      if (trace.expanded) this.sourcesEl.createDiv({
        cls: "ai-rag-hint", text: tr(trace.expansion === "bridge" ? "@ask.evidence.bridge" : "@ask.expanded"),
      });
      if (trace.limited) this.sourcesEl.createDiv({ cls: "ai-rag-caution", text: tr("@ask.limited") });
    }
    const cited = new Set(evidence?.known);
    if (evidence) {
      this.sourcesEl.createDiv({ cls: "ai-rag-hint", text: tr("@ask.known", { n: cited.size }) });
      for (const key of ["missing", "unsupported"] as const) {
        const issues = evidence[key];
        if (!issues.length) continue;
        const details = this.sourcesEl.createEl("details", { cls: "ai-rag-caution" });
        details.createEl("summary", { text: tr("@ask." + key, { n: issues.length }) });
        for (const text of issues.slice(0, 10)) details.createDiv({ text });
      }
    }
    const ordered = cited.size ? [...context.sources.filter(x => cited.has(x.id)),
      ...context.sources.filter(x => !cited.has(x.id))] : context.sources;
    const pageSize = trace ? 10 : 30;
    if (ordered.length > pageSize) {
      const nav = this.sourcesEl.createDiv({ cls: "ai-rag-modes" });
      nav.createSpan({ text: tr("@ask.page", { n: page + 1, total: Math.ceil(ordered.length / pageSize) }), attr: { role: "status" } });
      for (const [direction, offset] of [["prev", -1], ["next", 1]] as const) {
        const button = nav.createEl("button", { text: tr("@ask." + direction), attr: { type: "button" } });
        button.disabled = page + offset < 0 || (page + offset) * pageSize >= ordered.length;
        button.addEventListener("click", () => {
          if (context !== this.visibleContext) return;
          try { context.assertCurrent?.(); } catch { this.clearStaleResult(); return; }
          this.renderSources(context, result, page + offset);
          this.sourcesEl?.querySelector<HTMLButtonElement>(".ai-rag-source")?.focus();
        });
      }
    }
    for (const source of ordered.slice(page * pageSize, (page + 1) * pageSize)) {
      const card = this.sourcesEl.createEl("button", {
        cls: "ai-rag-source",
        attr: {
          type: "button",
          "aria-label": tr("Открыть заметку {path}", { path: source.path }),
        },
      });
      card.createDiv({
        cls: "ai-rag-source-title",
        text: `[${source.id}] ${source.path}`,
      });
      const breadcrumb = semanticBreadcrumb(source.headingPath);
      if (breadcrumb) {
        card.createDiv({ cls: "ai-rag-source-heading", text: breadcrumb });
      }
      card.createDiv({
        cls: "ai-rag-source-range",
        text: tr("Строки {start}–{end}", {
          start: source.source.startLine + 1,
          end: source.source.endLine + 1,
        }),
      });
      const snippet = sourceSnippet(source.text);
      if (snippet) {
        card.createDiv({ cls: "ai-rag-source-snippet", text: snippet });
      }
      card.addEventListener("click", () => {
        void this.visit(context, source);
      });
    }
    // The :empty list is display:none and browsers ignore scrollTop then.
    this.sourcesEl.scrollTop = 0;
  }

  private async visit(context: RagContext, source: RagSource): Promise<void> {
    if (context !== this.visibleContext) return;
    const navigation = ++this.navigation;
    const current = () => navigation === this.navigation && context === this.visibleContext;
    try {
      context.assertCurrent?.();
      await context.revalidate?.();
      if (!current()) return;
      context.assertCurrent?.();
      await openRagSource(this.app, source, current);
      if (current()) this.questionEl?.focus();
    } catch {
      if (current()) this.clearStaleResult();
    }
  }

  private isCurrent(request: number): boolean {
    return this.openState && request === this.requestGeneration;
  }

  private setBusy(value: boolean): void {
    if (this.modeEl) this.modeEl.disabled = value;
    if (this.deeperEl) this.deeperEl.disabled = value;
    if (this.questionEl) this.questionEl.disabled = value;
    if (this.askButton) this.askButton.disabled = value;
    this.setGenerationActive(false);
  }

  private setGenerationActive(value: boolean): void {
    if (this.cancelButton) {
      this.cancelButton.disabled = !value;
    }
  }

  private setStatus(
    text: string,
    kind: "loading" | "empty" | "error" | "ready",
  ): void {
    if (!this.statusEl) return;
    this.statusEl.setText(text);
    this.statusEl.setAttribute("data-state", kind);
  }
}

export { sourceSnippet };
