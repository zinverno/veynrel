import type { RecallScope } from "../../recall/domain/topics";
import { localLabel as l, t } from "../../i18n";
import type { RecallRating } from "../../recall/scheduler/types";
import { healthButton } from "./renderHealthHome";
import { scopeCaption, type RecallViewModel } from "./recallViewModel";

const VOCABULARY_TEMPLATE = "---\nveynrel-recall: vocabulary\nrecall-language: en\nrecall-translation-language: ru\nrecall-direction: forward\ntags:\n  - flashcards/languages/en/travel\n---\n\n## Vocabulary\nluggage::багаж\nboarding pass::посадочный талон";

export interface RecallActions {
  focusHeading?: boolean;
  scope?: (scope: RecallScope) => void;
  vocabulary?: (scope: RecallScope) => void;
  pause?: (id: string, value: string) => void;
  draft?: { id: string; value: string };
  activity?:(id:string,active:boolean)=>void;
  refresh: () => void; start: () => void; reveal: (response?: string) => void; rate: (rating: RecallRating) => void;
  back: () => void; source: () => void; retry: () => void;
  recover: () => void; cancelRecovery: () => void; confirmRecovery: () => void;
}

/** Literal text prevents note embeds, remote images or HTML from turning card display into IO. */
export function renderRecall(parent: HTMLElement, model: RecallViewModel, actions: RecallActions): () => void {
  const section = parent.createEl("section", { cls: "veynrel-health-home veynrel-recall", attr: { "aria-label": model.title, "aria-busy": String(model.busy) } });
  const heading = section.createEl("h1", { text: model.title, attr: { tabindex: "-1", "data-health-heading": "true" } });
  // Focus the mounted title before the browser has to lay out all form controls.
  // The form still completes synchronously in this render.
  if (actions.focusHeading) heading.focus();
  if (model.mode === "loading") { section.createEl("p", { text: t("@recall.loading") }); return () => {}; }
  if (model.mode === "confirm") {
    section.createEl("h2", { text: t("@recall.confirm-title") });
    section.createEl("p", { text: model.confirmedRecovery ? l("Восстановить последнюю проверенную копию журнала? Повреждённые данные сохранятся отдельно. Последнее неподтверждённое действие могло не сохраниться.",
      "Restore the last verified journal copy? Damaged data will be preserved separately. The last unconfirmed action may be absent.") : t("@recall.confirm-description") });
    const controls = section.createDiv({ cls: "veynrel-recall-actions" });
    healthButton(controls, t("@health.cancel"), actions.cancelRecovery, "recall-cancel-recovery", model.busy);
    healthButton(controls, t("@recall.confirm"), actions.confirmRecovery, "recall-confirm-recovery", model.busy).addClass("mod-warning");
    return () => {};
  }
  if (model.mode === "recovery") {
    const recovery = section.createEl("section", { cls: "veynrel-health-recovery" });
    recovery.createEl("h2", { text: model.recoveryTitle });
    recovery.createEl("p", { text: model.confirmedRecovery ? l("Доступна проверенная копия журнала.", "A verified copy of the journal is available.") : t("@recall.recovery-description") });
    const controls = recovery.createDiv({ cls: "veynrel-recall-actions" });
    if (model.retry) healthButton(controls, t("@recall.retry"), actions.retry, "recall-retry", model.busy);
    if (model.canRecover) healthButton(controls, t("@recall.recover"), actions.recover, "recall-recover", model.busy);
    // Preserve the failed card/answer in the surface while its storage is blocked. Ratings cannot run.
    if (!model.session?.card) return () => {};
  }
  if (model.facets && actions.scope && model.mode !== "recovery" && !model.session) {
    const filters = section.createDiv({ cls: "veynrel-recall-filters" });
    const scope = model.scope ?? {};
    const select = (key: keyof RecallScope, label: string, options: [string, string][]) => {
      const field = filters.createEl("label", { text: t(label) });
      const input = field.createEl("select", { attr: { "aria-label": t(label), "data-recall-filter": key } });
      for (const [value, text] of options) input.createEl("option", { text, value });
      input.value = scope[key] ?? "*"; input.disabled = model.busy;
      input.addEventListener("change", () => actions.scope?.({ ...scope,
        ...(key === "kind" ? { language: undefined, path: undefined, direction: undefined } : {}), [key]: input.value === "*" ? undefined : input.value }));
    };
    if (scope.kind !== "vocabulary" && model.facets.languages.length && !scope.path)
      healthButton(filters, t("@recall.topics.vocabulary"), () => actions.scope?.({ ...scope, kind: "vocabulary" }), "recall-vocabulary", model.busy);
    select("kind", "@recall.topics.mode", [["*", t("@recall.topics.all")], ["study", t("@recall.topics.study")], ["vocabulary", t("@recall.topics.vocabulary")]]);
    select("tag", "@recall.topics.tag", [["*", t("@recall.topics.all")], ["", t("@recall.topics.untagged")], ...model.facets.tags.map(tag => [tag, `#${tag}`] as [string, string])]);
    if (scope.kind === "vocabulary") {
      if (actions.vocabulary) {
        const directions = section.createDiv({cls:"veynrel-recall-actions"});
        for (const [direction, name] of [["forward", l("Слово → перевод", "Term → translation")],
          ["reverse", l("Перевод → слово", "Translation → term")]] as const) {
          healthButton(directions, l("Начать · ", "Start · ") + name, () =>
            actions.vocabulary?.({ ...scope, direction }), "recall-" + direction, model.busy);
        }
        if (scope.direction) healthButton(directions,l("Оба направления", "Both directions"),
          () => actions.scope?.({ ...scope, direction: undefined }), "recall-both", model.busy);
      }
      select("language", "@recall.topics.language", [["*", t("@recall.topics.all")], ...model.facets.languages.map(value => [value, value] as [string, string])]);
      select("path", "@recall.topics.dictionary", [["*", t("@recall.topics.all")], ...model.facets.paths.map(value => [value, value] as [string, string])]);
      if (!model.session) {
        const help = section.createEl("details"); help.createEl("summary", { text: t("@recall.topics.template") });
        help.createEl("p", { text: t("@recall.topics.template-help") });
        help.createEl("pre").createEl("code").textContent = VOCABULARY_TEMPLATE;
      }
    }
    if (scope.path && scope.kind !== "vocabulary") {
      healthButton(filters, scope.path + " ×", () => actions.scope?.({ ...scope, path: undefined }), "recall-clear-path", model.busy)
        .setAttribute("aria-label", l("Снять фильтр заметки · ", "Clear note filter · ") + scope.path);
    }
  }
  if (model.sourceIssue) section.createEl("p", { text: `${t("@recall.topics.invalid-source")} ${model.sourceIssue.path}${model.sourceIssue.line ? `:${model.sourceIssue.line}` : ""}`, cls: "veynrel-recall-source", attr: { role: "status" } });
  if (model.session?.card) {
    const session = model.session, card = model.session.card;
    const review = section.createEl("section", { cls: "veynrel-recall-review", attr: { "aria-label": t("@recall.review") } });
    let response = actions.draft?.id === card.id ? actions.draft.value : "";
    const head = review.createDiv({ cls: "veynrel-lesson-head" });
    head.createEl("strong", { text: scopeCaption(model.scope) || session.topic || t("@ux.recall") });
    if (actions.pause) healthButton(head, l("На паузу", "Pause session"), () => actions.pause?.(card.id, response), "recall-pause-home", model.busy || model.mode === "recovery");
    if (session.planned) {
      head.createSpan({ text: (session.reviewed + 1) + " / " + session.planned });
      review.createEl("progress", { attr: { max: String(session.planned), value: String(session.reviewed), "aria-label": session.count } });
    }
    if (card.vocabulary) review.createEl("p", { text: card.vocabulary.direction === "forward"
      ? `${card.vocabulary.language} → ${card.vocabulary.translationLanguage}` : `${card.vocabulary.translationLanguage} → ${card.vocabulary.language}` });
    review.createEl("p", { text: session.count, cls: "veynrel-health-muted" });
    const question = review.createEl("section", { attr: { "aria-label": t("@recall.question") } });
    question.createEl("h2", { text: card.question, attr: { tabindex: "-1", dir: "auto", "data-recall-question": "true" } });
    healthButton(review, `${t("@recall.from")} ${card.path}`, actions.source, "recall-source").addClass("veynrel-quiet", "veynrel-recall-source");
    if (session.revealed && card.answer !== undefined) {
      const answer = review.createEl("section", { cls: "veynrel-recall-answer", attr: { "aria-label": t("@recall.answer") } });
      answer.createEl("h2", { text: t("@recall.answer"), attr: { tabindex: "-1", "data-recall-answer": "true" } });
      if (card.exercise?.response) answer.createEl("p", { text: l("Ваш ответ · ", "Your answer · ") + card.exercise.response });
      answer.createEl("p", { text: card.answer, attr: { dir: "auto" } });
      if (card.exercise?.example) answer.createEl("p", { text: card.exercise.example });
      if (card.exercise?.matched !== undefined) answer.createEl("p", { text: card.exercise.matched ?
        l("Текст совпал. Оцените себя.", "Text matched. Grade yourself.") :
        l("Текст отличается. Сверьте смысл сами.", "Text differs. Check the meaning yourself.") });
      const ratings = review.createDiv({ cls: "veynrel-recall-ratings", attr: { "aria-label": t("@recall.rate") } });
      for (const [index, preview] of (session.previews ?? []).entries()) {
        const button = healthButton(ratings, "", () => actions.rate(preview.rating), `recall-${preview.rating}`, model.busy || model.mode === "recovery");
        button.setAttribute("title", preview.help);
        button.createSpan({ text: preview.label, cls: "veynrel-recall-rating-label" });
        button.createEl("kbd", { text: String(index + 1), attr: { "aria-hidden": "true" } });
        button.createSpan({ text: preview.interval, cls: "veynrel-recall-interval" });
      }
    } else {

      if (card.exercise?.options) {
        const group = review.createEl("fieldset");
        group.createEl("legend", { text:l("Выберите ответ", "Choose an answer") });
        for (const option of card.exercise.options) {
          const label = group.createEl("label",{cls:"veynrel-recall-choice"});
          const radio = label.createEl("input",{type:"radio",attr:{name:"recall-"+card.id}});
          radio.checked = response === option;
          radio.onchange = () => { response = option; };
          label.createSpan({text:option});
        }
      } else if (card.exercise) {
        const prompt = card.exercise.type === "practice" ? l("Объясните своими словами", "Explain in your own words") : l("Введите ответ", "Type your answer");
        const field = review.createEl("textarea",{placeholder:prompt,attr:{"aria-label":prompt,maxlength:"2000"}});
        field.value = response;
        field.dir = "auto";
        field.oninput = () => { response = field.value; };
      }
      healthButton(review, t("@recall.show-answer"), () => actions.reveal(response), "recall-reveal", model.busy || model.mode === "recovery", true);
    }
    healthButton(review, t("@recall.back"), actions.back, "recall-back").addClass("veynrel-quiet", "veynrel-recall-back");
    const keydown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing || model.busy || model.mode === "recovery" || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.repeat ||
        !review.contains(review.ownerDocument.activeElement)) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox']")) return;
      if (!session.revealed) {
        if (event.key === " " && target?.getAttribute("data-recall-question")) {
          event.preventDefault();
          review.querySelector<HTMLButtonElement>('[data-health-action="recall-reveal"]')?.click();
        }
        return;
      }
      const rating = ({ "1": "again", "2": "hard", "3": "good", "4": "easy" } as Record<string, RecallRating>)[event.key];
      const button = rating ? review.querySelector<HTMLButtonElement>(`[data-health-action="recall-${rating}"]`) : null;
      if (button && !button.disabled) { event.preventDefault(); button.click(); }
    };
    review.addEventListener("keydown", keydown);
    const stop = !session.revealed && !model.busy && actions.activity && review.ownerDocument.defaultView ?
      trackAnswer(review,card.id,actions.activity) : undefined;
    return () => {stop?.();review.removeEventListener("keydown", keydown);};
  }
  if (model.mode === "complete") {
    section.addClass("veynrel-finished");
    section.createEl("h2", { text: model.completion });
    section.createEl("p", { text: model.session!.count });
    if (model.nextDue) section.createEl("p", { text: t("@recall.next-at", { date: model.nextDue }) });
    healthButton(section, t("@recall.back"), actions.back, "recall-back").addClass("veynrel-quiet");
    return () => {};
  }
  const overview = section.createDiv({ cls: "veynrel-recall-overview" });
  const controls = overview.createDiv({ cls: "veynrel-recall-actions" });
  if (model.start) healthButton(controls, t("@recall.start"), actions.start, "recall-start", model.busy, true);
  healthButton(controls, t(model.mode === "first-run" ? "@recall.find" : "@recall.refresh"), actions.refresh, "recall-refresh", model.busy, model.mode === "first-run").addClass("veynrel-quiet");
  if (model.policy) {
    const { newLimit, reviewLimit, sessionLimit } = model.policy;
    const cap = (n: number) => n === 10000 ? "∞" : String(n);
    overview.createEl("p", { cls: "veynrel-health-muted", text:
      l("Лимиты за день UTC · новые ", "Daily limits UTC · new ") + cap(newLimit) +
      l(" · повторы ", " · reviews ") + cap(reviewLimit) + l(" · за сессию ", " · per session ") + cap(sessionLimit) });
  }
  if (model.mode === "first-run") overview.createEl("p", { text: t("@recall.first-run"), cls: "veynrel-health-muted" });
  if (model.mode !== "first-run" && model.stats.length) {
    const stats = overview.createEl("dl", { cls: "veynrel-recall-stats" });
    for (const [index, stat] of model.stats.entries()) {
      const item = stats.createDiv({ cls: index === 0 ? "veynrel-recall-due" : "veynrel-recall-secondary" });
      item.createEl("dt", { text: stat.label }); item.createEl("dd", { text: String(stat.value) });
    }
  }
  if (model.mode === "first-run") {
    overview.createEl("p", { text: t("@recall.syntax") });
    const example = overview.createEl("pre").createEl("code");
    example.textContent = "## Flashcards\n\nquestion::answer";
  } else if (model.mode === "empty") {
    overview.createEl("h2", { text: model.emptyTitle });
    overview.createEl("p", { text: t("@recall.empty-help") });
  } else {
    if (!model.start) overview.createEl("p", { text: t("@recall.no-due") });
    if (model.nextDue) overview.createEl("p", { text: t("@recall.next-at", { date: model.nextDue }) });
  }
  if (!model.inventoryEstablished && model.mode !== "first-run") section.createEl("p", { text: t("@recall.inventory-not-established"), cls: "veynrel-health-muted" });
  return () => {};
}

