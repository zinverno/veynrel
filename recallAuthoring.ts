import { advicePrompt, checkedPairVote, type PairInput } from "./recall/pairAdvice";
import { cloudConnection, PairBilling } from "./recallPairCloud";
import { openRecallPortability } from "./recallPortabilityModal";
import { editRecallInsertion, reviewRecallInsertion } from "./recallInsertPreview";
import { protectedMarkdownContent } from "./utils/protectedMarkdown";
import { t } from "./i18n";
import { registryFor, instructionPath, type PromptTicket } from "./instructions/registry";
import { sourceLabel, systemWith } from "./instructions/catalog";
import { insertRecallInEditor } from "./recallEditor";
import { manualInsertion, DEFAULT_GENERATION_OPTIONS, MAX_FLASHCARD_INPUT_LENGTH, RecallGenerationError, generateRecall as generateCards } from "./recall/authoring";
import type { RecallGenerationOptions } from "./recall/authoring";
import { pairInstruction, pairMaterial } from "./recall/pairs";
import { isStudyTag } from "./recall/domain/topics";
import { MarkdownView, TFile } from "obsidian";
import type { App } from "obsidian";
import { PROVIDER_PROFILES } from "./constants";
import { validateLanguageModelSettings } from "./deep/product/validateLanguageModelSettings";
import { sameLanguageModelConnection } from "./deep/product/languageModelSettingsPort";
import type { LanguageModelSettingsPort, LanguageModelSettingsSnapshot } from "./deep/product/languageModelSettingsPort";
import { NoteWriteConflictError, replaceNoteIfUnchanged } from "./noteWrites";
import { MAX_NOTE_LENGTH } from "./recall/domain/card";
import { isRecallSourcePath } from "./recall/source/obsidianRecallSource";
import type { RecallProductPort } from "./recall/product/types";
import type { RecallAuthoringPort, RecallAuthoringResult, RecallAuthoringSnapshot } from "./recall/product/recallAuthoringPort";

/** UTF-16 characters sent by the authoritative producer, including legacy/batch calls. */
export { MAX_FLASHCARD_INPUT_LENGTH } from "./recall/authoring";

export function resolveFlashcardNote(app: App, path: unknown): TFile | undefined {
  if (!isRecallSourcePath(path, app.vault.configDir) || instructionPath(app.vault,path)) return undefined;
  const file = app.vault.getFileByPath(path);
  return file instanceof TFile && file.path === path && file.extension.toLowerCase() === "md" ? file : undefined;
}

export interface RecallSourceHandoff {
  readonly file: TFile; readonly path: string; readonly view: MarkdownView; readonly selection: string;
  current(): boolean;
}

/** Host bridge only. Generation is injected from the existing plugin producer. */
export class RecallAuthoringAdapter implements RecallAuthoringPort {
  private optionsPath?: string;
  private options = { ...DEFAULT_GENERATION_OPTIONS };
  private state: RecallAuthoringSnapshot["state"] = "idle";
  private result?: RecallAuthoringResult;
  private confirmation?: { prompt?: PromptTicket; file: TFile; path: string; view?: MarkdownView; settings: LanguageModelSettingsSnapshot };
  private operationPath?: string;
  private captured?: RecallSourceHandoff;
  private disposed = false;
  private preview?: AbortController;
  private readonly listeners = new Set<(cause?: "workspace") => void>();
  private readonly cleanup: (() => void)[];

  constructor(private readonly app: App, private readonly settings: LanguageModelSettingsPort,
    private readonly recall: RecallProductPort,
    private readonly build: (content: string, settings: LanguageModelSettingsSnapshot, options?: RecallGenerationOptions, prompt?: string) => Promise<{ newContent: string; cardCount: number; drafts?: import("./recall/authoring").RecallDraft[] }>,
    private readonly prompts?: { get(): string; save(prompt?: string): Promise<void> },
    private readonly review = editRecallInsertion,
    private readonly classify?: (settings: LanguageModelSettingsSnapshot, system:string, user:string, signal:AbortSignal) => Promise<string>) {
    this.cleanup = [settings.subscribe(() => {
      if (!this.captured || this.confirmation && !this.captured.current()) this.cancelConfirmation();
      this.notify();
    })];
    const changed = () => {
      if (this.confirmation && !this.captured && this.currentNote() !== this.confirmation.file) this.cancelConfirmation();
      this.notify("workspace");
    };
    const refs = [app.workspace.on("active-leaf-change", changed), app.workspace.on("file-open", changed), app.workspace.on("layout-change", changed)];
    this.cleanup.push(() => refs.forEach((ref) => app.workspace.offref(ref)));
  }

