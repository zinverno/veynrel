import { RegistryJournal } from "./registryJournal";
import { ObsidianRegistry } from "./obsidianRegistry";
import type { OrganizationRegistry } from "./organizationRegistry";
import { LocalNoteJournal } from "./localNoteJournal";
import { ObsidianLocalNote } from "./obsidianLocalNote";
import type { LocalRules } from "./obsidianLocalNote";
import { StructuralArchiveJournal } from "./structuralArchiveJournal";
import { obsidianStructuralArchivePort } from "./obsidianStructuralArchive";
import { EmptyAtomJournal } from "./emptyAtomJournal";
import { obsidianEmptyAtomPort } from "./obsidianEmptyAtom";
import { MarkdownView } from "obsidian";
import type { App, FileView, View } from "obsidian";
import { readSavedNote } from "./savedNote";
import type { SavedNote } from "./savedNote";
import { readPlannerPair } from "./changePlannerSession";
import { buildChangePlan } from "./changePlan";
import { buildLocalLinkPlan } from "./localLinkPlan";
import { readLocalLinkPair } from "./readLocalLinkPair";
import { sameSavedNote } from "./savedNote";
import { OperationJournal, requireSafe, SafeApplyError } from "./operationJournal";
import { SafeApplyService } from "./safeApply";
import type { SafeApplyPort } from "./safeApply";
import { MultiFileJournal } from "./multiFileJournal";
import { obsidianMultiFilePort } from "./obsidianMultiFileApply";
import { MergeJournal } from "./mergeJournal";
import { obsidianMergePort } from "./obsidianMergeApply";
import { GroupJournal } from "./groupJournal";
import { obsidianGroupPort } from "./obsidianGroupApply";
import { BundleJournal } from "./bundleJournal";
import { obsidianBundlePort } from "./obsidianBundleApply";
import { ArchiveJournal } from "./archiveJournal";
import { obsidianArchivePort } from "./obsidianArchiveApply";

