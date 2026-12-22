import { setIcon } from "obsidian";
import { countLabel, localLabel as l, t } from "../../i18n";
import type { RecallProductPort, RecallProductSnapshot } from "../../recall/product/types";
import type { HealthControllerState } from "../obsidian/healthPluginController";
import type { Finding } from "../domain/finding";
import type { SemanticIntelligenceSnapshot } from "../semanticIntelligencePort";
import type { VeynrelToolsPort } from "../toolsPort";
import type { VaultScopeSnapshot } from "../workspace/vaultScope";
import { findingsRoute, type VeynrelHealthRoute } from "./findingsInboxViewModel";
import { findingPresentation } from "./findingPresentation";
import { healthButton } from "./renderHealthHome";
import { renderSearchEntry } from "./renderSearchEntry";
import { recallViewModel, scopeCaption } from "./recallViewModel";

function icon(parent: HTMLElement, name: string) {
  setIcon(parent.createSpan({ cls: "veynrel-home-icon", attr: { "aria-hidden": "true" } }), name);
}

function shortcut(parent: HTMLElement, name: string, label: string, key: string, run: () => void) {
  const button = healthButton(parent, "", run, key);
  button.setAttribute("aria-label", label);
  icon(button, name);
  button.createSpan({ text: label });
  return button;
}

function row(parent: HTMLElement, name: string, label: string, detail: string, key: string, run: () => void) {
  const button = shortcut(parent, name, label, key, run);
  button.addClass("veynrel-today-row");
  button.createEl("small", { text: detail });
  button.setAttribute("aria-label", [label, detail].filter(Boolean).join(" · "));
  icon(button, "chevron-right");
  return button;
}