  private get busy(): boolean { return this.state === "generating" || this.state === "reviewing" || this.state === "ingesting"; }

  private configured(): boolean {
    try {
      const settings = this.settings.get();
      return Object.prototype.hasOwnProperty.call(PROVIDER_PROFILES, settings.provider) && validateLanguageModelSettings(settings) === null;
    } catch { return false; }
  }

  private resolve(path: unknown): TFile | undefined {
    return resolveFlashcardNote(this.app, path);
  }

  private currentNote(): TFile | undefined {
    // Obsidian supplies the current/recent file. It must still be open in a Markdown view;
    // never retain our own last-note cache or choose an arbitrary open note.
    const file = this.app.workspace.getActiveFile();
    return file && this.resolve(file.path) === file && this.app.workspace.getLeavesOfType("markdown").some((leaf) =>
      leaf.view instanceof MarkdownView && leaf.view.file === file) ? file : undefined;
  }

  getSnapshot(): RecallAuthoringSnapshot {
    const provider = this.confirmation?.settings.provider ?? this.settings.get().provider;
    const sourcePath = this.captured?.path ?? this.confirmation?.path ?? (this.busy ? this.operationPath : this.currentNote()?.path);
    // A completed result belongs to its source, including when the user switched notes while it was pending.
    const result = sourcePath === this.operationPath ? this.result : undefined;
    return { state: this.result && !result ? "idle" : this.state, configured: this.configured(), sourcePath,
      instructionSource: this.confirmation?.prompt ? sourceLabel(this.confirmation.prompt.binding) : undefined,
      local: provider === "ollama", providerLabel: PROVIDER_PROFILES[provider]?.label ?? "",
      inputLimit: MAX_FLASHCARD_INPUT_LENGTH, options: { ...this.options }, prompt: this.prompts?.get(),
      tags: this.state === "confirming" ? this.recall.getSnapshot().facets?.tags : undefined,
      selectionLength: this.captured ? this.captured.selection.length : this.currentEditor()?.editor?.getSelection().length ?? 0,
      result: result ? { ...result } : undefined };
  }

  private closePortability?: () => void;
  openPortability(mode?: "anki") {
    if (this.disposed || this.busy) return;
    this.closePortability?.();
    this.closePortability = openRecallPortability(this.app,this.recall,mode);
  }

  private readonly pairBilling=new PairBilling();

  reconcilePair(signal:AbortSignal) {
    if(this.disposed || signal.aborted)throw Error();
    return this.pairBilling.reconcile({...this.settings.get()},signal);
  }

  preparePair(ids:readonly string[], cloud=false) {
    const settings = { ...this.settings.get() }, classify = this.classify;
    if ((cloud ? !cloudConnection(settings) : !classify || settings.provider !== "ollama" || settings.apiKey ||
        !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/v1$/u.test(settings.baseUrl) ||
        !/^[a-z0-9._:-]{1,120}$/iu.test(settings.model) || /cloud/iu.test(settings.model)) ||
        !this.recall.verifyStudy || this.disposed || this.busy) return;
    const library = this.recall.library?.();
    const cards = ids.flatMap(id=>library?.filter(c=>c.id===id) ?? []);
    if (cards.length!==2 || ids.length!==2 || cards[0].id===cards[1].id) return;
    const sources=cards.map(c=>resolveFlashcardNote(this.app,c.path));
    if (sources.some(f=>!f)) return;
    const material=pairMaterial(cards);
    const quote=cloud ? this.pairBilling.prepare(settings,material) : undefined;
    if (cloud && !quote) return;
    let used=false;
    const verify = async (signal:AbortSignal) => {
      const current = () => !this.disposed && !signal.aborted && !this.busy &&
        sameLanguageModelConnection(settings,this.settings.get());
      if (!current()) throw Error();
      const stamps = sources.map(f=>[f!.stat.mtime,f!.stat.size]);
      for (const [i,c] of cards.entries()) {
        const file=sources[i]!;
        await this.recall.verifyStudy!(c.id,signal);
        if (file.stat.size>MAX_NOTE_LENGTH || resolveFlashcardNote(this.app,c.path)!==file) throw Error();
        const text=await this.app.vault.read(file);
        if (protectedMarkdownContent(text) || this.app.workspace.getLeavesOfType("markdown").some(({view})=>
          view instanceof MarkdownView && view.file===file && view.editor?.getValue()!==text)) throw Error();
      }
      const now=this.recall.library?.();
      if (!current() || cards.some((c,i)=>{
        const file=sources[i]!, active=now?.find(x=>x.id===c.id);
        return active?.fingerprint!==c.fingerprint || active.path!==c.path ||
          resolveFlashcardNote(this.app,c.path)!==file || file.stat.mtime!==stamps[i][0] || file.stat.size!==stamps[i][1];
      })) throw Error();
    };
    return {
      destination: settings.baseUrl+" · "+settings.model, instruction:cloud ? advicePrompt : pairInstruction, material,
      reserve:quote?.reserve,
      confirm: async (signal:AbortSignal,approved=0,onCost?:(cost:number)=>void,onQuotes?:(quotes:string[])=>void) => {
        if (used) throw Error();
        used=true;
        await verify(signal);
        if(quote) {
          const data=await quote.send(signal,approved,()=>verify(signal));
          onCost?.(data.cost);
          await verify(signal);
          if(!data.advice)throw Error();
          onQuotes?.(data.advice.quotes);
          return data.advice.kind;
        }
        const raw=await classify!(settings,pairInstruction,material,signal);
        await verify(signal);
        return checkedPairVote(raw,JSON.parse(material) as PairInput[]);
      },
    };
  }

