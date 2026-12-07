import { Modal, type App } from "obsidian";
import { t } from "./i18n";
import { recallInsertion } from "./recallEditor";

/** Review precisely the single insertion the editor or vault will receive. Render model output as text. */
export async function reviewRecallInsertion(app: App, path: string, before: string, after: string, signal: AbortSignal): Promise<boolean> {
  const { text } = recallInsertion(before, after);
  if (signal.aborted) return false;
  return new Promise<boolean>(resolve => {
    const modal = new Modal(app);
    let approved = false;
    const close = () => modal.close();
    modal.onClose = () => {
      signal.removeEventListener("abort", close);
      resolve(approved && !signal.aborted);
    };
    modal.onOpen = () => {
      modal.setTitle(t("@recall.authoring.preview-title"));
      modal.contentEl.createEl("p", { text: t("@recall.authoring.preview-target", { path }) });
      modal.contentEl.createEl("pre", { cls: "rb-preview", text, attr: {
        tabindex: "0", "aria-label": t("@recall.authoring.preview-content"), "data-recall-preview": "content",
      } });
      const actions = modal.contentEl.createDiv("modal-button-container");
      const cancel = actions.createEl("button", { text: t("@health.cancel"), attr: {type: "button", "data-recall-preview": "cancel"} });
      cancel.onclick = close;
      const apply = actions.createEl("button", { cls: "mod-cta", text: t("@recall.authoring.preview-apply"), attr: {type: "button", "data-recall-preview": "apply"} });
      apply.onclick = () => { approved = true; close(); };
      cancel.focus();
    };
    signal.addEventListener("abort", close, {once: true});
    modal.open();
  });
}
