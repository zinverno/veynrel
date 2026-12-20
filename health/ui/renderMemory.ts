import { renderPlanning, renderStorage } from "./recallPlanning";
import { localLabel as l } from "../../i18n";
import type { RecallProductPort, RecallProductSnapshot } from "../../recall/product/types";
import { MAX_REVIEW_EVENTS, completed, day, previewHistory, remaining } from "../../recall/store/memory";
import { getRetrievability, nextIntervalDays } from "../../recall/scheduler/fsrs6";
import { validPolicy, type StudyPolicy } from "../../recall/scheduler/policy";
import { healthButton } from "./renderHealthHome";

export function renderMemory(parent: HTMLElement, port: RecallProductPort, snapshot: RecallProductSnapshot) {
  const id = snapshot.undoId;
  if (id) {
    const bar = parent.createDiv({ cls: "veynrel-grade-result" });
    bar.createSpan({ text: l("Оценка сохранена", "Grade saved") });
    healthButton(bar, l("Отменить последнюю оценку", "Undo last grade"), () => void port.undoRating?.(id), "recall-undo");
  }
  if (snapshot.session) return;
  const quick = parent.createDiv({ cls: "veynrel-forecast-shortcuts" });
  const panel = parent.createEl("details", { cls: "veynrel-health-home veynrel-recall-draft" });
  panel.createEl("summary", { text: l("Прогресс и расписание", "Progress and schedule") });
  const body = panel.createDiv();
  let shortcut: number | "dates" | undefined;
  quick.createSpan({ text: l("Прогноз", "Forecast") });
  for (const n of [7, 30, 90]) healthButton(quick, n + l(" дн.", " days"), () => open(n), "recall-forecast-" + n);
  healthButton(quick, l("Пересчёт сроков", "Reschedule"), () => open("dates"), "recall-dates");
  function open(target: number | "dates") {
    shortcut = target;
    if (!panel.open) {
      panel.open = true;
      panel.querySelector("summary")?.focus();
    } else openSection();
  }
  function openSection() {
    if (shortcut === undefined) return;
    const target = shortcut === "dates" ? "dates" : "forecast";
    const section = body.querySelector<HTMLDetailsElement>(`[data-recall-planning="${target}"]`);
    if (!section) {
      // Segmented history requires a separate, explicit read before either tool is available.
      body.querySelector<HTMLButtonElement>('[data-health-action="recall-open-history"]')?.focus();
      return;
    }
    section.open = true;
    if (typeof shortcut === "number") {
      const horizon = section.querySelector<HTMLSelectElement>("[data-recall-horizon]");
      if (horizon) horizon.value = String(shortcut);
      section.querySelector<HTMLButtonElement>('[data-health-action="recall-forecast"]')?.click();
    }
    shortcut = undefined;
    section.scrollIntoView({ block: "start" });
    (section.querySelector<HTMLElement>("button") ?? section.querySelector("summary"))?.focus({ preventScroll: true });
  }
  let cancel:(()=>void)|undefined;
  panel.ontoggle = () => {
    cancel?.();
    body.empty();
    if (!panel.open) { shortcut = undefined; return; }
    const saved=port.history!();
    if (!saved.journal?.segmented) { draw(saved); return; }
    renderStorage(body,port);
    const status=body.createEl("p",{attr:{role:"status"},text:l("Для анализа и экспорта будет прочитана вся история.", "Analysis and export read the full history.")});
    const load=healthButton(body,l("Проверить и открыть историю","Verify and open history"),()=>{
      load.disabled=true;
      status.setText(l("Проверка сегментов…","Checking segments…"));
      void port.fullHistory!().then(data=>{
        if (!panel.open || !load.isConnected || data.revision!==saved.revision)return;
        body.empty();draw({...data,journal:saved.journal});
      }).catch(()=>{status.setText(l("Не удалось проверить журнал. Исходные данные сохранены.","History verification failed. Original data retained."));});
    },"recall-open-history");
    if (shortcut !== undefined) load.focus();
  };
  function draw(saved:ReturnType<NonNullable<RecallProductPort["history"]>> & {adjustments?:import("../../recall/store/memory").Adjustment[]}) {
    const {memory,revision}=saved, cards=port.library!(), now=Date.now();
    renderStorage(body,port);
    const ids = new Set(cards.map(c => c.id));
    const history = completed(memory.events), selected = history.filter(e => ids.has(e.card));
    const observed = selected.filter(e => e.before.phase === "review");
    const successes = observed.filter(e => e.rating !== "again").length;
    const line = (text: string) => body.createEl("p", { text });
    line(l("Текущая выборка · оценки ", "Current selection · grades ") + selected.length +
      l(". До начала журнала данные неизвестны.", ". Earlier history is unknown."));
    if (!saved.journal?.segmented && memory.events.length >= MAX_REVIEW_EVENTS * 0.9) {
      line(l("Журнал почти заполнен. Экспортируйте историю. Одно место отведено для отмены.",
        "History nearly full. Export the log. One slot is reserved for undo.") + " " + memory.events.length + "/" + MAX_REVIEW_EVENTS);
    }
    if (memory.events.length) line(l("Начало журнала · ", "Log starts · ") + new Date(memory.events[0].at).toISOString());
    line(l("Вспомнили при повторении · ", "Recalled during review · ") + (observed.length ?
      successes + "/" + observed.length + " (" + Math.round(100 * successes / observed.length) + "%)" : l("нет оценок", "no reviews")));
    const values = cards.map(c => getRetrievability(c.schedule, now,memory.policy)).filter((p): p is number => p !== undefined);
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
    line(l("Активное время сегодня · ","Active time today · ")+Math.round(limits.activeMs/1000)+l(" с"," s")+
      (limits.timeMs===undefined?"":l(" · осталось, с · "," · remaining seconds · ")+Math.floor(limits.timeMs/1000)));
    const options = body.createEl("details",{attr:{"data-recall-planning":"policy"}});
    options.createEl("summary", { text: l("Лимиты и интервалы FSRS", "Limits and FSRS intervals") });
    const form = options.createDiv({cls:"veynrel-recall-filters"});
    const draft:StudyPolicy = { ...memory.policy };
    const fields = {
      retention:l("Цель удержания (0,70–0,99)", "Target retention (0.70–0.99)"),
      maximumDays:l("Максимум дней", "Maximum days"),
      newLimit:l("Новых в день", "New per day"), reviewLimit:l("Повторов в день", "Reviews per day"),
      dailyMinutes:l("Минут в сутки · 0 без лимита","Minutes per day · 0 for no limit"),
      sessionMinutes:l("Минут в сессии · 0 без лимита","Minutes per session · 0 for no limit"),
      sessionLimit:l("В сессии", "Session size"),
    };
    for (const k of Object.keys(fields) as (keyof typeof fields)[]) {
      const field = form.createEl("label",{ text:fields[k] }).createEl("input",{type:"number",attr:{"data-study-field":k,step:k==="retention"?"0.01":"1"}});
      field.value = String(draft[k]??0);
      field.oninput = () => { draft[k] = field.valueAsNumber; preview(); };
    }
    for (const key of ["learningMinutes","relearningMinutes"] as const) {
      const first=key==="learningMinutes";
      const field=form.createEl("label",{text:first?l("Шаги обучения, мин","Learning steps, min"):l("Переучивание, мин","Relearning steps, min")})
        .createEl("input",{type:"text",attr:{"data-study-field":key,maxlength:"100"}});
      field.value=(draft[key]??(first?[draft.firstMinutes,draft.secondMinutes]:[draft.relearnMinutes])).join(", ");
      field.oninput=()=>{
        draft[key]=field.value.trim()?field.value.split(",").map(n=>/^\d+$/u.test(n.trim())?Number(n):NaN):[];
        preview();
      };
    }
    options.createEl("p",{text:l("До 16 возрастающих шагов от 1 до 1440 минут через запятую. Пустое поле пропускает шаги. Лимит останавливает выдачу следующей карточки, даты сохраняются.",
      "Up to 16 increasing steps of 1–1,440 minutes, separated by commas. Leave blank for no steps. Limits pause the queue without moving dates.")});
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
    cancel=renderPlanning(body,port,memory,revision,draft);
    openSection();
    form.addEventListener("input",cancel);
    const data = body.createEl("details");
    data.createEl("summary", { text:l("Локальная история · JSON", "Local history · JSON") });
    data.createEl("p",{text:l("Все темы. Импорт только для просмотра, без замены расписаний.", "All topics. Import is preview only. No schedules are overwritten.")});
    const field = data.createEl("textarea",{attr:{"aria-label":l("Журнал оценок", "Grade history")}});
    const result = data.createEl("p",{attr:{role:"status"}});
    healthButton(data,l("Экспорт", "Export"),()=>{ field.value = JSON.stringify(saved.adjustments?.length?{version:2,events:memory.events,adjustments:saved.adjustments}:{version:1,events:memory.events}); field.select(); },"recall-export");
    healthButton(data,l("Проверить импорт", "Preview import"),()=>{
      try {
        const input = previewHistory(field.value,memory.events);
        result.setText(l("Всего / новых · ", "Total / new · ")+input.events.length+" / "+input.additions);
      } catch { result.setText(l("Некорректный журнал", "Invalid history")); }
    },"recall-import");
   }
}