  private currentEditor(file = this.currentNote()): MarkdownView | undefined {
    if (!file) return undefined;
    const views = this.app.workspace.getLeavesOfType("markdown").map(leaf => leaf.view)
      .filter((view): view is MarkdownView => view instanceof MarkdownView && view.file === file);
    const active = this.app.workspace.activeEditor?.editor;
    return views.find(view => active && view.editor === active) ?? (views.length === 1 ? views[0] : undefined);
  }

  configure(options: Partial<RecallGenerationOptions>): void { if (!this.busy) this.options = { ...this.options, ...options }; }
  async savePrompt(prompt?: string): Promise<void> { if (this.busy) return; await this.prompts?.save(prompt); }

  ownsCapturedSource(source: RecallSourceHandoff): boolean { return this.captured === source; }

  requestCapturedGeneration(source: RecallSourceHandoff): void {
    if (this.disposed || this.busy || !source.current()) return;
    this.captured = source; this.prepareGeneration();
  }

  currentSourcePath(): string | undefined {
    if (!this.busy && !this.confirmation && !this.disposed) return this.captured?.path ?? this.currentNote()?.path;
  }

  async addManual(path: string, line: string): Promise<void> {
    const file = this.captured?.file ?? this.currentNote();
    if (!file || file.path !== path || this.confirmation || this.busy) return;
    await this.generateForNote(file, this.captured?.view, undefined, this.captured, undefined, line);
  }

  requestGeneration(): void { this.captured = undefined; this.prepareGeneration(); }

  private prepareGeneration(): void {
    if (this.disposed || this.busy || this.recall.getSnapshot().session) return;
    const file = this.captured?.file ?? this.currentNote();
    if (!this.configured() || !file) return;
    const tags = this.app.metadataCache?.getFileCache(file)?.frontmatter?.tags as unknown;
    const contextTags = Array.isArray(tags) ? tags : typeof tags === "string" ? tags.split(/[ ,]+/u) : [];
    this.optionsPath = file.path;
    this.options = { ...DEFAULT_GENERATION_OPTIONS, tag: contextTags.find(isStudyTag) ?? "" };
    this.confirmation = { prompt:registryFor(this.app)?.ticket("recall"), file, view: this.captured?.view ?? this.currentEditor(file), path: file.path, settings: { ...this.settings.get() } };
    this.state = "confirming"; this.result = undefined; this.notify();
  }

  cancelConfirmation(): void {
    this.preview?.abort();
    this.captured = undefined;
    if (this.state !== "confirming") return;
    this.confirmation = undefined; this.state = "idle"; this.notify();
  }

  async generate(): Promise<RecallAuthoringResult | undefined> {
    const consent = this.confirmation;
    if (this.disposed || this.state !== "confirming" || !consent) return;
    this.confirmation = undefined;
    this.operationPath = consent.path;
    if ((this.captured ? !this.captured.current() : this.currentNote() !== consent.file) || this.resolve(consent.path) !== consent.file) {
      return this.finish({ status: "error", reason: "source-unavailable" });
    }
    if (!sameLanguageModelConnection(consent.settings, this.settings.get())) return this.finish({ status: "error", reason: "unconfigured" });
    return this.generateForNote(consent.file, consent.view, undefined, this.captured, consent.prompt);
  }

