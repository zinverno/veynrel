import { protectedMarkdownContent } from "./utils/protectedMarkdown";
import { instructionPath } from "./utils/knowledgeScope";
import { App, type FileView, Modal, TFile, TFolder, normalizePath, setIcon } from "obsidian";
import type { ClusterRecord } from "./noteIndex";
import type { AIHubSettings } from "./settings";
import { languageModelSettingsSnapshot } from "./deep/product/languageModelSettingsPort";
import { currentLanguage, t } from "./i18n";
import { validateSettings } from "./api";
import { digest } from "./batch/ledger";
import { pathKey, sanitizeFileName } from "./utils/noteNames";
import { validProposalPath } from "./companionSync/proposalTypes";
import { healthButton } from "./health/ui/renderHealthHome";

// Binding the digest to its path also protects a user copy of a generated map.
export async function sealMoc(path: string, text: string): Promise<string> {
  const hash = await digest(JSON.stringify([path, text]));
  return text + `<!-- veynrel-moc-v1 ${hash} -->\n`;
}

async function unchangedMoc(path: string, text: string): Promise<boolean> {
  const marker = /<!-- veynrel-moc-v1 [0-9a-f]{64} -->\n$/u.exec(text);
  return Boolean(marker && await sealMoc(path, text.slice(0, marker.index)) === text);
}

export function canWriteMoc(app: App, folder: TFolder, path: string, file?: TFile): boolean {
  const current = app.vault.getAbstractFileByPath(path) ?? undefined;
  if (instructionPath(app.vault, path) || current !== file) return false;
  if (app.vault.getAbstractFileByPath(folder.path) !== folder || !path.startsWith(folder.path + "/") ||
    folder.children.some(child => child !== file && pathKey(child.path) === pathKey(path))) return false;
  if (!file) return true;
  let open = false;
  // A leaf in Reading mode can also have a queued editor save.
  app.workspace.iterateAllLeaves(leaf => {
    const loaded = (leaf.view as Partial<FileView>).file;
    if (loaded === file || loaded?.path === path || leaf.getViewState().state?.file === path) open = true;
  });
  return !open;
}

export async function prepareMocs(app: App, clusters: ClusterRecord[], settings: AIHubSettings) {
  const candidates = clusters.map(cluster => ({ ...cluster, filePaths: [...(cluster.filePaths ?? [])] }));
  const files = new Map<string, { path: string; file: TFile | null; mtime?: number; size?: number }>();
  const excluded = new Set<string>();
  for (const path of new Set(candidates.flatMap(cluster => cluster.filePaths))) {
    if (instructionPath(app.vault, path)) { excluded.add(path); continue; }
    const file = app.vault.getFileByPath(path);
    files.set(path, { path, file, mtime: file?.stat?.mtime, size: file?.stat?.size });
    if (file && protectedMarkdownContent(await app.vault.read(file))) excluded.add(path);
  }
  const copied = candidates.filter(cluster => !cluster.filePaths.some(path => excluded.has(path)));
  const configuredFolder = settings.mocFolder.replace(/\/+$/, "") || "MOCs";
  const folder = normalizePath(configuredFolder);
  const model = languageModelSettingsSnapshot(settings);
  const requests = copied.filter(c => !(c.description ?? "").trim()).length;
  const language = currentLanguage();
  const validFolder = validProposalPath(`${configuredFolder}/MOC.md`, app.vault.configDir) && !instructionPath(app.vault, folder);
  const root = copied.length && validFolder ? app.vault.getAbstractFileByPath(folder) : null;
  let error = !validFolder ? t("@processing.destination-blocked") : root && !(root instanceof TFolder) ? t("@processing.folder-error") : requests ? validateSettings(model) : null;
  const occupied = new Map<string, TFile | null>();
  if (root instanceof TFolder) for (const child of root.children) {
    const key = pathKey(child.path);
    occupied.set(key, !occupied.has(key) && child instanceof TFile ? child : null);
  }
  const sources = copied.map(cluster => cluster.filePaths.map(path => files.get(path)!));
  if (sources.some(group => group.some(source => !source.file))) error = t("@processing.source-stale");
  const targets: { path: string; existing?: TFile; before?: string }[] = [];
  const observed: { path: string; before: string; marked: boolean }[] = [];
  for (const cluster of copied) {
    if (error) break;
    const base = sanitizeFileName(cluster.name?.trim()) || "MOC";
    for (let suffix = 1; ; suffix++) {
      const path = normalizePath(`${folder}/${base}${suffix === 1 ? "" : `-${suffix}`}.md`);
      const key = pathKey(path);
      if (instructionPath(app.vault, path)) { error = t("@processing.destination-blocked"); break; }
      if (!occupied.has(key)) {
        targets.push({path}); occupied.set(key, null); break;
      }
      const existing = occupied.get(key);
      if (!existing || existing.path !== path) continue;
      const before = await app.vault.read(existing);
      observed.push({ path, before, marked: app.metadataCache.getFileCache(existing)?.frontmatter?.type === "moc" });
      if (root instanceof TFolder && await unchangedMoc(path, before) && canWriteMoc(app, root, path, existing)) {
        targets.push({path, existing, before}); occupied.set(key, null); break;
      }
    }
  }
  return { clusters: copied, folder, model, requests, error, language, targets, sources, root: root instanceof TFolder ? root : null,
    signature: JSON.stringify({ clusters: copied, folder, model: requests ? model : undefined, language, exists: !!root,
      targets: targets.map(target => target.path), observed }) };
}
export type MocPreparation = Awaited<ReturnType<typeof prepareMocs>>;

