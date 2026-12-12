import {exerciseOf} from "../../recall/domain/exercise";
import { localLabel as l } from "../../i18n";
import type { RecallProductPort } from "../../recall/product/types";
import { fitPersonalization } from "../../recall/scheduler/optimizer";
import { forecastLoad } from "../../recall/scheduler/workload";
import { DAY_MS, validPolicy, type StudyPolicy } from "../../recall/scheduler/policy";
import { remaining, type Memory } from "../../recall/store/memory";
import { healthButton } from "./renderHealthHome";

const iso=(time:number)=>new Date(time).toISOString().slice(0,10);

function disclosure(parent:HTMLElement,label:string,key:string) {
  const box=parent.createEl("details",{attr:{"data-recall-planning":key}});
  box.createEl("summary",{text:label});
  return box;
}

export function renderStorage(parent:HTMLElement,port:RecallProductPort) {
  const {revision,journal}=port.history!();
  if (!journal?.available) return;
  if (journal.segmented) {
    parent.createEl("p",{text:l("Журнал с контрольными снимками · ","Journal with checkpoints · ")+journal.events,cls:"veynrel-health-muted"});
    return;
  }
  const area=disclosure(parent,l("Перейти на сегментированный журнал","Switch to segmented history"),"journal");
  area.createEl("p",{text:l("Все карточки, расписания и оценки сохранятся. Recall проверит копию и перенесёт историю. Старые версии не прочитают журнал. Для отката восстановите полную копию хранилища. Не запускайте синхронизацию во время переноса.",
    "Recall will verify a backup and transfer every card, schedule and grade. Older versions cannot read this format. To downgrade, restore a full vault copy. Pause sync while migrating.")});
  const label=area.createEl("label");
  const check=label.createEl("input",{type:"checkbox",attr:{"data-recall-backup":"true"}});
  label.createSpan({text:l("У меня есть полная копия хранилища","I have a complete vault backup")});
  const apply=healthButton(area,l("Проверить и перенести историю","Verify and migrate history"),()=>{
    if(check.checked){apply.disabled=true;void port.enableJournal?.(revision);}
  },"recall-migrate",true);
  check.onchange=()=>{apply.disabled=!check.checked;};
}

