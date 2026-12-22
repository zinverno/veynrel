import { countLabel, linkCountLabel, localLabel as l } from "../i18n";
import { replaceReference } from "./dependencies";
import type { Review } from "./service";

export type MoveStep = "plan" | "confirm" | "undo" | "restored";

function changed(parent: HTMLElement, before: string, after: string) {
  const a = Array.from(before), b = Array.from(after);
  let start = 0, end = 0;
  while (start < a.length && a[start] === b[start]) start++;
  while (end < Math.min(a.length, b.length) - start && a[a.length - end - 1] === b[b.length - end - 1]) end++;
  if (start + end === b.length) start = end = 0;
  parent.appendText(b.slice(0, start).join(""));
  parent.createEl("mark", { text: b.slice(start, b.length - end).join("") });
  parent.appendText(b.slice(b.length - end).join(""));
}

export function moveSummary(body: HTMLElement, ticket: Review, step: MoveStep) {
  const p = ticket.plan;
  const inverse = step === "undo" || step === "restored";
  const from = inverse ? p.destination : p.source.path;
  const to = inverse ? p.source.path : p.destination;
  const paths = body.createEl("dl", { cls: "oa-facts" });
  paths.createEl("dt", { text: step === "undo" ? l("Сейчас", "Now") : step === "restored" ? l("Было", "Before") : l("Откуда", "From") });
  paths.createEl("dd", { text: from, attr: { dir: "ltr" } });
  paths.createEl("dt", { text: step === "undo" ? l("Вернуть в", "Restore to") : step === "restored" ? l("Сейчас", "Now") : l("Куда", "To") });
  changed(paths.createEl("dd", { attr: { dir: "ltr" } }), from, to);

  const files = (p.dependencies ?? []).filter(d => !inverse || ticket.restore?.includes(d.path));
  const n = files.reduce((total, d) => total + d.edits.length, 0);
  const title = step === "undo" ? l("При отмене", "On undo") : step === "restored" ? l("Восстановлено", "Restored") : l("Изменения", "Changes");
  body.createEl("h3", { text: title + " · " + linkCountLabel(n)
    + (n ? " · " + countLabel(files.length, ["файл", "файла", "файлов"], "file") : "") });
  for (const file of files) {
    const group = body.createDiv({ cls: "oa-reference" });
    group.createEl("strong", { text: file.path, attr: { dir: "ltr" } });
    for (const edit of file.edits) {
      const replacement = replaceReference(edit, file.path, p.source.path, p.destination);
      const old = inverse ? replacement : edit.original, next = inverse ? edit.original : replacement;
      const line = group.createDiv({ attr: { dir: "ltr" } });
      line.createEl("bdi", { text: old });
      line.createSpan({ text: " → " });
      changed(line.createEl("bdi"), old, next);
    }
  }
  return n;
}
