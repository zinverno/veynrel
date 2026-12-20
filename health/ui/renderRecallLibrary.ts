import { cardNeighbors } from "../../recall/transient";
import { exerciseOf } from "../../recall/domain/exercise";
import { localLabel as l } from "../../i18n";
import type { RecallProductPort } from "../../recall/product/types";
import { classifyPair, explainPair } from "../../recall/pairs";
import { sourceLeads, reviewNeighbors, qualityPairs, type Finding } from "../../recall/quality";
import { healthButton } from "./renderHealthHome";

export function renderRecallLibrary(parent: HTMLElement, port: RecallProductPort, open: (path: string) => void, semantic?: import("../semanticIntelligencePort").SemanticIntelligencePort, author?: import("../../recall/product/recallAuthoringPort").RecallAuthoringPort) {
  const box = parent.createEl("details", { cls: "veynrel-health-home veynrel-recall-draft" });
  box.setAttribute("data-recall-panel","library");
  box.createEl("summary", { text: l("Карточки и качество", "Cards and quality") });
  const body = box.createDiv();
  let active: AbortController | undefined;
  const cancel = () => { active?.abort(); active = undefined; };
  box.ontoggle = () => {
    cancel(); body.empty();
    if (!box.open) return;
    const compare = box.hasAttribute("data-compare");
    box.removeAttribute("data-compare");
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
      candidate: l("Кандидат поиска. Цель и ответ требуют проверки.", "Search candidate. Check the goal and answer."),
      similar: l("Похожи заметки по локальному индексу. Сверьте цель карточек и актуальность источников.", "Similar notes in the local index. Check card goals and source freshness."),
      duplicate: l("Вероятный повтор цели и ответа", "Likely same goal and answer"),
      conflict: l("Возможное противоречие. Сверьте условия и ответ.", "Possible contradiction. Check conditions and answer."),
      related: l("Близкие понятия. Сверьте учебную цель.", "Shared concepts. Compare the learning goals."),
      unrelated: l("Связь не установлена", "No clear connection"),
      stale: l("Цитата изменилась или удалена", "Quote changed or removed"),
      missing: l("Источник недоступен", "Source unavailable"),
      gap: l("Фрагмент не найден дословно в карточках этой выборки", "No literal match in cards in this scope"),
    };
    const show = (findings: Finding[]) => {
      results.empty();
      results.createEl("p", { text: l("Кандидаты для проверки, до 100. Изменений нет.", "Review candidates, up to 100. No changes made.") + " · " + findings.length });
      if(author?.reconcilePair) healthButton(results,l("Сверить прошлое списание в RouterAI","Check previous RouterAI charge"),()=>{
        const signal=active?.signal;
        if(!signal || signal.aborted)return;
        void author.reconcilePair!(signal).then(cost=>{
          if(!signal.aborted)results.createEl("p",{text:l("Квитанция подтверждена","Receipt confirmed")+" · "+cost+" ₽"});
        }).catch(()=>{
          if(!signal.aborted)results.createEl("p",{text:l("Нет доступной квитанции. Неизвестные списания остаются заблокированы. Проверьте историю RouterAI.","No verifiable receipt. Unknown charges remain blocked. Check RouterAI history.")});
        });
      },"recall-cloud-reconcile");
      let expand = compare;
      const rest:HTMLElement[]=[];
      for (const f of findings.slice(0,100)) {
        const row = results.createEl("details");
        if(f.priority===false) {
          row.hidden=true;
          rest.push(row);
        }
        const same = f.cards.length===2 && f.cards[0].question===f.cards[1].question;
        const label = f.exact ? l("Текст совпадает", "Same text") :
          same && f.kind==="related" ? l("Один вопрос, разные ответы. Возможны варианты.", "Same question, different answers. Check alternatives.") : names[f.kind];
        row.createEl("summary", { text: label + " · " + (f.cards[0] ? exerciseOf(f.cards[0])?.prompt ?? f.cards[0].question : f.quote) });
        if (f.score !== undefined) row.createEl("p",{text:l("Косинусная близость заметок · ","Note cosine similarity · ")+f.score.toFixed(3)});
        if (f.quote) row.createEl("blockquote", { text: f.quote });
        if (expand && !row.hidden && f.cards.length === 2) { row.open = true; expand = false; }
        const comparison = row.createDiv({ cls: "veynrel-compare" });
        for (const c of f.cards) {
          const item = exerciseOf(c);
          const side = comparison.createEl("section");
          side.createEl("strong", { text: item?.prompt ?? c.question, attr: { dir: "auto" } });
          side.createEl("p", { text: item?.answers.join(" · ") ?? c.answer, attr: { dir: "auto" } });
          if (c.vocabulary) side.createEl("small", { text: [c.vocabulary.language, c.vocabulary.translationLanguage].join(c.vocabulary.direction === "forward" ? " → " : " ← ") });
          source(side, c.path);
          if (f.kind==="similar" && c!==f.cards[0]) row.createEl("p",{text:names[classifyPair(f.cards[0],c)]});
        }
        let request: AbortController | undefined;
        if (f.cards.length===2 && author?.preparePair) {
          const evidence=explainPair(f.cards[0],f.cards[1]);
          const basis={
            scope:l("Различаются условия или контекст.","Conditions or context differ."),
            exact:l("Текст вопроса и ответы совпадают.","Matching question and answers."),
            goal:l("Сверьте учебные цели.","Compare the learning goals."),
            alternatives:l("Проверьте допустимые варианты.","Check accepted alternatives."),
            polarity:l("Сверьте утверждение и отрицание.","Check polarity."),
            quantity:l("Сверьте величины и единицы.","Check quantities and units."),
            answer:l("Сравните ответы в источниках.","Compare both source answers."),
            uncertain:l("Общих признаков недостаточно.","Insufficient evidence."),
          };
          row.createEl("p",{text:[basis[evidence.basis],...evidence.shared].join(" · ")});
          const preview=row.createDiv();
          const prepare=(cloud:boolean)=>{
            request?.abort(); request=undefined;
            preview.empty();
            try {
              const ticket=author.preparePair!(f.cards.map(c=>c.id),cloud);
              if (!ticket) throw Error();
              preview.createEl("p",{text:ticket.destination});
              if(cloud!==!!ticket.reserve) throw Error();
              preview.createEl("p",{text:cloud ? l("Платная отправка в RouterAI → Baidu (Китай). Одна попытка, до 256 токенов ответа. До отправки проверим тариф, остаток лимита ключа и баланс. 0,45 ₽ — расчёт с запасом. Сервис не гарантирует потолок. В локальном журнале останутся согласие, хеш, ID, расход и статус без текста.",
                "Paid request to RouterAI → Baidu (China). One attempt, up to 256 output tokens. Rates, key allowance and balance are checked first. ₽0.45 is an estimate with margin. No guaranteed ceiling. A local log retains consent, hash, ID, cost and status without card text.") : l("Проверьте, что сервер не пересылает данные. Только совет, без записи.",
                "Check that the server does not forward data. Advisory only. No changes.")});
              preview.createEl("pre",{cls:"veynrel-recall-pair",attr:{tabindex:"0"},text:ticket.instruction+"\n"+ticket.material});
              const consent=cloud?preview.createEl("label"):undefined;
              const opt=consent?.createEl("input",{type:"checkbox"});
              consent?.createSpan({text:l("Я проверил текст и лимит ключа и оценку 0,45 ₽. Разрешаю одну отправку этой пары.","I verified the text and key allowance and ₽0.45 estimate. I authorize one upload of this pair.")});
              const send=healthButton(preview,l("Отправить эту пару","Send this pair"),()=>{
                if (cloud && !opt?.checked) return;
                send.disabled=true;
                const current=request=new AbortController();
                const stop=()=>current.abort();
                active?.signal.addEventListener("abort",stop,{once:true});
                const cancelButton=healthButton(preview,l("Отмена","Cancel"),()=>{stop(); preview.empty();},"recall-pair-cancel");
                void ticket.confirm(current.signal,opt?.checked?ticket.reserve:0, cost=>{
                  if(!current.signal.aborted) preview.createEl("p",{text:l("По ответу RouterAI · ","Reported cost · ")+cost+" ₽"});
                },quotes=>{
                  if(!current.signal.aborted)preview.createEl("p",{text:l("Сверьте цитаты из вопросов и ответов","Verify question and answer excerpts")+" · "+quotes.join(" · ")});
                }).then(result=>{
                  if (!current.signal.aborted) preview.createEl("p",{text:l("Мнение модели · ","Model suggestion · ")+names[result]});
                }).catch((error: unknown)=>{
                  if (!current.signal.aborted) preview.createEl("p",{attr:{role:"alert"},text:
                    cloud && error instanceof Error && error.message === "pair-rate-limit" ?
                    l("Тариф выше лимита. Карточки не отправлены.", "Rate exceeds the limit. No cards sent.") :
                    cloud && error instanceof Error && error.message === "pair-unknown" ?
                    l("Списание не подтверждено. Проверьте историю RouterAI.", "Charge unconfirmed. Check RouterAI history.") : cloud ?
                    l("Нет проверенного результата. Сверьте расход в RouterAI до повторной попытки.","No verified result. Check RouterAI billing before trying again."):
                    l("Сверьте источники и модель.","Check the sources and model.")});
                }).finally(()=>{ cancelButton.remove(); active?.signal.removeEventListener("abort",stop); });
              },cloud?"recall-cloud-send":"recall-pair-send",cloud);
              if(opt)opt.onchange=()=>{send.disabled=!opt.checked || !!request;};
            } catch {
              preview.setText(cloud?l("Проверьте профиль RouterAI, DeepSeek V4 Pro 0813, длину пары и предыдущие списания.","Check the RouterAI profile, DeepSeek V4 Pro 0813, input length and previous charges."):l("Нужны две актуальные карточки и Ollama на 127.0.0.1 без ключа.","Requires two current cards and Ollama on 127.0.0.1 without a key."));
            }
          };
          healthButton(row,l("Предпросмотр для локальной модели","Preview for local model"),()=>prepare(false),"recall-pair-preview");
          healthButton(row,l("Что получит RouterAI","Preview for RouterAI"),()=>prepare(true),"recall-cloud-preview");
        }
        if (compare && f.cards.length === 2) {
          healthButton(row, l("Глубокая сверка первой карточки", "Deep review of the first card"),
            () => findNeighbors(f.cards[0], true), "recall-deep-pair");
        }
        healthButton(row, l("Отложить", "Defer"), () => { request?.abort(); row.remove(); }, "recall-defer");
      }
      if(rest.length) {
        const more=healthButton(results,l("Показать остальные пары","Show remaining pairs")+" · "+rest.length,()=>{
          for(const row of rest)row.hidden=false;
          more.remove();
        },"recall-more-neighbors");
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
    const indexed=semantic?.recallSources && port.verifyStudy && semantic.getSnapshot().state === "ready";
    const findNeighbors=(c: typeof cards[number], deep:boolean)=>void run(async signal=>{
        let leads:Finding[]=[];
        if(indexed){
          await port.verifyStudy!(c.id,signal);
          // A missing or stale note vector must not disable lexical review.
          const sources=await semantic.recallSources!(c.path,new Set(cards.map(other=>other.path)),signal).catch(()=>[]);
          if(signal.aborted)return [];
          leads=sourceLeads(c,cards,sources.slice(0,deep ? 5 : 1));
          for(const lead of leads)for(const peer of lead.cards.slice(1,deep ? 4 : 2))await port.verifyStudy!(peer.id,signal);
        }
        return reviewNeighbors(c,cards,signal,leads,deep);
      });
    const browse = (start = 0) => {
      cancel(); results.empty();
      const query = search.value.toLowerCase().trim();
      const matches = cards.filter(c => (!query || [c.question,c.answer,c.path].some(s => s.toLowerCase().includes(query))) &&
        (!filter.value || (filter.value === "lapses" ? c.schedule.lapseCount > 0 : filter.value === "paused" ? pausedIds.has(c.id) : exerciseOf(c)?.type === filter.value)));
      results.createEl("p", { text: l("Найдено", "Found") + " · " + matches.length });
      const encoder = semantic?.localCardEncoder?.();
      if (encoder && port.verifyStudy && matches.length >= 2 && matches.length <= 256) {
        const texts = matches.map(c => c.question + " " + c.answer);
        if (texts.every(t => t.length <= 4096)) {
          const preview = results.createEl("details");
          preview.createEl("summary", { text: l("Сверить карточки локально", "Compare cards locally") });
          preview.createEl("p", { text: encoder.endpoint + " · " + encoder.model + " · " + texts.length });
          preview.createEl("p", { text: l("Проверьте, что сервер работает без пересылки в облако. Он получит весь текст ниже. Векторы хранятся до выхода из сверки.",
            "Confirm that your server works offline. It receives all text below. Vectors are temporary for this review.") });
          preview.createEl("pre", { text: JSON.stringify(texts, null, 2) });
          healthButton(preview, l("Отправить на локальный сервер", "Send to local server"), () => {
            if (!preview.isConnected) return;
            let find: ReturnType<typeof cardNeighbors> | undefined;
            void run(async signal => {
              const vectors: Float32Array[] = [];
              for (let i = 0; i < texts.length; i += 32) {
                const batch = matches.slice(i, i + 32);
                for (const c of batch) await port.verifyStudy!(c.id, signal);
                const fresh = new Map(port.library!().map(c => [c.id, c]));
                if (signal.aborted || batch.some(c => fresh.get(c.id)?.fingerprint !== c.fingerprint)) throw Error();
                vectors.push(...await encoder.encode(texts.slice(i, i + 32), signal));
              }
              find = cardNeighbors(matches, vectors);
              return find(0);
            }).then(() => {
              if (!find || !active || active.signal.aborted) return;
              const pick = results.createEl("select");
              pick.setAttribute("aria-label", l("Сравнить карточку", "Compare card"));
              matches.forEach((c, i) => pick.createEl("option", { value: String(i), text: c.question }));
              pick.onchange = () => { show(find!(pick.selectedIndex)); results.prepend(pick); };
              results.prepend(pick);
            });
          }, "recall-local-encode");
        }
      }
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
        healthButton(row,indexed ? l("Быстрая сверка по индексу","Quick review with local index") :
          l("Быстрая сверка","Quick review"), () => findNeighbors(c,false), "recall-neighbors");
        healthButton(row,l("Глубокая сверка","Deep review"), () => findNeighbors(c,true), "recall-neighbors-deep")
          .addClass("veynrel-quiet");
        if (indexed) {
          healthButton(row, l("Сравнить по локальному индексу", "Compare using local index"), () => void run(async signal => {
            await port.verifyStudy!(c.id,signal);
            const sources = await semantic.recallSources!(c.path,new Set(cards.map(other=>other.path)),signal);
            const leads = sourceLeads(c,cards,sources);
            for (const lead of leads) for (const peer of lead.cards.slice(1)) await port.verifyStudy!(peer.id,signal);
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
    if (compare) void run(signal => qualityPairs(cards,signal));
    else browse();
  };
  return cancel;
}
