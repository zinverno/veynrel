import { protectedMarkdownContent } from "../utils/protectedMarkdown";
import { MarkdownView, type App, type TFile, type EventRef } from "obsidian";
import { instructionPath } from "../instructions/registry";
import {
  NoteWriteConflictError,
  replaceNoteIfUnchanged,
  storeNoteBackup,
} from "../noteWrites";
import { insertRecallInEditor, replaceInEditor } from "../recallEditor";
import { isVaultPath } from "../health/domain/validation";
import { ensure, LIMIT, safeNote } from "./ledger";

export class BatchSource {
  private revisions = new WeakMap<object, number>();
  private refs: EventRef[] = [];
  private editorRef?: EventRef;
  constructor(readonly app: App) {
    const bump = (f: object) => this.revisions.set(f, this.revision(f) + 1);
    if (app.vault.on)
      this.refs = [
        app.vault.on("modify", bump),
        app.vault.on("rename", bump),
        app.vault.on("delete", bump),
      ];
    if (app.workspace.on)
      this.editorRef = app.workspace.on("editor-change", (_e, info) => {
        if (info.file) bump(info.file);
      });
  }
  revision(f: object) {
    return this.revisions.get(f) ?? 0;
  }
  dispose() {
    this.refs.forEach((r) => this.app.vault.offref(r));
    if (this.editorRef) this.app.workspace.offref(this.editorRef);
  }
  async template() {
    const { adapter, configDir } = this.app.vault,
      path = configDir + "/templates.json",
      stat = await adapter.stat(path);
    if (!stat) return "";
    ensure(stat.type === "file" && stat.size <= 32768, "scope");
    const config = JSON.parse(await adapter.read(path)) as { folder?: string };
    ensure(
      config &&
        (config.folder === undefined ||
          config.folder === "" ||
          isVaultPath(config.folder)),
      "scope",
    );
    return config.folder ?? "";
  }
  resolve(path: string, template: string) {
    const v = this.app.vault;
    ensure(
      safeNote(path) &&
        !path.startsWith(v.configDir + "/") &&
        (!template || !path.startsWith(template + "/")) &&
        !instructionPath(v, path),
      "source",
    );
    const file = v.getFileByPath(path);
    ensure(
      file && file.path === path && file.stat.size <= LIMIT.payload,
      "source",
    );
    return file;
  }
  views(file: TFile) {
    return this.app.workspace
      .getLeavesOfType("markdown")
      .map((l) => l.view)
      .filter(
        (v): v is MarkdownView => v instanceof MarkdownView && v.file === file,
      );
  }
  async capture(path: string, template: string, expected?: TFile) {
    const file = this.resolve(path, template),
      view = this.views(file)[0],
      ctime = file.stat.ctime,
      revision = this.revision(file);
    const check = (text?: string) => {
      ensure(
        this.resolve(path, template) === file &&
          (!expected || file === expected) &&
          file.stat.ctime === ctime &&
          this.revision(file) === revision,
        "source",
      );
      const views = this.views(file);
      ensure(
        views.length <= 1 &&
          views[0] === view &&
          (!view ||
            (!!view.editor &&
              (text === undefined || view.editor.getValue() === text))),
        "editor",
      );
    };
    check();
    const text = await this.app.vault.read(file);
    check(text);
    ensure(!protectedMarkdownContent(text), "source");
    return { file, view, text, check };
  }
  async backup(folder: string, path: string, original: string) {
    const { adapter } = this.app.vault;
    if (!(await adapter.exists(folder + "/" + path)))
      await storeNoteBackup(adapter, path, original, folder);
    await this.verifyBackup(folder, path, original);
  }
  async verifyBackup(folder: string, path: string, original?: string) {
    const { adapter } = this.app.vault,
      target = folder + "/" + path,
      stat = await adapter.stat(target);
    ensure(stat?.type === "file" && stat.size <= LIMIT.payload, "backup");
    const text = await adapter.read(target);
    ensure(original === undefined || text === original, "backup");
    return text;
  }
  async write(
    snapshot: Awaited<ReturnType<BatchSource["capture"]>>,
    after: string,
    recall: boolean,
    guard: () => void,
  ) {
    const { file, view, text, check } = snapshot;
    const current = () => {
      guard();
      check(text);
    };
    current();
    if (!view)
      return replaceNoteIfUnchanged(
        this.app.vault,
        file,
        file.path,
        text,
        after,
        current,
      );
    if (view.getMode() === "preview")
      await view.setState(
        { ...view.getState(), mode: "source" },
        { history: false },
      );
    if ((await this.app.vault.read(file)) !== text)
      throw new NoteWriteConflictError();
    current();
    if (recall) insertRecallInEditor(view.editor, text, after);
    else replaceInEditor(view.editor, text, 0, text.length, after);
    await view.save();
  }
}
