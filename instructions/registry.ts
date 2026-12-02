import { languageModelSettingsSnapshot } from "../deep/product/languageModelSettingsPort";
import { setInstructionScope } from "../utils/knowledgeScope";
export { instructionPath } from "../utils/knowledgeScope";
import type { App, Plugin, TFile } from "obsidian";
import { currentLanguage } from "../i18n";
import type { AIHubSettings } from "../settings";
import {
  label,
  systemWith,
  semanticText,
  workflowIds,
  type Workflow,
} from "./catalog";
import {
  decodeFile,
  MAX_FILE_BYTES,
  makeDocument,
  readDocument,
  safeFolder,
  validateLocation,
  validateText,
} from "./files";

export type Binding =
  | { kind: "local"; text: string }
  | { kind: "file"; path: string; folder: string };
export interface InstructionSettings {
  recallSemantic?: boolean;
  folders: string[];
  bindings: Partial<Record<Workflow, Binding>>;
}
type Transaction = (
  edit: (settings: AIHubSettings) => void,
  guard: () => void,
) => Promise<void>;
const owners = new WeakMap<object, PromptRegistry>();
export function registryFor(
  app: { vault?: object } | undefined,
): PromptRegistry | undefined {
  return app?.vault && owners.get(app.vault);
}

const stale = () =>
  Error(
    label(
      "Инструкция изменилась. Подготовьте действие заново.",
      "Instruction changed. Prepare the action again.",
    ),
  );
const absent = () =>
  Error(
    label("Файл инструкции недоступен.", "Instruction file is unavailable."),
  );
