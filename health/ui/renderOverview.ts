import { setIcon } from "obsidian";
import { dateLocale, localLabel as l, t } from "../../i18n";
import type { RecallProductPort, RecallProductSnapshot } from "../../recall/product/types";
import type { HealthControllerState } from "../obsidian/healthPluginController";
import type { Finding } from "../domain/finding";
import type { SemanticIntelligenceSnapshot } from "../semanticIntelligencePort";
import type { VaultScopeSnapshot } from "../workspace/vaultScope";
import { findingsRoute, type VeynrelHealthRoute } from "./findingsInboxViewModel";
import { findingPresentation } from "./findingPresentation";
import { healthButton } from "./renderHealthHome";
import { renderSearchEntry } from "./renderSearchEntry";
import { recallViewModel, scopeCaption } from "./recallViewModel";

export function renderOverview(parent: HTMLElement, state: HealthControllerState, findings: readonly Finding[],
  semantic: SemanticIntelligenceSnapshot | undefined, actions: {
    navigate: (route: VeynrelHealthRoute) => void; search: (query: string) => void; setup: () => void;
    study: (limit: number, tag?: string) => void; find: () => void; undo: (id: string) => void;
    history: () => void; repair?: (path: string) => void; compare: () => void; related: () => void;
    manual?: () => void; resume: () => void; move?: {path: string; destination: string; open: () => void};
    area: string; scoped: boolean; snapshot?: RecallProductSnapshot; plan?: ReturnType<NonNullable<RecallProductPort["studyPlan"]>>;
  }, query: { value: string }, inventory: VaultScopeSnapshot, loadCounts?: () => void): void {
  const page = parent.createEl("section", { cls: "veynrel-overview" });
  const nav = page.createEl("nav", { cls: "veynrel-destinations", attr: { "aria-label": "Veynrel" } });
  for (const [key, title, glyph, route] of [
    ["recall", t("@ux.recall"), "gallery-vertical-end", "recall"],
    ["check", t("@ux.check"), "list-checks", "health"],
    ["inbox", t("@polish.catalog.material-inbox"), "inbox", "material-inbox"],
    ["semantic", t("@ux.semantic"), "network", "semantic"],
    ["tools", t("@workspace.tools"), "layout-grid", "tools"],
  ] as const) {
    const button = healthButton(nav, "", () => actions.navigate({ page: route }), "overview-" + key);
    setIcon(button.createSpan({ attr: { "aria-hidden": "true" } }), glyph);
    button.createSpan({ text: title });
  }
  const header = page.createEl("header", { cls: "veynrel-overview-heading" });
  const heading = header.createDiv();
  heading.createEl("h1", { text: t("@workspace.home"), attr: { tabindex: "-1", "data-health-heading": "true" } });
  heading.createEl("small", { text: actions.area });
  if (loadCounts) healthButton(heading, t("@inbox.show-counts"), loadCounts, "overview-counts").addClass("veynrel-quiet");
  else heading.createEl("small", { text: t("@visual.inventory", { notes: inventory.paths.length, folders: inventory.folders.length }) });
  renderSearchEntry(header, semantic, query, actions.search, actions.setup);

  const { snapshot: s, plan } = actions;
  const model = s && recallViewModel(s);
  const open = findings.filter(f => f.state === "open");
  const repairIndex = open.findIndex(f => f.type === "broken-link");
  if (repairIndex > 0) open.unshift(...open.splice(repairIndex, 1));
  const session = s?.session, due = s?.summary?.due ?? 0;
  const limit = s?.policy?.sessionLimit ?? 0;
  const disabled = !model || model.busy || state.busy || state.recovering;
  const library = () => actions.navigate({ page: "recall" });
  const hero = page.createEl("section", { cls: "veynrel-today" });
  const copy = hero.createDiv();
  const caption = copy.createEl("small");
  const title = copy.createEl("h2");
  const detail = copy.createEl("p");
  const controls = copy.createDiv({ cls: "veynrel-today-actions" });
  const primary = (label: string, go: () => void) => healthButton(controls, label, go, "overview-study", disabled, true);
  const scope = scopeCaption(s?.scope);
  caption.setText(scope || t("@ux.recall"));
  if (!model || model.mode === "loading") {
    title.setText(t("@recall.loading"));
  } else if (model.mode === "recovery" || model.mode === "confirm" || s?.confirmedRecovery) {
    title.setText(model.recoveryTitle);
    detail.setText(t("@recall.recovery-description"));
    primary(l("Проверить хранилище", "Check storage"), library);
  } else if (actions.scoped) {
    title.setText(actions.area);
    detail.setText(t("@workspace.global-queue"));
    primary(t("@overview.open-recall"), library);
  } else if (session?.card) {
    title.setText(l("Занятие на паузе", "Session in progress"));
    detail.setText([session.topic, session.card.path, model.session?.count].filter(Boolean).join(" · "));
    primary(l("Продолжить", "Resume"), actions.resume);
  } else if (session?.complete) {
    title.setText(model.completion);
    primary(t("@overview.open-recall"), library);
  } else if (plan?.available) {
    caption.setText([t("@recall.due"), scope].filter(Boolean).join(" · "));
    title.setText(l("Доступно · ", "Available · ") + plan.available);
    const size = controls.createEl("select", { attr: { "aria-label": l("Лимит на это занятие", "Limit for this session"), "data-study-size": "true" } });
    const maximum = Math.min(plan.available, limit);
    for (const n of [maximum, 5, 10, 20].filter((v, i) => !i || v < maximum)) {
      size.createEl("option", { value: String(n), text: l("До ", "Up to ") + n });
    }
    const describe = () => detail.setText([l("По сроку · ", "Due · ") + due,
      plan.topics.length ? l("Тем · ", "Topics · ") + plan.topics.length : "",
      l("В занятии до ", "Session up to ") + (Number(size.value) || maximum)].filter(Boolean).join("  ·  "));
    size.addEventListener("change", describe);
    describe();
    primary(l("Начать занятие", "Start session"), () => actions.study(Number(size.value) || maximum));
  } else if (model.busy) {
    title.setText(model.status ?? t("@recall.loading"));
  } else if (s?.summary?.active || scope) {
    title.setText(due ? l("Достигнут лимит или карточки на паузе", "Limit reached or cards suspended")
      : s?.summary?.active ? t("@recall.caught-up") : model.emptyTitle);
    if (model.nextDue) detail.setText(t("@recall.next-at", { date: model.nextDue }));
    primary(t("@overview.open-recall"), library);
  } else if (open.length) {
    title.setText(t("@overview.open") + " · " + open.length);
    detail.setText(findingPresentation(open[0]).title);
    primary(t("@visual.review-findings"), () => actions.navigate(findingsRoute({ selectedFindingId: open[0].id })));
  } else {
    title.setText(l("Пока нет карточек", "No cards yet"));
    detail.setText(l("Найдите вопросы и ответы в заметках. Проверка выполняется на устройстве.", "Find questions and answers in your notes on this device."));
    primary(t("@recall.find"), actions.find);
  }
  if (s?.error === "source" && !session) copy.createEl("p", {text: l("Один из источников недоступен. Проверьте карточки в библиотеке.", "One source is unavailable. Check your cards in the library."), attr:{role:"status"}});
  else if (model?.error || s?.inventoryResult?.complete === false) copy.createEl("p", { text: model?.status, attr: { role: "status" } });
  if (s?.undoId && !disabled && !actions.scoped && s.loadState === "ready") {
    const id = s.undoId;
    healthButton(copy, l("Отменить оценку", "Undo grade"), () => actions.undo(id), "overview-undo").addClass("veynrel-quiet");
  }

  const columns = page.createDiv({ cls: "veynrel-today-columns" });
  const row = (box: HTMLElement, title: string, description: string, icon: string, key: string, run: () => void) => {
    const button = healthButton(box, "", run, "overview-" + key);
    button.addClass("veynrel-today-row");
    setIcon(button.createSpan({ cls: "veynrel-cover", attr: { "aria-hidden": "true" } }), icon);
    const label = button.createSpan();
    label.createEl("strong", { text: title });
    label.createEl("small", { text: description });
    setIcon(button.createSpan({ attr: { "aria-hidden": "true" } }), "chevron-right");
    return button;
  };
  if (plan?.topics.length && !actions.scoped) {
    const topics = columns.createEl("section");
    const head = topics.createDiv();
    head.createEl("h2", { text: l("Мои темы", "My topics") });
    if (plan.topics.length > 3) {
      const more = healthButton(head, l("Все темы", "All topics"), () => {
        more.remove();
        for (const [i, topic] of plan.topics.entries()) if (i >= 3) addTopic(i, topic);
        topics.querySelector<HTMLElement>('[data-health-action="overview-topic-3"]')?.focus();
      }, "all-topics");
      more.addClass("veynrel-quiet");
    } else healthButton(head, l("Все темы", "All topics"), library, "all-topics").addClass("veynrel-quiet");
    const addTopic = (i: number, topic: typeof plan.topics[number]) => {
      const n = Math.min(limit, topic.available);
      const button = row(topics, topic.tag.replace(/^flashcards\//iu, ""), l("Доступно · ", "Available · ") + topic.available + l(" · начать до ", " · start up to ") + n,
        ["mountain", "waves", "orbit"][Array.from(topic.tag).reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 0) % 3],
        "topic-" + i, () => actions.study(n, topic.tag));
      button.setAttribute("data-study-topic", topic.tag);
      button.disabled = disabled;
    };
    plan.topics.slice(0, 3).forEach((topic, i) => addTopic(i, topic));
  }
  const attention = columns.createEl("section");
  const head = attention.createDiv();
  const move = actions.move;
  head.createEl("h2", { text: open.length || move ? l("Требуют внимания", "Needs attention") : l("Проверка заметок", "Note check") });
  healthButton(head, t("@visual.review-findings"), () => actions.navigate(findingsRoute()), "findings").addClass("veynrel-quiet");
  if (move) row(attention, l("Проверить перенос", "Review move"), move.path + " → " + move.destination,
    "folder-input", "transfer", move.open).disabled = state.busy || state.recovering;
  if (!open.length && !move) {
    const date = state.snapshot?.lastLocalScan?.completedAt;
    row(attention, date ? t("@overview.open") + " · 0" : t("@overview.not-checked"),
      date ? t("@visual.observed", { date: new Intl.DateTimeFormat(dateLocale(), { dateStyle: "short", timeStyle: "short" }).format(date) })
        : l("Найти разорванные ссылки и дубликаты", "Find broken links and duplicates"), "list-checks", "health", () => actions.navigate({ page: "health" }));
  }
  for (const [i, finding] of open.slice(0, 3).entries()) {
    const path = finding.notePaths[0];
    const repair = path && finding.type === "broken-link" && actions.repair;
    row(attention, repair ? t("@localNote.repair") : findingPresentation(finding).title,
      path ?? findingPresentation(finding).title, repair ? "link-2-off" : "file-search", "finding-" + i,
      () => repair ? repair(path) : actions.navigate(findingsRoute({ selectedFindingId: finding.id })));
  }
  const footer = page.createDiv({ cls: "veynrel-today-actions" });
  if (actions.manual && !disabled && !session && !actions.scoped && s?.loadState === "ready")
    healthButton(footer, l("Добавить карточку", "Add card"), actions.manual, "overview-manual");
  if (s?.summary?.active && !session) healthButton(footer, l("Сверка карточек", "Compare cards"), actions.compare, "compare");
  healthButton(footer, t("@followup.semantic.neighborhood"), actions.related, "related");
  healthButton(footer, t("@workspace.process"), () => actions.navigate({ page: "process" }), "overview-batch");
  healthButton(footer, t("@workspace.history"), actions.history, "overview-history");
}
