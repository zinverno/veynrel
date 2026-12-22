import { Modal, Notice, type App } from "obsidian";
import { localLabel as l } from "./i18n";
import { healthButton } from "./health/ui/renderHealthHome";
import { stableHash } from "./utils/stableHash";
import { exerciseOf } from "./recall/domain/exercise";
import { exportTable, ImportError, MAX_IMPORT_BYTES, type Mapping, type Problem } from "./recall/portability/table";
import type { RecallProductPort } from "./recall/product/types";
import { inspectRecallImport } from "./recallImport";

function problem(code:Problem) {
  return {
    size:l("Нужен непустой текст UTF-8 до 256 КиБ и 500 строк данных.","Use nonempty UTF-8 text up to 256 KiB and 500 records."),
    csv:l("Проверьте кавычки.","Check the quotation marks."),
    anki:l("Поддерживаются только два текстовых поля Anki без HTML, медиа и служебных колонок.","Use two plain Anki fields without HTML, media or metadata columns."),
    schema:l("Проверьте формат, разделитель и заголовки. Дополнительные столбцы не поддерживаются.","Check the format, separator and headers. Extra columns are unsupported."),
    record:l("Проверьте поля и варианты ответа. Одно значение нужно отличать от другого.","Check fields and alternatives. Give each sense a distinct hint."),
    media:l("HTML, ссылки, шаблоны и медиа не переносятся.","HTML, links, templates and media cannot be transferred."),
    repeat:l("Уже есть в файле или хранилище, включая архив.","Already in the file or vault, including archived cards."),
    conflict:l("Та же карточка с другим содержимым. Сверьте вручную.","Same card with different content. Compare manually."),
    capacity:l("Недостаточно места в лимитах заметок, карточек и архива.","Not enough remaining note, card or archive capacity."),
    stale:l("Обновите карточки в Recall и подготовьте просмотр заново.","Refresh cards in Recall and prepare a new preview."),
    target:l("Путь занят или защищён. Перезаписи не будет.","Destination occupied or protected. No overwrite."),
    partial:l("Проверьте файл и обновите карточки. Запись могла сохраниться. Не повторяйте её вслепую.","Check the file and refresh cards. The write may have completed. Do not retry blindly.")
  }[code];
}

function select(box:HTMLElement,name:string,key:string,options:string[][]) {
  const field=box.createEl("label",{text:name}).createEl("select",{attr:{"data-recall-import":key}});
  for (const [value,text] of options) field.createEl("option",{value,text});
  return field;
}
function toggle(box:HTMLElement,text:string,key:string) {
  const label=box.createEl("label",{cls:"veynrel-recall-choice"});
  const field=label.createEl("input",{type:"checkbox",attr:{"data-recall-import":key}});
  label.createSpan({text});
  return field;
}
const alternatives=(text:string)=>text.split("|").map(s=>s.trim());
function wordEditor(parent:HTMLElement,invalidate:()=>void) {
  const input=(box:HTMLElement,name:string,key:string,value="")=>{
    const field=box.createEl("label",{text:name}).createEl("input",{type:"text",attr:{"data-recall-import":key,maxlength:"2000"}});
    field.value=value;
    return field;
  };
  const top=parent.createDiv("veynrel-recall-filters");
  const word=input(top,l("Слово или фраза","Word or phrase"),"term");
  const language=input(top,l("Язык слова","Word language"),"language","en");
  const translation=input(top,l("Язык перевода","Translation language"),"translationLanguage","ru");
  const forms=input(parent.createDiv("veynrel-recall-filters"),l("Другие формы слова через |","Other forms separated by |"),"forms");
  const exact=toggle(parent,l("Учитывать регистр и внутренние пробелы","Match case and internal spacing"),"exact");
  parent.createEl("p",{text:l("Для каждого значения укажите подсказку и переводы через |. Пример появится после ответа.",
    "Give each sense a hint and translations separated by |. The example appears after answering.")});
  const entries=parent.createDiv();
  const senses:(()=>unknown)[]=[];
  const add=()=>{
    invalidate();
    const box=entries.createDiv("veynrel-recall-draft");
    const fields=box.createDiv("veynrel-recall-filters");
    const hint=input(fields,l("Подсказка","Sense hint"),"hint");
    const answers=input(fields,l("Переводы","Translations"),"answers");
    const example=input(box.createDiv("veynrel-recall-filters"),l("Пример","Example"),"example");
    const direction=select(box.createDiv("veynrel-recall-filters"),l("Направление","Direction"),"direction",[
      ["both",l("Оба направления","Both directions")],["forward",l("Слово → перевод","Word → translation")],["reverse",l("Перевод → слово","Translation → word")]]);
    const current=()=>({id:stableHash(hint.value.trim().normalize("NFC")),hint:hint.value.trim(),
      answers:alternatives(answers.value),example:example.value.trim()||undefined,direction:direction.value});
    if (senses.length) healthButton(box,l("Убрать значение","Remove sense"),()=>{
      invalidate(); senses.splice(senses.indexOf(current),1); box.remove(); plus.disabled=false;
    },"recall-remove-sense");
    senses.push(current);
    plus.disabled=senses.length>=16;
    if (senses.length>1) hint.focus();
  };
  const plus=healthButton(parent,l("Добавить значение","Add sense"),add,"recall-add-sense");
  add();
  return ()=>Promise.resolve(JSON.stringify({id:stableHash(JSON.stringify([language.value,translation.value,word.value.trim().normalize("NFC")])),
    language:language.value,translationLanguage:translation.value,term:word.value.trim(),forms:forms.value.trim()?alternatives(forms.value):undefined,
    exact:exact.checked,senses:senses.map(fn=>fn())}));
}

