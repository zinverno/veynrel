import type { App, MarkdownView } from "obsidian";
import { isRecallPath } from "../domain/identity";
import { RecallService } from "../services/recallService";
import { ObsidianRecallSource } from "../source/obsidianRecallSource";
import { ObsidianRecallStorage } from "../store/obsidianRecallStorage";
import { RecallProductController } from "./recallProductController";
import { RecallRecovery } from "./recallRecovery";

/** Registration constructs no service and performs no IO. A replacement owner is made only after retry/recovery. */
export function createObsidianRecallProduct(app: App, pluginId: string, openNote: (path: string) => Promise<boolean>, parseYaml?: (yaml: string) => unknown, excluded?: (path:string)=>boolean): RecallProductController {
  const product = new RecallProductController(() => new RecallService(
    new ObsidianRecallStorage(app.vault.adapter, app.vault.configDir, pluginId), new ObsidianRecallSource(app.vault, (path, content) => app.workspace.getLeavesOfType("markdown").every(leaf =>
      leaf.view.getViewType() !== "markdown" || (leaf.view as MarkdownView).file?.path !== path || (leaf.view as MarkdownView).editor.getValue() === content), parseYaml, excluded)),
  new RecallRecovery(app.vault.adapter, app.vault.configDir, pluginId), openNote);
  const timers = new Map<string, number>();
  const changed = (path: string) => {
    // Only a previously opened Recall owner observes edits; no vault scan or model work.
    if (product.getSnapshot().loadState !== "ready") return;
    product.sourceChanged(path);
    window.clearTimeout(timers.get(path));
    timers.set(path, window.setTimeout(() => { timers.delete(path); void product.refreshNote(path); }, 350));
  };
  const markdownChanged = (file: { path: string }) => {
    if (isRecallPath(file.path)) changed(file.path);
  };
  const refs = [
    app.vault.on("create", markdownChanged),
    app.vault.on("modify", markdownChanged),
    app.vault.on("delete", markdownChanged),
    app.vault.on("rename", (file, oldPath) => {
      const wasMarkdown = isRecallPath(oldPath);
      if (wasMarkdown && isRecallPath(file.path)) {
        const path = file.path;
        window.clearTimeout(timers.get(oldPath));
        timers.delete(oldPath);
        void product.renameNote(oldPath, path).then(() => changed(path));
      } else if (wasMarkdown) {
        changed(oldPath);
      } else {
        markdownChanged(file);
      }
    }),
  ];
  const editor = app.workspace.on("editor-change", (_editor, info) => { if (info.file) product.sourceChanged(info.file.path); });
  product.addCleanup(() => { refs.forEach(ref => app.vault.offref(ref)); app.workspace.offref(editor); timers.forEach(timer => window.clearTimeout(timer)); });
  return product;
}
