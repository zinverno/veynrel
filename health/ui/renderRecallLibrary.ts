import { exerciseOf } from "../../recall/domain/exercise";
import { localLabel as l } from "../../i18n";
import type { RecallProductPort } from "../../recall/product/types";
import { sourceLeads, qualityPairs, type Finding } from "../../recall/quality";
import { healthButton } from "./renderHealthHome";

export function renderRecallLibrary(parent: HTMLElement, port: RecallProductPort, open: (path: string) => void, semantic?: import("../semanticIntelligencePort").SemanticIntelligencePort) {
  const box = parent.createEl("details", { cls: "veynrel-health-home veynrel-recall-draft" });
  box.setAttribute("data-recall-panel","library");
  box.createEl("summary", { text: l("Карточки и качество", "Cards and quality") });
  const body = box.createDiv();
  let active: AbortController | undefined;
  const cancel = () => { active?.abort(); active = undefined; };
  box.ontoggle = () => {
    cancel(); body.empty();
    if (!box.open) return;
    const cards = port.library!(), saved = port.history?.();
    const search = body.createEl("input", { type: "search", placeholder: l("Вопрос, ответ, путь", "Question, answer, path"),
      attr: { "aria-label": l("Найти карточки", "Find cards") } });
    const filter = body.createEl("select",{attr:{"aria-label":l("Состояние и формат","State and format")}});
    for (const [value,text] of [["",l("Все","All")],["lapses",l("С забываниями","Lapses")],["paused",l("Приостановлены","Suspended")],
      ["typed",l("Ввод","Typed")],["choice",l("Выбор","Choice")],["cloze",l("Пропуск","Cloze")],["practice",l("Практика","Practice")]]) filter.createEl("option",{value,text});
    const pausedIds = new Set(saved?.memory.suspended);
    const actions = body.createDiv({ cls: "veynrel-recall-actions" });
    const results = body.createDiv();
    const source = (parent: HTMLElement, path: string) =>
      healthButton(parent, path, () => open(path), "recall-edit-source").addClass("veynrel-quiet", "veynrel-recall-source");
    const names = {
      similar: l("Похожи заметки по локальному индексу. Сверьте цель карточек и актуальность источников.", "Similar notes in the local index. Check card goals and source freshness."),
      duplicate: l("Текст совпадает", "Same text"),
      conflict: l("Один вопрос, разные ответы. Сверьте условия.", "Same question, different answers. Check conditions."),
      related: l("Общие слова. Сверьте учебную цель.", "Shared terms. Compare the learning goals."),
      stale: l("Цитата изменилась или удалена", "Quote changed or removed"),
      missing: l("Источник недоступен", "Source unavailable"),
      gap: l("Фрагмент не найден дословно в карточках этой выборки", "No literal match in cards in this scope"),
    };
    const show = (findings: Finding[]) => {
      results.empty();
      results.createEl("p", { text: l("Кандидаты для проверки, до 100. Изменений нет.", "Review candidates, up to 100. No changes made.") + " · " + findings.length });
      for (const f of findings.slice(0,100)) {
        const row = results.createEl("details");
        row.createEl("summary", { text: names[f.kind] + " · " + (f.cards[0]?.question ?? f.quote) });
        if (f.score !== undefined) row.createEl("p",{text:l("Косинусная близость заметок · ","Note cosine similarity · ")+f.score.toFixed(3)});
        if (f.quote) row.createEl("blockquote", { text: f.quote });
        for (const c of f.cards) {
          const item = exerciseOf(c);
          row.createEl("p", { text: (item?.prompt ?? c.question) + " → " + (item?.answers.join(" · ") ?? c.answer) });
          source(row, c.path);
        }
        healthButton(row, l("Отложить", "Defer"), () => row.remove(), "recall-defer");
      }
    };
    const run = async (task: (signal: AbortSignal) => Promise<Finding[]>) => {
      cancel(); results.empty();
      active = new AbortController();
      const { signal } = active;
      healthButton(results, l("Отмена", "Cancel"), () => { cancel(); results.empty(); }, "recall-stop-quality");
      try { const items = await task(signal); if (!signal.aborted) show(items); }
      catch { if (!signal.aborted) results.setText(l("Сверьте источник и обновите карточки.", "Check the source and refresh cards.")); }
    };
    const browse = (start = 0) => {
      cancel(); results.empty();
      const query = search.value.toLowerCase().trim();
      const matches = cards.filter(c => (!query || [c.question,c.answer,c.path].some(s => s.toLowerCase().includes(query))) &&
        (!filter.value || (filter.value === "lapses" ? c.schedule.lapseCount > 0 : filter.value === "paused" ? pausedIds.has(c.id) : exerciseOf(c)?.type === filter.value)));
      results.createEl("p", { text: l("Найдено", "Found") + " · " + matches.length });
      for (const c of matches.slice(start, start + 20)) {
        const row = results.createEl("details");
        const item = exerciseOf(c);
        row.createEl("summary", { text: item?.prompt ?? c.question });
        row.createEl("p", { text: item?.answers.join(" · ") ?? c.answer });
        if (item?.example) row.createEl("p",{text:item.example});
        source(row,c.path);
        row.createEl("p", { text: l("Забываний · ", "Lapses · ") + c.schedule.lapseCount });
        if (saved && port.configureStudy) {
          const paused = saved.memory.suspended.includes(c.id);
          healthButton(row, paused ? l("Возобновить", "Resume") : l("Приостановить", "Suspend"), () => {
            const ids = saved.memory.suspended;
            void port.configureStudy!({ ...saved.memory, suspended: paused ? ids.filter(id => id !== c.id) : [...ids,c.id] }, saved.revision);
          }, "recall-suspend");
        }
        if (semantic?.recallSources && port.verifyStudy && semantic.getSnapshot().state === "ready") {
          healthButton(row, l("Сравнить по локальному индексу", "Compare using local index"), () => void run(async signal => {
            await port.verifyStudy!(c.id,signal);
            const sources = await semantic.recallSources!(c.path,new Set(cards.map(other=>other.path)),signal);
            const leads = sourceLeads(c,cards,sources);
            for (const lead of leads) await port.verifyStudy!(lead.cards[1].id,signal);
            return leads;
          }),"recall-local-index");
        }
        const idea = row.createEl("input", { type: "text", placeholder: l("Фрагмент из заметки", "Note excerpt"),
          attr: { "aria-label": l("Проверить охват фрагмента", "Check excerpt coverage"), maxlength: "1200" } });
        healthButton(row, l("Сверить цитаты в заметке", "Check quotes in note"),
          () => void run(signal => port.inspect!(c.path, idea.value, signal)), "recall-inspect");
      }
      if (start) healthButton(results, l("Назад", "Previous"), () => browse(start-20), "recall-previous");
      if (start+20 < matches.length) healthButton(results, l("Далее", "Next"), () => browse(start+20), "recall-next");
    };
    filter.onchange = search.oninput = () => browse();
    healthButton(actions, l("Карточки", "Cards"), () => browse(), "recall-library");
    healthButton(actions, l("Проверить повторы", "Check duplicates"), () => void run(signal => qualityPairs(cards,signal)), "recall-quality");
    browse();
  };
  return cancel;
}