export class MocPreparationModal extends Modal {
  private settled = false;
  constructor(app: App, private readonly prepared: MocPreparation, private readonly resolve: (result: "confirm" | "audit" | "cancel") => void) { super(app); }
  onOpen(): void {
    this.titleEl.setText(t("@processing.moc"));
    this.contentEl.addClass("veynrel-moc-confirmation");
    const p = this.prepared;
    if (!p.clusters.length) {
      this.contentEl.createEl("p", { text: t("@processing.no-clusters") });
    } else {
      const summary = this.contentEl.createDiv({ cls: "veynrel-moc-summary" });
      setIcon(summary.createSpan({ attr: { "aria-hidden": "true" } }), "network");
      summary.createEl("h3", { text: t("@processing.clusters", { n: p.clusters.length }) });
      const data = summary.createEl("dl");
      data.createEl("dt", { text: t("@processing.folder") }); data.createEl("dd", { text: p.folder });
      summary.createEl("p", { text: t("@processing.write-effect") });
      const list = summary.createEl("ul");
      for (const target of p.targets) list.createEl("li", {
        text: t(target.existing ? "@processing.update-target" : "@processing.create-target", { path: target.path }),
      });
      this.contentEl.createEl("p", { text: t(p.requests ? "@processing.requests" : "@processing.no-requests", { n: p.requests, provider: p.model.provider, model: p.model.model }) });
      if (p.requests) this.contentEl.createEl("p", { cls: "veynrel-moc-cost", text: t("@processing.cost") });
      if (p.error) this.contentEl.createEl("p", { attr: { role: "alert" }, text: p.error });
    }
    const buttons = this.contentEl.createDiv({ cls: "modal-button-container" });
    healthButton(buttons, t("Отмена"), () => this.finish("cancel"), "moc-cancel");
    if (!p.clusters.length) healthButton(buttons, t("@processing.audit-action"), () => this.finish("audit"), "moc-audit", false, true);
    else healthButton(buttons, t(p.requests ? "@processing.confirm-requests" : "@processing.confirm"), () => this.finish("confirm"), "moc-confirm", !!p.error, true);
  }
  onClose(): void { this.contentEl.empty(); if (!this.settled) { this.settled = true; this.resolve("cancel"); } }
  private finish(result: "confirm" | "audit" | "cancel"): void {
    if (this.settled || (result === "confirm" && this.prepared.error)) return;
    this.settled = true; this.resolve(result); this.close();
  }
}