  closedWriteGuard(file: TFile, ticket = registryFor(this.app)?.ticket("recall")): () => void {
    const path = file.path, settings = { ...this.settings.get() }, prompt = this.prompts?.get();
    return () => {
      if (this.disposed || ticket?.current() === false || this.resolve(path) !== file || this.hasOpenEditor(file) ||
          !sameLanguageModelConnection(settings, this.settings.get()) || this.prompts?.get() !== prompt) throw new NoteWriteConflictError();
    };
  }

  hasOpenEditor(file: TFile): boolean {
    return this.app.workspace.getLeavesOfType("markdown").some(leaf => leaf.view instanceof MarkdownView && leaf.view.file === file && leaf.view.editor);
  }

  /** Existing command/context actions already express generation intent. They share this exact write/ingest path. */
  async generateForNote(file: TFile, capturedView?: MarkdownView, promptOverride?: string, handoff?: RecallSourceHandoff, ticket=registryFor(this.app)?.ticket("recall"), manual?: string): Promise<RecallAuthoringResult | undefined> {
    if (this.disposed || this.busy) return;
    this.confirmation = undefined;
    this.operationPath = file.path;
    if (manual === undefined && !this.configured()) return this.finish({ status: "error", reason: "unconfigured" });
    const path = file.path;
    if (this.optionsPath !== path) { this.options = { ...DEFAULT_GENERATION_OPTIONS }; this.optionsPath = path; }
    if (this.resolve(path) !== file || !Number.isSafeInteger(file.stat.size) || file.stat.size < 0 || file.stat.size > MAX_NOTE_LENGTH) {
      return this.finish({ status: "error", reason: "source-unavailable" });
    }
    const settings = { ...this.settings.get() }, promptSnapshot = this.prompts?.get();
    let prompt = promptOverride ?? promptSnapshot;
    const views = this.app.workspace.getLeavesOfType("markdown").map(leaf => leaf.view)
      .filter((view): view is MarkdownView => view instanceof MarkdownView && view.file === file);
    const view = capturedView?.editor ? capturedView : this.currentEditor(file)?.editor ? this.currentEditor(file) : undefined;
    if ((!view && views.some(view => view.editor)) || (view && !views.includes(view))) return this.finish({ status: "error", reason: "conflict" });
    if (handoff && (!handoff.current() || handoff.file !== file || handoff.view !== view || handoff.path !== path)) return this.finish({ status: "error", reason: "conflict" });
    const capturedEditor = view?.editor;
    const selection = handoff ? handoff.selection : view?.editor.getSelection();
    const options = { ...this.options, ...(selection ? { selection } : {}) };
    this.state = "generating"; this.result = undefined; this.operationPath = path; this.notify();
    try {
      if (ticket && manual === undefined) {
        const text = await ticket.resolve();
        prompt = ticket.legacyRecall ? text : systemWith("recall", t("@flashcards_prompt"), text);
        ticket.assert();
      }
    } catch { return this.finish({ status: "error", reason: "generation-failed" }); }
    const {mtime, size} = file.stat;
    let content: string;
    try { content = await this.app.vault.read(file); }
    catch { return this.finish({ status: "error", reason: "source-unavailable" }); }
    if (this.disposed || this.resolve(path) !== file || file.stat.mtime !== mtime || file.stat.size !== size || content.length > MAX_NOTE_LENGTH || protectedMarkdownContent(content)) return this.finish({ status: "error", reason: "source-unavailable" });
    if (ticket?.current() === false || !sameLanguageModelConnection(settings, this.settings.get()) || this.prompts?.get() !== promptSnapshot)
      return this.finish({ status: "error", reason: "conflict" });
    const currentViews = this.app.workspace.getLeavesOfType("markdown").map(leaf => leaf.view)
      .filter((leaf): leaf is MarkdownView => leaf instanceof MarkdownView && leaf.file === file);
    if (view && !currentViews.includes(view)) return this.finish({ status: "error", reason: "conflict" });
    if (currentViews.some(view => view.editor && view.editor.getValue() !== content)) return this.finish({ status: "error", reason: "source-unsaved" });
    if (handoff && !handoff.current()) return this.finish({ status: "error", reason: "conflict" });
    let generated: { newContent: string; cardCount: number; drafts?: import("./recall/authoring").RecallDraft[] };
    try {
      generated = manual === undefined ? await this.build(content, settings, options, prompt) : await manualInsertion(path,content,manual); }
    catch (error) { return this.finish({ status: "error", reason: error instanceof RecallGenerationError ? error.reason : "generation-failed" }); }
    if (this.disposed) return this.finish({ status: "error", reason: "source-unavailable" });
    let editorInserted = false;
    try {
      const checkContext = () => {
        if (this.disposed || ticket?.current() === false || handoff && !handoff.current() ||
            !sameLanguageModelConnection(settings, this.settings.get()) || this.prompts?.get() !== promptSnapshot ||
            this.resolve(path) !== file || file.stat.mtime !== mtime || file.stat.size !== size) throw new NoteWriteConflictError();
        const open = this.app.workspace.getLeavesOfType("markdown").map(leaf => leaf.view)
          .filter((leaf): leaf is MarkdownView => leaf instanceof MarkdownView && leaf.file === file);
        if (view && !open.includes(view) || open.some(leaf => leaf.editor && (!view || leaf.editor.getValue() !== content))) throw new NoteWriteConflictError();
      };
      checkContext();
      this.preview = new AbortController();
      this.state = "reviewing"; this.notify();
      let approved: boolean;
      try {
        const reviewed = manual !== undefined ? await reviewRecallInsertion(this.app,path,content,generated.newContent,this.preview.signal) : await this.review(this.app, path, content, generated.newContent, this.preview.signal, generated.drafts, options.tag);
        approved = !!reviewed;
        if (typeof reviewed === "object") generated = reviewed;
      } finally {
        this.preview = undefined;
      }
      if (!approved) { this.state = "cancelled"; this.notify(); return; }
      checkContext();
      if (view?.editor !== capturedEditor) throw new NoteWriteConflictError();
      if (view?.getMode() === "preview") {
        // Reading mode saves its rendered data, not the hidden editor buffer.
        await view.setState({ ...view.getState(), mode: "source" }, { history: false });
      }
      const current = await this.app.vault.read(file);
      checkContext();
      if (current !== content) throw new NoteWriteConflictError();
      if (view) {
        insertRecallInEditor(view.editor, content, generated.newContent); editorInserted = true;
        await view.save();
        if (await this.app.vault.read(file) !== generated.newContent) throw new Error("Editor save did not persist questions.");
      } else await replaceNoteIfUnchanged(this.app.vault, file, path, content, generated.newContent, this.closedWriteGuard(file, ticket));
    }
    catch (error) { return this.finish(editorInserted
      ? { status: "partial", cardCount: generated.cardCount, reason: "editor-save-failed", needsRecovery: false }
      : { status: "error", reason: error instanceof NoteWriteConflictError ? "conflict" : "markdown-save-failed" }); }
    this.state = "ingesting"; this.notify();
    const updated = await this.ingestNote(path);
    return this.finish(updated === "updated" ? { status: "success", cardCount: generated.cardCount }
      : { status: "partial", cardCount: generated.cardCount, reason: "recall-update-failed", needsRecovery: updated === "blocked" });
  }