export function renderOverview(parent: HTMLElement, state: HealthControllerState, findings: readonly Finding[],
  semantic: SemanticIntelligenceSnapshot | undefined, actions: {
    navigate: (route: VeynrelHealthRoute) => void; search: (query: string) => void; setup: () => void;
    study: (limit: number, tag?: string) => void; find: () => void; undo: (id: string) => void;
    history: () => void; repair?: (path: string) => void; compare: () => void; related: () => void;
    menu: (nav: HTMLElement) => void; check: () => void; importCards?: (mode?: "anki") => void;
    incoming?: ReturnType<NonNullable<VeynrelToolsPort["inboxStatus"]>>;
    manual?: () => void; resume: () => void; move?: {path: string; destination: string; open: () => void};
    area: string; scoped: boolean; snapshot?: RecallProductSnapshot; plan?: ReturnType<NonNullable<RecallProductPort["studyPlan"]>>;
  }, query: { value: string }, inventory: VaultScopeSnapshot, loadCounts?: () => void): void {
  const page = parent.createEl("section", { cls: "veynrel-overview" });
  const header = page.createEl("header", { cls: "veynrel-overview-heading" });
  const heading = header.createDiv();
  heading.createEl("h1", { text: t("@workspace.home"), attr: { tabindex: "-1", "data-health-heading": "true" } });
  const area = heading.createDiv({ cls: "veynrel-home-area" });
  area.createSpan({ text: actions.area });
  if (loadCounts) healthButton(area, t("@inbox.show-counts"), loadCounts, "overview-counts");
  else area.createSpan({ text: " · " + countLabel(inventory.paths.length, ["заметка", "заметки", "заметок"], "note")
    + " · " + countLabel(inventory.folders.length, ["папка", "папки", "папок"], "folder") });
  const nav = header.createDiv({ cls: "veynrel-destinations" });
  shortcut(nav, "history", t("@workspace.history"), "overview-history", actions.history);
  shortcut(nav, "layout-grid", t("@workspace.tools"), "overview-tools", () => actions.navigate({ page: "tools" }));
  actions.menu(nav);
  renderSearchEntry(page, semantic, query, actions.search, actions.setup, true);

  const grid = page.createDiv({ cls: "veynrel-today-columns" });
  const section = (name: string, title: string, label: string, key: string, run: () => void) => {
    const box = grid.createEl("section");
    const head = box.createDiv({ cls: "veynrel-home-title" });
    const h = head.createEl("h2");
    icon(h, name);
    h.createSpan({ text: title });
    const more = healthButton(head, label, run, key);
    more.setAttribute("aria-label", title + " · " + label);
    icon(more, "arrow-right");
    return box;
  };
  const { snapshot: s, plan, move, incoming } = actions;
  const model = s && recallViewModel(s);
  const session = s?.session, due = s?.summary?.due ?? 0;
  const limit = s?.policy?.sessionLimit ?? 0;
  const disabled = !model || model.busy || state.busy || state.recovering;
  const library = () => actions.navigate({ page: "recall" });
  const process = () => actions.navigate({ page: "process" });
  const add = l("Добавить карточку", "Add card");
  const manual = !disabled && !session && !actions.scoped && s?.loadState === "ready" ? actions.manual : undefined;
  const study = section("gallery-vertical-end", t("@ux.recall"), l("Библиотека", "Library"), "overview-recall", library);
  study.addClass("veynrel-today");
  const copy = study.createDiv({ cls: "veynrel-home-focus" });
  const title = copy.createEl("strong");
  const detail = copy.createEl("small");
  const controls = study.createDiv({ cls: "veynrel-today-actions" });
  const primary = (label: string, go: () => void, glyph = "play") => {
    const button = shortcut(controls, glyph, label, "overview-study", go);
    button.addClass("mod-cta");
    button.disabled = disabled;
  };
  const scope = scopeCaption(s?.scope);
  if (!model || model.mode === "loading") {
    title.setText(t("@recall.loading"));
  } else if (model.mode === "recovery" || model.mode === "confirm" || s?.confirmedRecovery) {
    title.setText(model.recoveryTitle);
    detail.setText(t("@recall.recovery-description"));
    primary(l("Проверить хранилище", "Check storage"), library, "shield-alert");
  } else if (actions.scoped) {
    title.setText(actions.area);
    detail.setText(t("@workspace.global-queue"));
    primary(t("@overview.open-recall"), library, "arrow-right");
  } else if (session?.card) {
    title.setText(l("Занятие на паузе", "Session in progress"));
    detail.setText([scope || session.topic, session.card.path, model.session?.count].filter(Boolean).join(" · "));
    primary(l("Продолжить", "Resume"), actions.resume);
  } else if (session?.complete) {
    title.setText(model.completion);
    primary(t("@overview.open-recall"), library, "arrow-right");
  } else if (plan?.available) {
    const cards = countLabel(plan.available, ["карточка", "карточки", "карточек"], "card");
    const split = cards.indexOf(" ");
    title.createSpan({ text: cards.slice(0, split), cls: "veynrel-home-number" });
    title.createSpan({ text: cards.slice(split) });
    detail.setText([scope, due === plan.available ? l("По сроку сегодня", "Due today") :
      l("Доступно ", "Available ") + plan.available + l(" · По сроку ", " · Due ") + due,
      plan.topics.length ? countLabel(plan.topics.length, ["тема", "темы", "тем"], "topic") : ""].filter(Boolean).join(" · "));
    const picker = controls.createDiv({ cls: "veynrel-home-limit" });
    const size = picker.createEl("select", { attr: { "aria-label": l("Лимит на это занятие", "Limit for this session"), "data-study-size": "true", "data-health-action": "overview-size" } });
    icon(picker, "chevron-down");
    const maximum = Math.min(plan.available, limit);
    for (const n of [maximum, 5, 10, 20].filter((v, i) => !i || v < maximum)) {
      size.createEl("option", { value: String(n), text: l("До ", "Up to ") + n });
    }
    primary(l("Начать занятие", "Start session"), () => actions.study(Number(size.value) || maximum));
  } else if (model.busy) {
    title.setText(model.status ?? t("@recall.loading"));
  } else if (s?.summary?.active || scope) {
    title.setText(due ? l("Нет доступных карточек", "No cards available")
      : s?.summary?.active ? l("Всё повторено", "All caught up") : model.emptyTitle);
    detail.setText([scope, due ? l("Лимит или пауза · По сроку ", "Limit or suspension · Due ") + due :
      model.nextDue ? t("@recall.next-at", { date: model.nextDue }) : ""].filter(Boolean).join(" · "));
    if (manual && !due) shortcut(controls, "plus", add, "overview-add", manual);
    else primary(t("@overview.open-recall"), library, "arrow-right");
  } else {
    title.setText(s?.inventoryEstablished ? model.emptyTitle : l("Первое занятие", "First session"));
    detail.setText(l("Найдите карточки в своих заметках", "Find cards in your notes"));
    primary(t("@recall.find"), actions.find, "search");
  }
  if (s?.error === "source" && !session) copy.createEl("small", {text: l("Один из источников недоступен. Проверьте карточки в библиотеке.", "One source is unavailable. Check your cards in the library."), attr:{role:"status"}});
  else if (model?.error || s?.inventoryResult?.complete === false) copy.createEl("small", { text: model?.status, attr: { role: "status" } });
  if (s?.undoId && !disabled && !actions.scoped && s.loadState === "ready") {
    const id = s.undoId;
    healthButton(copy, l("Отменить оценку", "Undo grade"), () => actions.undo(id), "overview-undo");
  }

  const open = l("Открыть", "Open");
  const inbox = section("inbox", t("@polish.catalog.material-inbox"), open, "overview-inbox", () => actions.navigate({ page: "material-inbox" }));
  const material = inbox.createDiv({ cls: "veynrel-home-focus" });
  const transfer = inbox.createDiv({ cls: "veynrel-today-actions" });
  if (move) {
    const folder = (path: string) => path.split("/").slice(0, -1).join("/") || l("Корень", "Vault root");
    material.createEl("strong", { text: move.path.split("/").pop() });
    material.createEl("small", { text: folder(move.path) + " → " +
      (move.path.split("/").pop() === move.destination.split("/").pop() ? folder(move.destination) : move.destination), attr: { dir: "ltr" } });
    const links = transfer.createEl("small");
    icon(links, "link");
    links.createSpan({ text: l("Ссылки в плане", "Links in plan") });
    const review = healthButton(transfer, l("Проверить перенос", "Review move"), move.open, "overview-transfer", state.busy || state.recovering);
    icon(review, "arrow-right");
  } else if (incoming === "pending" || incoming === "storage-error") {
    material.createEl("strong", { text: l("Нужна сверка", "Review required") });
    material.createEl("small", { text: l("Проверьте журнал перед новой записью", "Check the journal before writing again") });
    healthButton(transfer, l("Открыть историю", "Review history"), actions.history, "overview-reconcile");
  } else {
    material.createEl("strong", { text: incoming === "ready" ? l("Нет готовых переносов", "No moves ready")
      : incoming === "setup" ? l("Настройте входящие", "Set up Inbox") : incoming === "loading" ? l("Загрузка…", "Loading…") : l("Разбор заметок", "Organize notes") });
    material.createEl("small", { text: incoming === "ready" ? l("Откройте входящие, чтобы выбрать заметку", "Open Inbox to choose a note")
      : l("Откройте входящие для проверки планов", "Open Inbox to check for plans") });
    shortcut(transfer, "folder", t("@polish.catalog.process"), "overview-process", process);
  }

  const available = !actions.scoped && plan?.topics.length ? plan.topics : [];
  const topics = section("layers", l("Мои темы", "My topics"), l("Все темы", "All topics"), "all-topics", () => {
    if (available.length <= 3) return library();
    topics.querySelector('[data-health-action="all-topics"]')?.remove();
    available.slice(3).forEach((topic, i) => addTopic(topic, i + 3));
    topics.querySelector<HTMLElement>('[data-health-action="overview-topic-3"]')?.focus();
  });
  const addTopic = (topic: {tag: string; available: number}, i: number) => {
    const n = Math.min(limit, topic.available);
    const button = row(topics, "tag", topic.tag.replace(/^flashcards\//iu, ""), String(topic.available),
      "overview-topic-" + i, () => actions.study(n, topic.tag));
    button.setAttribute("data-study-topic", topic.tag);
    button.setAttribute("aria-label", topic.tag + l(" · Доступно ", " · Available ") + topic.available + l(" · Начать до ", " · Start up to ") + n);
    button.disabled = disabled || !n;
  };
  if (available.length) available.slice(0, 3).forEach(addTopic);
  else if (plan && !plan.available && !scope && !actions.scoped && s?.facets?.tags.length) {
    const tags = s.facets.tags;
    tags.slice(0, 4).filter(tag => tags.length === 1 || tag.toLowerCase() !== "flashcards").slice(0, 3)
      .forEach((tag, i) => addTopic({tag, available: 0}, i));
  } else if (!session && !actions.scoped && plan && !s?.totalActive) {
    row(topics, "search", l("Найти темы в заметках", "Find topics in notes"), "", "overview-find", actions.find).disabled = disabled;
    if (manual) row(topics, "square-plus", l("Создать карточку", "Create card"), "", "overview-create", manual);
    if (actions.importCards) row(topics, "folder-input", l("Импортировать карточки", "Import cards"), "", "overview-import", () => actions.importCards?.()).disabled = disabled;
  } else row(topics, "tags", scope || l("Выбрать тему в библиотеке", "Choose a topic in the library"), "", "overview-filter", library);

  const check = section("list-checks", t("@ux.check"), open, "overview-check", () => actions.navigate({ page: "health" }));
  const finding = findings.find(f => f.state === "open" && f.type === "broken-link") ?? findings.find(f => f.state === "open");
  if (finding) {
    const path = finding.notePaths[0];
    const repair = path && finding.type === "broken-link" && actions.repair;
    row(check, repair ? "link-2-off" : "file-search", repair ? t("@localNote.repair") : findingPresentation(finding).title,
      path ?? "", "overview-finding-0", () => repair ? repair(path) : actions.navigate(findingsRoute({ selectedFindingId: finding.id })));
  } else {
    row(check, "link", l("Проверить заметки", "Check notes"), state.busy ? l("Проверка…", "Checking…")
      : state.snapshot?.lastLocalScan ? l("Открытых находок нет", "No open findings") : l("Первый запуск", "First run"),
    "overview-health", actions.check).disabled = state.busy || state.recovering || state.savingPreferences;
  }
  row(check, "columns-2", l("Сверка карточек", "Compare cards"), "", "compare", actions.compare).disabled = disabled || !!session || !s?.summary?.active;
  row(check, "scan", t("@workspace.process"), "", "overview-batch", process);
  const footer = page.createDiv({ cls: "veynrel-home-quick" });
  const unavailable = !!session || disabled || s?.loadState !== "ready";
  shortcut(footer, "square-plus", add, "overview-manual", manual ?? library).disabled = unavailable;
  if (actions.importCards) shortcut(footer, "file-input", l("Импорт текста Anki", "Import Anki text"), "overview-anki",
    () => actions.importCards?.("anki")).disabled = unavailable;
  shortcut(footer, "git-fork", t("@followup.semantic.neighborhood"), "related", actions.related);
  shortcut(footer, "compass", t("@ux.semantic"), "overview-semantic", () => actions.navigate({ page: "semantic" }));
}
