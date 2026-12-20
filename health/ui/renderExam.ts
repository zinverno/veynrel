import type { App } from "obsidian";
import { localLabel as l } from "../../i18n";
import { answerKey, exerciseOf, orderedChoices } from "../../recall/domain/exercise";
import { advance, readExam, type Exam } from "../../recall/domain/exam";
import type { RecallProductPort } from "../../recall/product/types";
import { healthButton } from "./renderHealthHome";

const key = "ai-knowledge-hub:exam-v1";

export function renderExam(parent: HTMLElement, app: App, port: RecallProductPort, open: (path:string)=>void) {
  const panel = parent.createEl("details",{cls:"veynrel-health-home veynrel-recall-draft"});
  panel.setAttribute("data-recall-panel","exam");
  panel.createEl("summary",{text:l("Экзамен по выбранной теме","Exam on selected topic")});
  const body = panel.createDiv();
  let active: AbortController | undefined;
  const cancel = () => { active?.abort(); active = undefined; };
  const error = () => body.setText(l("Проверьте источник, тему и доступность локального хранилища.", "Check the source, scope and local storage."));
  const show = async (exam: Exam, signal: AbortSignal) => {
    body.empty();
    const eligible = pool();
    const next = exam.ids[exam.index];
    const card = eligible.find(c => c.id === next);
    const title = body.createEl("h3",{attr:{tabindex:"-1"}});
    if (exam.index === exam.ids.length) {
      title.setText(l("Экзамен завершён", "Exam complete")); title.focus();
      body.createEl("p",{text:l("Точные совпадения · ","Exact matches · ") + (exam.objective ? exam.correct+"/"+exam.objective : "—") +
        l(" · самопроверка без баллов · "," · unscored self-checks · ") + (exam.index-exam.objective)});
      for (const id of exam.mistakes) {
        const failed = eligible.find(c=>c.id===id);
        if (failed) healthButton(body, (exerciseOf(failed)?.prompt ?? failed.question) + " · " + failed.path, () => open(failed.path),"exam-mistake");
      }
      return;
    }
    if (!card) throw Error();
    await port.verifyStudy!(card.id, signal);
    if (signal.aborted) return;
    const item = exerciseOf(card);
    title.setText((exam.index+1)+"/"+exam.ids.length+" · "+(item?.prompt ?? card.question)); title.focus();
    body.createEl("p",{text:card.path});
    const input = item?.options ? body.createEl("select") : body.createEl("textarea",{attr:{maxlength:"2000"}});
    input.setAttribute("aria-label",l("Ваш ответ","Your answer"));
    if (item?.options) {
      input.createEl("option",{value:"",text:l("Выберите ответ","Choose an answer")});
      for (const value of orderedChoices(item.options,exam.seed+card.id)) input.createEl("option",{value,text:value});
    }
    const reveal = healthButton(body,l("Сверить","Check"),() => {
      if (!input.value.trim() || signal.aborted || reveal.disabled) { input.focus(); return; }
      reveal.disabled = true;
      void port.verifyStudy!(card.id,signal).then(() => {
        if (signal.aborted) return;
        input.disabled = true;
        const match = item && item.type !== "practice" ? item.answers.some(v=>answerKey(v)===answerKey(input.value)) : undefined;
        body.createEl("p",{text:match === undefined ? l("Сравните объяснение с образцом","Check your explanation against the rubric") :
          match ? l("Совпадение","Match") : l("Текст отличается","Text differs"),attr:{role:"status"}});
        body.createEl("blockquote",{text:item?.answers.join(" · ") ?? card.answer});
        if (item?.example) body.createEl("p",{text:item.example});
        healthButton(body,l("Далее","Next"),() => {
          try {
            if (signal.aborted || JSON.stringify(app.loadLocalStorage(key)) !== JSON.stringify(exam)) throw Error();
            const updated = advance(exam,match);
            app.saveLocalStorage(key, updated);
            void show(updated, signal).catch(error);
          } catch { error(); }
        },"exam-next").focus();
      }).catch(() => { if (!signal.aborted) error(); });
    },"exam-check");
  };
  const pool = () => {
    const suspended = new Set(port.history?.().memory.suspended);
    return port.library!().filter(c => !suspended.has(c.id));
  };
  const controls = panel.createDiv({cls:"veynrel-recall-actions"});
  const setup = (start?: Exam) => {
    cancel(); body.empty(); controls.empty();
    if (!panel.open) return;
    active = new AbortController();
    const { signal } = active;
    try {
      body.createEl("p",{text:l("Локальная самопроверка. Расписание не изменится.", "Local self-check. Scheduling stays unchanged.")});
      const raw: unknown = app.loadLocalStorage(key);
      const saved = readExam(raw);
      if (start && saved?.seed === start.seed) void show(saved,signal).catch(error);
      else if (saved) healthButton(body,l("Продолжить или посмотреть итог","Resume or see results"),() => void show(saved,signal).catch(error),"exam-resume");
      if (raw != null) {
        if (!saved) error();
        healthButton(controls,l("Удалить попытку","Clear attempt"),()=>{app.saveLocalStorage(key,null);setup();},"exam-clear");
        return;
      }
      const n = Math.min(100,pool().length);
      if (!n) { body.createEl("p",{text:l("Нет доступных карточек","No eligible cards")}); return; }
      const count = body.createEl("label",{text:l("Количество · до ","Questions · up to ")+n+" "})
        .createEl("input",{type:"number",attr:{min:"1",max:String(n),value:String(Math.min(n,10))}});
      healthButton(controls,l("Начать экзамен","Start exam"),()=>{
        if (!count.reportValidity() || !count.value) return;
        try {
          const seed = crypto.randomUUID();
          const ids = orderedChoices(pool().map(c=>c.id),seed).slice(0,Number(count.value));
          const exam = {ids,seed,index:0,correct:0,objective:0,mistakes:[]};
          if (!readExam(exam) || app.loadLocalStorage(key) != null) throw Error();
          app.saveLocalStorage(key,exam);
          setup(exam);
        } catch { error(); }
      },"exam-start");
    } catch { error(); }
  };
  panel.ontoggle = () => setup();
  return cancel;
}