function state(s: AIHubSettings): InstructionSettings {
  const value = s.workflowInstructions;
  if (value === undefined) return { folders: [], bindings: {} };
  if (
    !value ||
    !Array.isArray(value.folders) ||
    !value.bindings ||
    typeof value.bindings !== "object" ||
    Array.isArray(value.bindings)
  )
    throw Error(
      label(
        "Повреждены настройки инструкций.",
        "Invalid instruction settings.",
      ),
    );
  return value;
}
export class PromptRegistry {
  private epochs = new Map<Workflow, number>();
  private listeners = new Set<(id: Workflow) => void>();
  private moved = new WeakSet<object>();
  private modelRevision = 0;
  private modelStamp = "";
  private fileStamps = new Map<Workflow, string>();
  private disposed = false;
  constructor(
    readonly app: App,
    private settings: () => AIHubSettings,
    private transaction: Transaction,
    plugin: Plugin,
  ) {
    this.modelStamp = JSON.stringify(
      languageModelSettingsSnapshot(this.settings()),
    );
    owners.set(app.vault, this);
    plugin.register(
      setInstructionScope(app.vault, (path) => this.excludes(path)),
    );
    const vault = app.vault;
    const event = (file: { path: string }, old?: string, stamp?: string) => {
      if (old && this.excludes(old)) this.moved.add(file);
      for (const id of workflowIds) {
        const b = this.binding(id);
        if (
          b?.kind === "file" &&
          (b.path === file.path ||
            b.path === old ||
            (old && b.path.startsWith(old + "/")))
        ) {
          if (stamp && this.fileStamps.get(id) === stamp) continue;
          this.fileStamps.set(id, stamp ?? "");
          if (old) this.moved.add(file);
          this.bump(id);
        }
      }
    };
    plugin.registerEvent(
      vault.on("modify", (f) =>
        event(
          f,
          undefined,
          "stat" in f ? JSON.stringify((f as TFile).stat) : undefined,
        ),
      ),
    );
    plugin.registerEvent(vault.on("rename", (f, p) => event(f, p)));
    plugin.registerEvent(vault.on("delete", (f) => event(f)));
    plugin.registerEvent(vault.on("create", (f) => event(f)));
    plugin.registerEvent(
      app.workspace.on("editor-change", (_e, info) => {
        if (info.file) event(info.file);
      }),
    );
    plugin.register(() => {
      this.disposed = true;
      owners.delete(vault);
      for (const id of workflowIds) this.bump(id);
      this.listeners.clear();
    });
  }
  modelChanged() {
    const next = JSON.stringify(languageModelSettingsSnapshot(this.settings()));
    if (next !== this.modelStamp) {
      this.modelStamp = next;
      this.modelRevision++;
    }
  }
  subscribe(fn: (id: Workflow) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private bump(id: Workflow) {
    this.epochs.set(id, (this.epochs.get(id) ?? 0) + 1);
    for (const listener of this.listeners) listener(id);
  }
  binding(id: Workflow): Binding | undefined {
    const s = this.settings(),
      configured = state(s).bindings[id];
    if (configured !== undefined) return configured;
    return id === "recall" && s.recallPrompt !== undefined
      ? { kind: "local", text: s.recallPrompt }
      : undefined;
  }
  excludes(path: string): boolean {
    const s = state(this.settings());
    return (
      s.folders.some(
        (folder) =>
          safeFolder(folder, this.app.vault.configDir) &&
          (path === folder || path.startsWith(folder + "/")),
      ) ||
      (!!this.app.vault.getAbstractFileByPath?.(path) &&
        this.moved.has(this.app.vault.getAbstractFileByPath(path)!))
    );
  }
  private clean(file: TFile, saved: string): boolean {
    return this.app.workspace.getLeavesOfType("markdown").every((leaf) => {
      const view = leaf.view as unknown as {
        file?: TFile;
        editor?: { getValue(): string };
        getMode?(): string;
      };
      return (
        view.file !== file ||
        view.getMode?.() !== "source" ||
        view.editor?.getValue().replace(/\r\n/gu, "\n") ===
          saved.replace(/\r\n/gu, "\n")
      );
    });
  }
  private async read(
    id: Workflow,
    b: Extract<Binding, { kind: "file" }>,
  ): Promise<string> {
    validateLocation(b.path, b.folder, this.app.vault.configDir);
    const vault = this.app.vault,
      file = vault.getFileByPath(b.path);
    if (!file) throw absent();
    const mtime = file.stat.mtime,
      size = file.stat.size;
    if (size > MAX_FILE_BYTES)
      throw Error(
        label("Файл слишком большой.", "File exceeds the size limit."),
      );
    const saved = decodeFile(await vault.readBinary(file));
    if (
      file !== vault.getFileByPath(b.path) ||
      file.stat.mtime !== mtime ||
      file.stat.size !== size
    )
      throw stale();
    if (!this.clean(file, saved))
      throw Error(
        label(
          "Сохраните изменения в редакторе Markdown.",
          "Save the open Markdown editor first.",
        ),
      );
    return readDocument(saved, id);
  }
  /** Capture the revision synchronously, including while a consent dialog is opening. */
  ticket(id: Workflow, execution = true) {
    const model = this.modelRevision,
      signature = execution
        ? JSON.stringify(languageModelSettingsSnapshot(this.settings()))
        : undefined;
    const revision = this.epochs.get(id) ?? 0,
      lang = currentLanguage(),
      binding = this.binding(id),
      stamp = JSON.stringify(binding);
    const current = () =>
      !this.disposed &&
      (!execution ||
        (model === this.modelRevision &&
          signature ===
            JSON.stringify(languageModelSettingsSnapshot(this.settings())))) &&
      (this.epochs.get(id) ?? 0) === revision &&
      currentLanguage() === lang &&
      JSON.stringify(this.binding(id)) === stamp;
    const assert = () => {
      if (!current()) throw stale();
    };
    const resolve = async () => {
      assert();
      if (binding === undefined) return undefined;
      if (binding?.kind === "local") {
        validateText(binding.text);
        return binding.text;
      }
      if (binding?.kind !== "file")
        throw Error(
          label(
            "Неизвестный источник инструкции.",
            "Unknown instruction source.",
          ),
        );
      const text = await this.read(id, binding);
      assert();
      return text;
    };
    return {
      id,
      binding,
      revision,
      current,
      assert,
      resolve,
      legacyRecall: id === "recall" && this.legacyRecall(),
      system: (system: string, text?: string) => systemWith(id, system, text),
    };
  }
  legacyRecall() {
    return (
      this.binding("recall")?.kind === "local" &&
      !state(this.settings()).recallSemantic
    );
  }
  async set(
    ticket: PromptTicket,
    binding?: Binding,
    semanticRecall = true,
  ): Promise<void> {
    ticket.assert();
    if (binding?.kind === "local") validateText(binding.text);
    if (binding?.kind === "file") {
      await this.read(ticket.id, binding);
      await this.checkFolder(binding.folder);
      ticket.assert();
    }
    if (JSON.stringify(ticket.binding) === JSON.stringify(binding)) return;
    await this.transaction((s) => {
      ticket.assert();
      const prev = state(s),
        bindings = { ...prev.bindings },
        folders = [...prev.folders];
      delete bindings[ticket.id];
      if (ticket.id === "recall") delete s.recallPrompt;
      if (binding?.kind === "local" && ticket.id === "recall")
        s.recallPrompt = binding.text;
      else if (binding) bindings[ticket.id] = { ...binding };
      if (binding?.kind === "file" && !folders.includes(binding.folder))
        folders.push(binding.folder);
      s.workflowInstructions = { ...prev, bindings, folders };
      if (ticket.id === "recall") {
        if (semanticRecall && binding?.kind === "local")
          s.workflowInstructions.recallSemantic = true;
        else delete s.workflowInstructions.recallSemantic;
      }
    }, ticket.assert);
    this.bump(ticket.id);
  }
  private async checkFolder(folder: string) {
    if (!safeFolder(folder, this.app.vault.configDir)) throw absent();
    if (state(this.settings()).folders.includes(folder)) return;
    const existing = this.app.vault.getAbstractFileByPath(folder);
    if (existing && !("children" in existing)) throw absent();
    if (!existing) return;
    const children = (existing as import("obsidian").TFolder).children;
    for (const child of children) {
      const file = this.app.vault.getFileByPath(child.path);
      if (
        !file ||
        file.stat.size > MAX_FILE_BYTES ||
        file.extension.toLowerCase() !== "md"
      )
        throw Error(
          label("Папка содержит другие файлы.", "Folder contains other files."),
        );
      const saved = decodeFile(await this.app.vault.readBinary(file));
      if (
        !workflowIds.some((id) => {
          try {
            readDocument(saved, id);
            return true;
          } catch {
            return false;
          }
        })
      )
        throw Error(
          label(
            "Выберите папку без обычных заметок.",
            "Choose a folder without ordinary notes.",
          ),
        );
    }
  }
  async create(
    ticket: PromptTicket,
    folder: string,
    path: string,
    text: string,
  ) {
    ticket.assert();
    validateLocation(path, folder, this.app.vault.configDir);
    const content = makeDocument(ticket.id, text);
    await this.checkFolder(folder);
    ticket.assert();
    const vault = this.app.vault;
    if (vault.getAbstractFileByPath(path))
      throw Error(label("Файл уже существует.", "File already exists."));
    if (!vault.getAbstractFileByPath(folder)) await vault.createFolder(folder);
    ticket.assert();
    await vault.create(path, content);
    await this.set(ticket, { kind: "file", path, folder });
  }
}
export type PromptTicket = ReturnType<PromptRegistry["ticket"]>;
export const activeText = async (ticket: PromptTicket) =>
  (await ticket.resolve()) ?? semanticText(ticket.id);
