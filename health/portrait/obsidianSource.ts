import { instructionPath, observeInstructionScope } from "../../utils/knowledgeScope";
import { getAllTags, MarkdownView, TFile, type App, type EventRef, type TAbstractFile } from "obsidian";
import { isVaultPath } from "../domain/validation";
import { defaultLocalVaultScope } from "../analyzers/local/localVaultSource";
import { confirmedText, type PortraitFile, type PortraitOptions, type PortraitSource, type Occurrence } from "./portraitScan";

export class ObsidianPortraitSource implements PortraitSource {
  private readonly stopScope:()=>void;
  private templateFolder = "";
  private versions = new WeakMap<object, number>();
  private readonly refs: EventRef[];
  private metadata: EventRef;
  constructor(
    private app: App,
    changed: () => void,
    private registry: () => string | null | undefined
  ) {
    const invalidate = (file: TAbstractFile) => {
      if (file instanceof TFile && file.extension.toLowerCase() !== "md") return;
      this.versions.set(file, (this.versions.get(file) ?? 0) + 1);
      changed();
    };
    const vault = app.vault;
    this.stopScope=observeInstructionScope(vault,changed);
    this.refs = [
      vault.on("create", invalidate),
      vault.on("modify", invalidate),
      vault.on("delete", invalidate),
      vault.on("rename", invalidate)
    ];
    this.metadata = app.metadataCache.on("changed", () => changed());
  }
  private revision(file: TFile): string {
    return [file.stat.mtime, file.stat.size, this.versions.get(file) ?? 0].join("/");
  }
  async prepare() {
    const { adapter, configDir } = this.app.vault;
    const path = configDir + "/templates.json";
    const config: unknown = (await adapter.exists(path)) ? JSON.parse(await adapter.read(path)) : null;
    this.templateFolder =
      config && typeof config === "object" && "folder" in config && isVaultPath(config.folder) ? config.folder : "";
  }
  *inventory(options: PortraitOptions): Iterable<PortraitFile> {
    const { vault, metadataCache } = this.app,
      scope = defaultLocalVaultScope(vault.configDir);
    const registry = this.registry();
    const excluded = options.exclude
      .split("\n")
      .map((path) => path.trim().replace(/\/+$/u, ""))
      .filter(Boolean);
    for (const file of vault.getMarkdownFiles().sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
      const path = file.path;
      if (instructionPath(vault,path)) continue;
      if (options.folder && !path.startsWith(options.folder + "/")) continue;
      const cache = metadataCache.getFileCache(file),
        fm = cache?.frontmatter;
      const service: unknown = fm?.["veynrel-service"],
        type: unknown = fm?.type;
      const ignored =
        (this.templateFolder !== "" && path.startsWith(this.templateFolder + "/")) ||
        path === registry ||
        !isVaultPath(path) ||
        !scope.includes(path) ||
        path.split("/").some((s) => s.startsWith(".") || s === "node_modules") ||
        path.toLowerCase().startsWith("templates/") ||
        excluded.some((p) => path === p || path.startsWith(p + "/")) ||
        (typeof service === "string" && ["prompt", "instructions", "organization-registry"].includes(service)) ||
        (typeof type === "string" && ["audit-dashboard", "deep-audit-report"].includes(type));
      yield {
        path,
        identity: file,
        revision: this.revision(file),
        bytes: file.stat.size,
        issue: ignored ? "excluded" : !cache ? "metadata" : undefined,
        vocabulary: fm?.["veynrel-recall"] === "vocabulary",
        tags: cache ? Array.from(new Set((getAllTags(cache) ?? []).map((t) => t.slice(1).toLowerCase().normalize("NFC")))) : []
      };
    }
  }
  current(file: PortraitFile): boolean {
    const current = this.app.vault.getFileByPath(file.path);
    return current !== null && current === file.identity && this.revision(current) === file.revision;
  }
  read(file: PortraitFile): Promise<string> {
    if (!(file.identity instanceof TFile) || !this.current(file)) throw new Error("Source changed");
    return this.app.vault.read(file.identity);
  }
  async open(hit: Occurrence, active: () => boolean): Promise<boolean> {
    const text = await confirmedText(this, hit.entry);
    if (text === undefined || !active()) return false;
    const file = hit.entry.file;
    if (!(file.identity instanceof TFile)) return false;
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.openFile(file.identity, { state: { mode: "source" } });
    if (!active() || !this.current(file) || !(leaf.view instanceof MarkdownView) || leaf.view.file !== file.identity)
      return false;
    const editor = leaf.view.editor,
      saved = text.replace(/\r\n?/gu, "\n");
    if (editor.getValue() !== saved) return false;
    const lineStart = Math.max(text.lastIndexOf("\r", hit.start - 1), text.lastIndexOf("\n", hit.start - 1)) + 1;
    const from = { line: hit.line, ch: hit.start - lineStart },
      to = { line: hit.line, ch: hit.end - lineStart };
    if (editor.getRange(from, to) !== text.slice(hit.start, hit.end)) return false;
    editor.setSelection(from, to);
    editor.scrollIntoView({ from, to }, true);
    return true;
  }
  dispose() {
    this.stopScope();
    this.refs.forEach((ref) => this.app.vault.offref(ref));
    this.app.metadataCache.offref(this.metadata);
  }
}