  /** Used once per successfully changed batch path after its Markdown writes. Never scans the vault. */
  async ingestNote(path: string): Promise<"updated" | "blocked" | "failed"> {
    if (this.disposed) return "blocked";
    try { return await this.recall.refreshNote(path); } catch { return "failed"; }
  }

  private finish(result: RecallAuthoringResult): RecallAuthoringResult {
    this.result = result; this.state = result.status === "error" ? "error" : "success";
    this.notify(); return { ...result };
  }
  subscribe(listener: (cause?: "workspace") => void): () => void { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  dispose(): void { this.disposed = true; this.closePortability?.(); this.preview?.abort(); this.confirmation = undefined; this.cleanup.forEach((cleanup) => cleanup()); this.listeners.clear(); }
  private notify(cause?: "workspace"): void { if (!this.disposed) for (const listener of [...this.listeners]) { try { listener(cause); } catch { /* Presentation cannot fail writes. */ } } }
}

/** Also protect programmatic generation before the domain parser strips frontmatter or selects a fragment. */
export async function generateRecall(...args: Parameters<typeof generateCards>) {
  if (protectedMarkdownContent(args[0])) throw new RecallGenerationError("insufficient-material");
  return generateCards(...args);
}

export { DEFAULT_GENERATION_OPTIONS } from "./recall/authoring";
export type { RecallGenerationOptions } from "./recall/authoring";