export function renderPlanning(parent:HTMLElement,port:RecallProductPort,memory:Memory,revision:number,draft:StudyPolicy) {
  const win=parent.ownerDocument.defaultView!;
  const journal=port.history!().journal;
  const forecast=disclosure(parent,l("Прогноз нагрузки","Workload forecast"),"forecast");
  forecast.createEl("p",{text:l(
    "Всё хранилище, UTC. Используем значения из формы. Начать новую сессию можно в тот же день. Новые карточки получают «Хорошо», затем исход моделируется по FSRS. Это сценарий, без изменения дат.",
    "Entire vault, UTC. Uses the form settings. Multiple sessions can start per day. New cards receive Good, then FSRS simulates outcomes. Dates stay unchanged. This is a scenario.")});
  const fields=forecast.createDiv({cls:"veynrel-recall-filters"});
  const horizon=fields.createEl("label",{text:l("Дней","Days")}).createEl("select",{attr:{"data-recall-horizon":"true"}});
  for (const n of ["7","30","90"]) horizon.createEl("option",{value:n,text:n});
  const duration=fields.createEl("label",{text:l("Допущение, секунд на ответ","Assumed seconds per answer")}).createEl("input",{type:"number",attr:{min:"1",max:"3600"}});
  duration.value="15";
  const skip=fields.createEl("label",{text:l("День отдыха","Rest day")}).createEl("select");
  [l("Без пропусков","None"),l("Вс","Sun"),l("Пн","Mon"),l("Вт","Tue"),l("Ср","Wed"),l("Чт","Thu"),l("Пт","Fri"),l("Сб","Sat")]
    .forEach((text,i)=>skip.createEl("option",{text,value:String(i-1)}));

  const status=(p:HTMLElement)=>p.createDiv({attr:{role:"status"}});
  const result=status(forecast);
  const study=disclosure(parent,l("Персонализация FSRS-6","FSRS-6 personalization"),"fit");
  study.createEl("p",{text:memory.policy.weights?l("Применяются личные веса.","Personal weights are active."):
    l("Используются стандартные веса.","Standard weights are active.")});
  study.createEl("p",{text:l("Только локально. Нужны как минимум 400 / 100 / 100 междневных ответов для обучения, проверки и теста. Предложение действует только для будущих оценок.",
    "Local only. Requires at least 400 / 100 / 100 interday outcomes for training, validation and testing. An accepted policy applies to future grades only.")});
  if(memory.policy.weights) healthButton(study,l("Вернуть стандартные веса","Restore standard weights"),()=>{
    const {weights:_,...policy}=memory.policy;
    void port.configureStudy!({...memory,policy},revision);
  },"recall-default-weights");
  const fit=status(study);
  const shift=disclosure(parent,l("Пересчёт расписаний","Reschedule reviews"),"dates");
  shift.createEl("p",{text:journal?.segmented?l(
    "Всё хранилище. Изменятся политика и даты повторения подходящих карточек. Отменить пересчёт можно до следующей записи.",
    "Applies the policy and moves eligible reviews across the vault. You can restore them before the next write."):
    l("Для проверяемой отмены сначала перейдите на сегментированный журнал.","Enable segmented history first to support verified rollback.")});
  const preview=status(shift);
  let op:AbortController|undefined;
  const clear=()=>{op?.abort();op=undefined;result.empty();fit.empty();preview.empty();};
  for (const area of [forecast,study,shift]) area.ontoggle=()=>{if(!area.open)clear();};
  function job(target:HTMLElement, fn:(signal:AbortSignal,yieldControl:()=>Promise<void>)=>Promise<()=>void>) {
    clear();
    const controller=op=new AbortController(), signal=controller.signal;
    target.setText(l("Вычисление…","Calculating…"));
    healthButton(target,l("Остановить","Stop"),clear,"recall-stop-planning");
    const abort=win.setTimeout(()=>controller.abort(),60000);
    const yieldControl=()=>new Promise<void>(resolve=>{
      if(!parent.isConnected)controller.abort();
      win.setTimeout(resolve,0);
    });
    void fn(signal,yieldControl).then(show=>{
      if(op!==controller || !parent.isConnected)return;
      if(signal.aborted || revision!==port.history!().revision)throw Error();
      target.empty();show();
    }).catch(()=>{
      if(op===controller)target.setText(l("Расчёт прерван. Проверьте лимиты, журнал и актуальность карточек.","Stopped. Check limits, history and card freshness."));
    }).finally(()=>win.clearTimeout(abort));
  }

  healthButton(forecast,l("Построить прогноз","Run scenario"),()=>job(result,async(signal,yieldControl)=>{
    const data=port.importInventory?.();
    if (!data || data.revision!==revision || !validPolicy(draft))throw Error();
    const now=Date.now(), q=remaining({...memory,policy:draft},now);
    const scenario=await forecastLoad(data.cards,memory.suspended,draft,now,Number(horizon.value) as 7|30|90,{
      signal,yieldControl,secondsPerAnswer:duration.valueAsNumber,missedWeekdayUTC:skip.value==="-1"?undefined:Number(skip.value),
      remaining:{fresh:q.fresh,reviews:q.reviews,seconds:q.timeMs===undefined?undefined:q.timeMs/1000}});
    return ()=>{
      result.createEl("p",{text:l("Просрочено / новых / приостановлено · ","Overdue / new / suspended · ")+
        [scenario.overdue,scenario.fresh,scenario.suspended].join(" / ")+l(". Траекторий · ",". Paths · ")+scenario.runs});
      const table=result.createEl("table"),header=table.createEl("tr");
      for (const text of ["UTC",l("Назначено","Scheduled"),l("Прогноз","Median"),l("Мин–макс","Min–max")])header.createEl("th",{text});
      for (const d of scenario.days) {
        const row=table.createEl("tr");
        for (const text of [iso(d.day*DAY_MS),String(d.actual),String(d.median),d.low+"–"+d.high]) row.createEl("td",{text});
      }
    };
  }),"recall-forecast");
  fields.onchange=clear;

  healthButton(study,l("Оценить по моей истории","Evaluate my history"),()=>job(fit,async(signal,yieldControl)=>{
    const r=await fitPersonalization(memory.events,{signal,yieldControl});
    return ()=>{
      fit.createEl("p",{text:l("Обучение / проверка / тест · ","Train / validation / test · ")+[r.train,r.validation,r.test].join(" / ")});
      if(r.baseline && r.fitted) {
        for(const [name,v] of [[l("Базовая","Default"),r.baseline],[l("Личная","Personal"),r.fitted]] as const)
          fit.createEl("p",{text:name+" · log loss "+v.loss.toFixed(4)+" · Brier "+v.brier.toFixed(4)+" · ECE "+v.ece.toFixed(4)});
      }
      if(!r.weights || r.status!=="candidate") {
        fit.createEl("p",{text:r.status==="insufficient"?l("Недостаточно данных. Политика сохранена.","Insufficient data. Policy unchanged."):
          l("Устойчивого выигрыша нет. Политика сохранена.","No reliable gain. Policy unchanged.")});
        return;
      }
      fit.createEl("p",{text:l("Ни одна дата не изменится. Улучшение памяти не гарантировано.","No dates will move. Learning gains are not guaranteed.")});
      healthButton(fit,l("Принять личные веса","Accept personal weights"),()=>{
        if (parent.isConnected) void port.configureStudy!({...memory,policy:{...memory.policy,weights:r.weights}},revision);
      },"recall-accept-weights");
    };
  }),"recall-fit");

  function plan(rollback:boolean) {
    job(preview,async()=>{
      const proposal=await port.previewDates!(rollback?memory.policy:draft,revision,rollback);
      const names=new Map(port.importInventory?.()?.cards.map(c=>[c.id,exerciseOf(c)?.prompt??c.question]));
      return ()=>{
        const {earlier,later,excluded,changes,before,after}=proposal;
        preview.createEl("p",{text:l("Раньше / позже · ","Earlier / later · ")+earlier+" / "+later+
          l(". Цель · ",". Retention · ")+before.retention+" → "+after.retention});
        if (!rollback) preview.createEl("p",{text:l("Пропущены · новые, пауза, архив, шаги, без изменений · ",
          "Skipped · new, suspended, retired, steps, unchanged · ")+[excluded.new,excluded.suspended,excluded.retired,excluded.steps,excluded.unchanged].join(" / ")});
        if (!changes.length)return;
        const distribution=new Map<string,[number,number]>();
        for (const c of changes) for (const side of [0,1] as const) {
          const key=iso((side?c.after:c.before).dueAt);
          const counts=distribution.get(key)??[0,0];counts[side]++;distribution.set(key,counts);
        }
        const byDay=preview.createEl("details");
        byDay.createEl("summary",{text:l("Нагрузка по датам UTC · только переносы","UTC workload · moved reviews only")});
        byDay.createEl("pre",{text:[...distribution].sort(([a],[b])=>a.localeCompare(b))
          .map(([date,[from,to]])=>date+"   "+from+" → "+to).join("\n")});
        const policies=preview.createEl("details");
        policies.createEl("summary",{text:l("Политика до и после","Policy before and after")});
        policies.createEl("pre",{text:JSON.stringify({before,after},null,2)});

        const table=preview.createEl("table"),header=table.createEl("tr");
        for (const text of [l("Карточка","Card"),l("Было","From"),l("Станет","To")])header.createEl("th",{text});
        let offset=0;
        const more=healthButton(preview,l("Следующие 50","Next 50"),show,"recall-dates-more");
        function show() {
          for(const row of changes.slice(offset,offset+50)) {
            const tr=table.createEl("tr");
            for (const text of [names.get(row.id)??row.id,iso(row.before.dueAt),iso(row.after.dueAt)])tr.createEl("td",{text});
          }
          offset+=50;more.disabled=offset>=changes.length;
        }
        show();
        healthButton(preview,rollback?l("Восстановить даты и политику","Restore dates and policy"):l("Применить даты и политику","Apply dates and policy"),()=>{
          if(parent.isConnected)void port.confirmDates?.(proposal.id);
        },"recall-confirm-dates");
      };
    });
  }
  if(journal?.segmented) {
    healthButton(shift,l("Показать изменения","Preview changes"),()=>plan(false),"recall-plan-dates");
    if(journal.rollback) healthButton(shift,l("Предпросмотр отмены","Preview rollback"),()=>plan(true),"recall-plan-rollback");
  }
  return clear;
}