function trackAnswer(review:HTMLElement,id:string,signal:(id:string,active:boolean)=>void) {
  const doc=review.ownerDocument,win=doc.defaultView!;
  let paused=false, closed=false;
  const pulse=()=>{if (!closed) signal(id,!paused && !doc.hidden && doc.hasFocus() && review.isShown() &&
    (doc.activeElement===doc.body || review.contains(doc.activeElement)));};
  const stop=()=>signal(id,false);
  const control=healthButton(review,l("Остановить таймер","Pause timer"),()=>{
    paused=!paused;
    control.setText(paused?l("Запустить таймер","Resume timer"):l("Остановить таймер","Pause timer"));
    control.setAttribute("aria-pressed",String(paused));
    const reveal=review.querySelector<HTMLButtonElement>('[data-health-action="recall-reveal"]');
    if (reveal) reveal.disabled=paused;
    pulse();
  },"recall-answer-pause");
  control.addClass("veynrel-quiet");
  review.createEl("p",{cls:"veynrel-health-muted",text:l(
    "Время до показа ответа хранится локально. Паузы и простой свыше 30 с не считаются.",
    "Answer time stays local. Pauses and idle time beyond 30 seconds are excluded.")});
  const events=["pointerdown","input","keydown","focusin"] as const;
  for(const name of events) review.addEventListener(name,pulse);
  review.addEventListener("focusout",stop);
  doc.addEventListener("visibilitychange",pulse);
  win.addEventListener("blur",stop);
  win.addEventListener("focus",pulse);
  pulse();
  return ()=>{
    closed=true;stop();
    for(const name of events) review.removeEventListener(name,pulse);
    review.removeEventListener("focusout",stop);
    doc.removeEventListener("visibilitychange",pulse);
    win.removeEventListener("blur",stop);
    win.removeEventListener("focus",pulse);
  };
}
