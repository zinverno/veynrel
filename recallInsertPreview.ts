import { Modal, type App } from "obsidian";
import { localLabel as label, t } from "./i18n";
import { recallInsertion } from "./recallEditor";
import { evidenceLine, parseRecallOutput, serializeRecallInsertion, type RecallDraft } from "./recall/authoring";
import { parseMarkdownFlashcards } from "./recall/parser/markdownFlashcards";

type Approval = boolean | { newContent: string; cardCount: number };

export async function editRecallInsertion(app: App, path: string, before: string, after: string, signal: AbortSignal,
  supplied?: RecallDraft[], tag = ""): Promise<Approval> {
  const { text } = recallInsertion(before, after);
  const drafts: RecallDraft[] = supplied ?? text.split(/\r?\n/u).filter(line => line.includes("::"))
    .map(line => ({ line: tag && line.startsWith("#" + tag + " ") ? line.slice(tag.length + 2) : line }));
  if (signal.aborted || !drafts.length || drafts.length > 15) return false;
  const existing = (await parseMarkdownFlashcards(path, before)).cards;
  if (signal.aborted) return false;
  return new Promise<Approval>(resolve => {
    const modal = new Modal(app);
    let approved: Approval = false;
    const close = () => modal.close();
    modal.onClose = () => {
      signal.removeEventListener("abort", close);
      resolve(signal.aborted ? false : approved);
    };
    modal.onOpen = () => {
      modal.setTitle(t("@recall.authoring.preview-title"));
      const parent = modal.contentEl;
      parent.createEl("p", { text: t("@recall.authoring.preview-target", { path }) });
      parent.createEl("p", { text: label("Проверьте смысл и условия. Совпадение цитаты не гарантирует верность ответа.",
        "Check the meaning and conditions. An exact quote does not guarantee a correct answer.") });
      const seen = new Set(existing.map(c => c.question));
      const rows = drafts.map(draft => {
        const [q, a] = draft.line.split("::");
        const row = parent.createDiv({ cls: "veynrel-recall-draft" });
        const toggle = row.createEl("label");
        const check = toggle.createEl("input", { type: "checkbox", attr: { "data-recall-include": "true" } });
        const caution = seen.has(q) || drafts.some(d => d !== draft && d.line.split("::")[0] === q);
        check.checked = !!draft.evidence && !caution && a.length <= 500;
        seen.add(q);
        toggle.createSpan({ text: label(" Включить вопрос", " Include question") });
        const field = (name: string, value: string) => {
          const input = row.createEl("textarea", { attr: { "aria-label": name, rows: "2" } });
          input.value = value;
          return input;
        };
        const question = field(label("Вопрос", "Question"), q);
        const answer = field(label("Ответ", "Answer"), a);
        row.createEl("blockquote", { text: draft.evidence?.quote ?? label("Нет цитаты. Проверьте вручную.", "No quote. Check manually.") });
        if (caution) row.createEl("p", { text: label("Вопрос повторяется. Сверьте ответы.", "Repeated question. Compare answers.") });
        if (a.length > 500) row.createEl("p", { text: label("Длинный ответ. Попробуйте разделить.", "Long answer. Consider splitting it.") });
        return { draft, check, question, answer };
      });
      const diff = parent.createEl("pre", { cls: "rb-preview", attr: {
        tabindex: "0", "aria-label": t("@recall.authoring.preview-content"), "data-recall-preview": "content",
      } });
      const status = parent.createEl("p", { attr: { role: "status" } });
      const actions = parent.createDiv("modal-button-container");
      const cancel = actions.createEl("button", { text: t("@health.cancel"), attr: {type: "button", "data-recall-preview": "cancel"} });
      cancel.onclick = close;
      const apply = actions.createEl("button", { cls: "mod-cta", text: t("@recall.authoring.preview-apply"), attr: {type: "button", "data-recall-preview": "apply"} });
      let revision = 0;
      const refresh = async () => {
        const current = ++revision;
        apply.disabled = true;
        status.empty(); diff.empty();
        const lines: string[] = [];
        const questions = new Set<string>();
        try {
          for (const { check, draft, question, answer } of rows) {
            if (!check.checked) continue;
            const raw = question.value + "::" + answer.value;
            if (/[\r\n]/u.test(raw)) throw Error();
            const [line] = await parseRecallOutput(raw, 1);
            const q = line.split("::")[0];
            if (questions.has(q) || existing.some(c => c.question === q && c.answer === line.split("::")[1])) throw Error();
            questions.add(q);
            lines.push(evidenceLine(draft, line, before.includes("\r\n") ? "\r\n" : "\n"));
          }
          if (current !== revision || !lines.length) return;
          const result = serializeRecallInsertion(before, lines, tag);
          diff.setText(result.text);
          apply.disabled = false;
          apply.onclick = () => {
            if (current !== revision || signal.aborted) return;
            approved = { newContent: result.newContent, cardCount: lines.length };
            close();
          };
        } catch {
          if (current === revision) status.setText(label("Проверьте формат и повторы.", "Check the format and duplicates."));
        }
      };
      parent.oninput = () => { void refresh(); };
      void refresh();
      cancel.focus();
    };
    signal.addEventListener("abort", close, {once: true});
    modal.open();
  });
}

// Batch prepared payloads are already hashed and journaled. Only those exact bytes may be approved.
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
