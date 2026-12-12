import { localLabel as l } from "../../i18n";
import type { RecallProductPort, RecallProductSnapshot } from "../../recall/product/types";
import { MAX_REVIEW_EVENTS, completed, day, previewHistory, remaining } from "../../recall/store/memory";
import { getRetrievability, nextIntervalDays } from "../../recall/scheduler/fsrs6";
import { validPolicy, type StudyPolicy } from "../../recall/scheduler/policy";
import { healthButton } from "./renderHealthHome";

export function renderMemory(parent: HTMLElement, port: RecallProductPort, snapshot: RecallProductSnapshot) {
  const id = snapshot.undoId;
  if (id) healthButton(parent, l("Отменить последнюю оценку", "Undo last grade"), () => void port.undoRating?.(id), "recall-undo");
  if (snapshot.session) return;
  const panel = parent.createEl("details", { cls: "veynrel-health-home veynrel-recall-draft" });
  panel.createEl("summary", { text: l("Прогресс и расписание", "Progress and schedule") });
  const body = panel.createDiv();
  panel.ontoggle = () => {
    body.empty();
    if (!panel.open) return;
    const { memory, revision } = port.history!(), cards = port.library!(), now = Date.now();
    const ids = new Set(cards.map(c => c.id));
    const history = completed(memory.events), selected = history.filter(e => ids.has(e.card));
    const observed = selected.filter(e => e.before.phase === "review");
    const successes = observed.filter(e => e.rating !== "again").length;
    const line = (text: string) => body.createEl("p", { text });
    line(l("Текущая выборка · оценки ", "Current selection · grades ") + selected.length +
      l(". До начала журнала данные неизвестны.", ". Earlier history is unknown."));
    if (memory.events.length >= MAX_REVIEW_EVENTS * 0.9) {
      line(l("Журнал почти заполнен. Экспортируйте историю. Одно место отведено для отмены.",
        "History nearly full. Export the log. One slot is reserved for undo.") + " " + memory.events.length + "/" + MAX_REVIEW_EVENTS);
    }
    if (memory.events.length) line(l("Начало журнала · ", "Log starts · ") + new Date(memory.events[0].at).toISOString());
    line(l("Вспомнили при повторении · ", "Recalled during review · ") + (observed.length ?
      successes + "/" + observed.length + " (" + Math.round(100 * successes / observed.length) + "%)" : l("нет оценок", "no reviews")));
    const values = cards.map(c => getRetrievability(c.schedule, now)).filter((p): p is number => p !== undefined);
    if (values.length) line(l("Прогноз FSRS сейчас · ", "FSRS estimate now · ") +
      Math.round(100 * values.reduce((a,b) => a+b,0)/values.length) + "% · n=" + values.length);
    const table = body.createEl("table");
    const row = table.createEl("tr");
    for (const name of ["UTC", l("Назначено", "Scheduled"), l("Оценки", "Grades")]) row.createEl("th", { text:name });
    const dates = new Map<number,number>(), loads = new Map<number,number>();
    for (const c of cards) {
      const due = day(c.schedule.dueAt);
      dates.set(due,(dates.get(due) ?? 0)+1);
    }
    for (const event of selected) loads.set(day(event.at),(loads.get(day(event.at)) ?? 0)+1);
    for (let d=day(now)-6;d<=day(now)+6;d++) {
      const r = table.createEl("tr");
      for (const v of [new Date(d*86400000).toISOString().slice(0,10), dates.get(d) ?? 0, d > day(now) ? "—" : loads.get(d) ?? 0]) {
        r.createEl("td",{ text:String(v) });
      }
    }
    const limits = remaining(memory,now);
    line(l("Осталось за день во всём хранилище · новые / повторы ", "Vault-wide remaining today · new / review ") + limits.fresh + " / " + limits.reviews);
    const options = body.createEl("details");
    options.createEl("summary", { text: l("Лимиты и интервалы FSRS", "Limits and FSRS intervals") });
    const form = options.createDiv({cls:"veynrel-recall-filters"});
    const draft = { ...memory.policy };
    const fields: Record<keyof StudyPolicy,string> = {
      retention:l("Цель удержания (0,70–0,99)", "Target retention (0.70–0.99)"),
      firstMinutes:l("Первый шаг, мин", "First step, min"), secondMinutes:l("Второй шаг, мин", "Second step, min"),
      relearnMinutes:l("Переучивание, мин", "Relearning, min"), maximumDays:l("Максимум дней", "Maximum days"),
      newLimit:l("Новых в день", "New per day"), reviewLimit:l("Повторов в день", "Reviews per day"),
      sessionLimit:l("В сессии", "Session size"),
    };
    for (const k of Object.keys(fields) as (keyof StudyPolicy)[]) {
      const field = form.createEl("label",{ text:fields[k] }).createEl("input",{type:"number",attr:{step:k==="retention"?"0.01":"1"}});
      field.value = String(draft[k]);
      field.oninput = () => { draft[k] = field.valueAsNumber; preview(); };
    }
    const status = options.createEl("p",{attr:{role:"status"}});
    const save = healthButton(options, l("Применить к будущим оценкам", "Apply to future grades"),
      () => void port.configureStudy!({ ...memory, policy:draft },revision), "recall-save-policy");
    function preview() {
      save.disabled = !validPolicy(draft);
      status.setText(save.disabled ? l("Проверьте значения и порядок шагов.", "Check values and learning step order.") :
        l("Пример при стабильности 10 дней · интервал ", "Example at 10 days stability · interval ") +
        nextIntervalDays(10,memory.policy) + " → " + nextIntervalDays(10,draft) + l(" дн. Текущие даты сохранятся.", " days. Existing dates stay unchanged."));
    }
    preview();
    line(l("Стандартные веса FSRS-6. Персонализация не применяется.", "Standard FSRS-6 weights. Personalization is off."));
    const data = body.createEl("details");
    data.createEl("summary", { text:l("Локальная история · JSON", "Local history · JSON") });
    data.createEl("p",{text:l("Все темы. Импорт только для просмотра, без замены расписаний.", "All topics. Import is preview only. No schedules are overwritten.")});
    const field = data.createEl("textarea",{attr:{"aria-label":l("Журнал оценок", "Grade history")}});
    const result = data.createEl("p",{attr:{role:"status"}});
    healthButton(data,l("Экспорт", "Export"),()=>{ field.value = JSON.stringify({ version:1,events:memory.events }); field.select(); },"recall-export");
    healthButton(data,l("Проверить импорт", "Preview import"),()=>{
      try {
        const input = previewHistory(field.value,memory.events);
        result.setText(l("Всего / новых · ", "Total / new · ")+input.events.length+" / "+input.additions);
      } catch { result.setText(l("Некорректный журнал", "Invalid history")); }
    },"recall-import");
  };
}