function textInput(parent:HTMLElement,mode:string,invalidate:()=>void) {
  const file=parent.createDiv("veynrel-recall-filters").createEl("label",{text:l("Локальный файл UTF-8","Local UTF-8 file")})
    .createEl("input",{type:"file",attr:{accept:".csv,.txt,.tsv","data-recall-import":"file"}});
  const source=parent.createEl("label",{text:l("Или вставьте текст","Or paste text")})
    .createEl("textarea",{attr:{"data-recall-import":"source"}});
  file.onclick=invalidate;
  file.addEventListener("cancel",invalidate);
  file.onchange=()=>{ source.disabled=!!file.files?.length; };
  source.placeholder=mode==="anki"?"Front\tBack":mode==="csv"?"Question,Answer":"veynrel-v1,record";
  return async()=>{
    const chosen=file.files?.[0];
    if (!chosen) return source.value;
    if (!/\.(?:csv|tsv|txt)$/iu.test(chosen.name)) throw new ImportError("schema");
    if (chosen.size>MAX_IMPORT_BYTES) throw new ImportError("size");
    try { return new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(await chosen.arrayBuffer()); }
    catch { throw new ImportError("size"); }
  };
}

export function openRecallPortability(app:App,port:RecallProductPort,initial?: "anki") {
  const modal=new Modal(app);
  let current:AbortController|undefined;
  const parent=modal.contentEl;
  const selector = initial ? '[data-health-action="overview-anki"]' : '[data-health-action="recall-portability"],[data-health-action="overview-import"]';
  const trigger = parent.ownerDocument.activeElement?.closest<HTMLElement>(selector);
  const view = trigger?.closest(".veynrel-health-view");
  modal.onClose=()=>{
    current?.abort(); parent.empty();
    // Ingestion may have replaced the invoking control during the dialog.
    if (trigger) (trigger.isConnected ? trigger : view?.querySelector<HTMLElement>(selector))?.focus();
  };
  modal.setTitle(l("Словарь и перенос карточек","Vocabulary and card transfer"));
  modal.titleEl.setText(l("Словарь и перенос карточек", "Vocabulary and card transfer"));
  parent.addClass("veynrel-recall-draft");
  const form=parent.createDiv();
  const mode=select(form.createDiv("veynrel-recall-filters"),l("Действие","Action"),"mode",[
    ["csv",l("Импорт CSV","Import CSV")],["anki",l("Импорт текста Anki","Import Anki text")],
    ["word",l("Новое слово или фраза","New word or phrase")],["veynrel",l("Импорт Veynrel CSV","Import Veynrel CSV")],
    ["export",l("Экспорт выборки в Veynrel CSV","Export selection as Veynrel CSV")]]);
  const editor=form.createDiv();
  const status=parent.createEl("p",{attr:{role:"status",tabindex:"-1"}});
  const output=parent.createDiv();
  const invalidate=()=>{ current?.abort(); status.empty(); output.empty(); };
  const fail=(e:unknown)=>{
    const error=e instanceof ImportError?e:new ImportError("stale");
    const reason=(error.line?l("Строка ","Row ")+error.line+" · ":"")+problem(error.problem);
    if (!parent.isConnected) { new Notice(reason); return; }
    output.empty(); status.setText(reason); status.focus();
  };
  const render=()=>{
    invalidate(); editor.empty(); editor.onchange=invalidate;
    const selected=mode.value;
    if (selected==="export") {
      editor.createEl("p",{text:l("До 500 карточек текущей выборки. Без путей, истории и расписаний. Формулы хранятся внутри JSON.",
        "Up to 500 selected cards. No paths, history or schedules. Formula-like text stays inside JSON.")});
      const show=async()=>{
        invalidate(); const token=current=new AbortController();
        try {
          const cards=port.library!(), saved=port.importInventory?.();
          if (!saved || !port.verifyStudy) throw new ImportError("stale");
          const csv=exportTable(cards);
          status.setText(l("Сверка с источниками…","Verifying sources…"));
          for (const card of cards) await port.verifyStudy(card.id,token.signal);
          if (token.signal.aborted) return;
          if (port.importInventory?.()?.revision!==saved.revision) throw new ImportError("stale");
          const field=output.createEl("textarea",{attr:{"aria-label":"Veynrel CSV","data-recall-import":"export"}});
          field.readOnly=true; field.value=csv; field.select();
          status.setText(l("Скопируйте выделенный текст. Карточек · ","Copy the selected text. Cards · ")+cards.length);
        } catch(e) { if (!token.signal.aborted) fail(e); }
      };
      healthButton(editor,l("Показать CSV","Preview CSV"),()=>void show(),"recall-export-csv");
      return;
    }
    const reader=selected==="word"?wordEditor(editor,invalidate):textInput(editor,selected,invalidate);
    const plain=selected==="csv" || selected==="anki";
    const delimiter=plain && select(editor.createDiv("veynrel-recall-filters"),l("Разделитель","Separator"),"separator",
      [[",",l("Запятая","Comma")],[";",l("Точка с запятой","Semicolon")],["\t",l("Табуляция","Tab")]]);
    if (selected==="anki" && delimiter) delimiter.value="\t";
    const header=selected==="csv" && toggle(editor,l("Заголовок Front,Back или Question,Answer","Front,Back or Question,Answer header"),"header");
    const swap=plain && toggle(editor,l("Поменять вопрос и ответ местами","Swap question and answer"),"swap");
    const subset=selected!=="word" && editor.createEl("details");
    if (subset) subset.createEl("summary",{text:l("Выбрать строки для импорта","Choose rows to import")});
    const numbers=subset && subset.createEl("label",{text:l("Начальные номера строк через запятую. Пусто — все строки.","First line numbers separated by commas. Leave blank for all rows.")})
      .createEl("input",{type:"text",attr:{"data-recall-import":"lines",placeholder:"2, 4, 8"}});
    if (plain) editor.createEl("p",{text:l("Два поля обычного текста. Нужен экспорт заметок Anki без HTML. Колоды, медиа и расписания не переносятся.",
      "Two plain text fields. Use an Anki notes export without HTML. Decks, media and schedules stay out.")});
    editor.createEl("p",{text:l("Локально, до 500 записей и 256 КиБ. Будет создана новая заметка с новыми расписаниями.",
      "Local only, up to 500 records and 256 KiB. Creates one new note with fresh schedules.")});
    const preview=async()=>{
      invalidate(); const token=current=new AbortController();
      const mapping:Mapping={mode:selected as Mapping["mode"],delimiter:delimiter?delimiter.value as Mapping["delimiter"]:",",
        header:header && header.checked,swap:swap && swap.checked,
        include:numbers && numbers.value.trim()?numbers.value.split(",").map(n=>Number(n.trim())):undefined};
      status.setText(l("Проверка…","Checking…"));
      try {
        const plan=await inspectRecallImport(app,port,await reader(),mapping,token.signal,()=>parent.isConnected);
        if (token.signal.aborted || !parent.isConnected) return;
        const issues=plan.rows.filter(r=>r.problem);
        const repeated = issues.filter(row => row.problem === "repeat").length;
        status.setText(l("Новых карточек · ","New cards · ") + plan.count +
          l(" · новых строк · ", " · new rows · ") + (plan.rows.length - issues.length) +
          l(" · совпадений · ", " · duplicates · ") + repeated +
          l(" · ошибок · ", " · errors · ") + (issues.length - repeated) +
          l(" · пропущено строк · ", " · skipped rows · ") + plan.excluded);
        const summary=plan.rows.flatMap(row=>{
          const prefix=String(row.line)+" · ";
          if (row.problem) return [prefix+problem(row.problem)+(row.path?" "+row.path:"")];
          return row.cards.map(card=>{
            const item=exerciseOf(card);
            return prefix+(item?.prompt??card.question)+" → "+(item?.answers.join(" | ")??card.answer)+
              (row.normalized?l(" · изменены пробелы или переносы"," · spacing or line breaks normalized"):"");
          });
        });
        output.createEl("pre",{cls:"veynrel-recall-pair",attr:{tabindex:"0"},text:summary.join("\n")});
        status.focus();
        if (!("apply" in plan)) return;
        const {apply,path}=plan;
        output.createEl("p",{text:path});
        const details=output.createEl("details");
        details.createEl("summary",{text:l("Точный текст заметки и SHA-256","Exact note and SHA-256")});
        details.createEl("pre",{cls:"veynrel-recall-pair",attr:{tabindex:"0"},text:
          l("Источник · ","Source · ")+plan.sourceHash+"\n"+l("План · ","Plan · ")+plan.planHash+"\n\n"+plan.content});
        const confirm=healthButton(output,l("Создать заметку и добавить карточки","Create note and add cards"),()=>{
          if (token.signal.aborted || confirm.disabled) return;
          confirm.disabled=true;
          status.setText(l("Сохранение…","Saving…"));
          form.hidden=true; status.focus();
          void apply(reader).then(undo=>{
            const message=l("Карточки добавлены · ","Cards added · ")+path;
            if (token.signal.aborted) { new Notice(message); return; }
            status.setText(message); output.empty();
            const cancel=healthButton(output,l("Отменить импорт","Undo import"),()=>{
              output.empty();
              output.createEl("p",{text:l("Заметка отправится в корзину, карточки останутся в архиве. Доступно до новых изменений.",
                "Moves this note to trash and retains the cards in the archive. Available until the next change.")});
              const remove=healthButton(output,l("Переместить в корзину","Move to trash"),()=>{
                if (remove.disabled) return;
                remove.disabled=true;
                void undo().then(()=>{ output.empty(); status.setText(l("Импорт отменён." ,"Import undone.")); status.focus(); }).catch(fail);
              },"recall-import-confirm-undo");
              remove.focus();
            },"recall-import-undo");
            if (parent.ownerDocument.activeElement===status) cancel.focus();
          }).catch(fail);
        },"recall-import-apply",false,true);
      } catch(e) { if (!token.signal.aborted) fail(e); }
    };
    healthButton(editor,l("Предварительный просмотр","Preview"),()=>void preview(),"recall-import-preview");
    if (selected==="anki") {
      const file=editor.querySelector<HTMLInputElement>('[data-recall-import="file"]')!;
      editor.onchange=event=>{
        if (event.target===file && file.files?.length) void preview();
        else invalidate();
      };
    }
  };
  editor.oninput=invalidate;
  mode.onchange=render;
  if (initial) mode.value=initial;
  render();
  healthButton(parent,l("Закрыть","Close"),()=>modal.close(),"recall-import-close").addClass("veynrel-quiet");
  modal.open();
  if (initial) editor.querySelector<HTMLInputElement>('[data-recall-import="file"]')?.click();
  return ()=>modal.close();
}