/** Only public APIs. No locks exist for pending editor saves: v1 requires affected views to be closed. */
export function guardSavedEditors(app: App, notes: readonly SavedNote[], isReadOnlyView?: (view: View) => boolean): void {
  app.workspace.iterateAllLeaves(leaf => {
    const state = leaf.getViewState();
    const path = state.state?.file;
    const loadedFile = (leaf.view as Partial<FileView>).file;
    const note = notes.find(item => item.path === path || loadedFile === item.file || loadedFile?.path === item.path);
    if (!note) return;
    if (isReadOnlyView?.(leaf.view)) return;
    // Inspect the public buffer, but even an equal buffer can have a queued save. Fail closed.
    requireSafe(leaf.view instanceof MarkdownView && leaf.view.getViewData() === note.content, "editor");
    requireSafe(false, "editor");
  });
}
export function obsidianSafeApplyPort(app: App, isReadOnlyView?: (view: View) => boolean, protectedPaths: () => readonly string[] = () => []): SafeApplyPort {
  const identity = (note: SavedNote) => {
    requireSafe(app.vault.getFileByPath(note.path) === note.file && note.file.path === note.path &&
      note.file.stat.mtime === note.modified && note.file.stat.size === note.bytes, "stale");
  };
  const guard = (note: SavedNote) => { identity(note); guardSavedEditors(app, [note], isReadOnlyView); };
  return {
    async checkLocalLink(plan) {
      const excluded = JSON.stringify(protectedPaths());
      const read = await readLocalLinkPair(app, [plan.sourcePath, plan.targetPath], protectedPaths());
      const rebuilt = buildLocalLinkPlan(read, 0, plan.selection, true);
      requireSafe(plan.origin === "user" && plan.operation === "add_link" &&
        sameSavedNote(plan.source, rebuilt.source) && sameSavedNote(plan.target, rebuilt.target) &&
        plan.sourceCreated === rebuilt.sourceCreated && plan.targetCreated === rebuilt.targetCreated &&
        plan.structure === rebuilt.structure && plan.before === rebuilt.before && plan.after === rebuilt.after &&
        JSON.stringify(plan.edit) === JSON.stringify(rebuilt.edit) && JSON.stringify(plan.affectedLinks) === JSON.stringify(rebuilt.affectedLinks), "stale");
      const check = () => {
        requireSafe(excluded === JSON.stringify(protectedPaths()), "stale");
        for (const note of read.pair) {
          identity(note);
          requireSafe(note.file.stat.ctime === note.created && JSON.stringify(app.metadataCache.getFileCache(note.file)) === JSON.stringify(note.cache), "stale");
        }
        requireSafe(app.metadataCache.getFirstLinkpathDest(plan.targetPath.slice(0, -3), plan.sourcePath) === plan.target.file, "stale");
        guardSavedEditors(app, read.pair, isReadOnlyView);
      };
      check(); return check;
    },
    async check(plan, analysis) {
      const read = await readPlannerPair(app, [analysis.pair[0].path, analysis.pair[1].path]);
      const side = plan.sourcePath === read.pair[0].path ? 0 : 1;
      const rebuilt = buildChangePlan(analysis, read.pair, { operation: plan.operation, source: side, selection: plan.selection, confirmed: true }, read.linktexts[side === 0 ? 1 : 0]);
      requireSafe(rebuilt.before === plan.before && rebuilt.after === plan.after && rebuilt.source.file === plan.source.file && rebuilt.target.file === plan.target.file &&
        JSON.stringify(rebuilt.edit) === JSON.stringify(plan.edit) && JSON.stringify(rebuilt.affectedLinks) === JSON.stringify(plan.affectedLinks), "stale");
      const check = () => {
        for (const note of read.pair) {
          identity(note);
          requireSafe(JSON.stringify(app.metadataCache.getFileCache(note.file)) === JSON.stringify(note.cache), "stale");
        }
        requireSafe(app.metadataCache.getFirstLinkpathDest(plan.targetPath.slice(0, -3), plan.sourcePath) === plan.target.file, "stale");
        guardSavedEditors(app, read.pair, isReadOnlyView);
      };
      check(); return check;
    },
    async readRegistry(path) { const result = await readSavedNote(app,path,"registry"); return result.state === "ready" ? result : null; },
    async read(path) { const result = await readSavedNote(app, path); return result.state === "ready" ? result : null; },
    guard,
    async process(note, before, after, check) {
      guard(note);
      await app.vault.process(note.file, current => {
        check(); guard(note); requireSafe(current === before, "conflict"); return after;
      });
    },
  };
}
export function createSafeApplyService(app: App, pluginId: string, protectedPaths: () => readonly string[] = () => [], rules: () => LocalRules = () => ({ profile: null, registryPath: null }), registry?: () => OrganizationRegistry): SafeApplyService {
  const port = obsidianSafeApplyPort(app, undefined, protectedPaths);
  return new SafeApplyService(new OperationJournal(app.vault.adapter, app.vault.configDir, pluginId), port, {
    journal: new MultiFileJournal(app.vault.adapter, app.vault.configDir, pluginId), port: obsidianMultiFilePort(app, port),
  }, {
    journal: new MergeJournal(app.vault.adapter, app.vault.configDir, pluginId), port: obsidianMergePort(app, port),
  }, {
    journal: new ArchiveJournal(app.vault.adapter, app.vault.configDir, pluginId), port: obsidianArchivePort(app, port),
  }, {
    journal: new BundleJournal(app.vault.adapter, app.vault.configDir, pluginId), port: obsidianBundlePort(app, port),
  }, {
    journal: new GroupJournal(app.vault.adapter, app.vault.configDir, pluginId), port: obsidianGroupPort(app, port),
  }, {
    journal: new EmptyAtomJournal(app.vault.adapter, app.vault.configDir, pluginId), port: obsidianEmptyAtomPort(app, port),
  }, {
    journal: new StructuralArchiveJournal(app.vault.adapter, app.vault.configDir, pluginId), port: obsidianStructuralArchivePort(app, port),
  }, { journal: new LocalNoteJournal(app.vault.adapter, app.vault.configDir, pluginId), port: new ObsidianLocalNote(app, port, rules) }, {
    journal: new RegistryJournal(app.vault.adapter, app.vault.configDir, pluginId),
    port: new ObsidianRegistry(app, port, registry ?? (() => { throw new SafeApplyError("stale"); })),
  });
}
