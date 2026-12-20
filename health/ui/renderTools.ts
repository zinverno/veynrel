import { FuzzySuggestModal, setIcon, type App, type FuzzyMatch } from "obsidian";
import { localLabel, t } from "../../i18n";
import type { VeynrelToolAction } from "../toolsPort";
import { healthButton } from "./renderHealthHome";
import type { CatalogItem, CatalogPage, toolsViewModel } from "./toolsViewModel";
import { ToolExplanationModal } from "./toolExplanationModal";

export interface ToolsState { selected?: string; query?: string; list?: boolean }
let ringSequence = 0;

export function renderTools(parent: HTMLElement, model: ReturnType<typeof toolsViewModel>,
  launch: (action: VeynrelToolAction) => void, navigate: (page: CatalogPage) => void, state: ToolsState,
  app: App, available: (tool: CatalogItem) => boolean, compare?: () => void): void {
  const home = parent.createEl("section", { cls: "veynrel-tools" });
  const items = model.groups.flatMap(group => group.tools.map(tool => ({ ...tool, category: group.title })));
  type Item = typeof items[number];
  const header = home.createDiv({ cls: "veynrel-tools-header" });
  header.createEl("h1", { text: model.title, attr: { tabindex: "-1", "data-health-heading": "true" } });
  const field = header.createDiv({ cls: "veynrel-tools-search" });
  setIcon(field.createSpan({ attr: { "aria-hidden": "true" } }), "search");
  const search = field.createEl("input", { type: "search", placeholder: t("@visual.ring-search"),
    attr: { "data-health-action": "tool-search", "aria-label": t("@visual.ring-search") } });
  search.value = state.query ?? "";
  const modes = header.createDiv({ cls: "veynrel-tools-modes" });
  const wheelMode = healthButton(modes, t("@visual.ring-wheel"), () => { state.list = false; search.value = ""; filter(); }, "tool-wheel");
  const listMode = healthButton(modes, t("@visual.ring-list"), () => { state.list = true; filter(); }, "tool-list");
  const stage = home.createDiv({ cls: "veynrel-tools-stage" });
  const wheel = stage.createDiv({ cls: "veynrel-tool-wheel" });
  const svg = wheel.createSvg("svg", { attr: { viewBox: "0 0 600 600", role: "group" } });
  const ringId = `veynrel-ring-${++ringSequence}`;
  svg.setAttribute("aria-labelledby", ringId);
  svg.createSvg("title", { attr: { id: ringId } }).textContent = t("@overview.tool-ring");
  const center = wheel.createDiv({ cls: "veynrel-tool-center", attr: { "aria-hidden": "true" } });
  const emblem = center.createSpan(), name = center.createEl("h2"), count = center.createEl("p");
  const list = stage.createDiv({ cls: "veynrel-tool-list" });
  const empty = list.createDiv({ cls: "veynrel-tool-empty" });
  empty.createEl("p", { text: t("@visual.ring-empty"), attr: { role: "status" } });
  healthButton(empty, t("@visual.ring-clear"), () => { search.value = ""; filter(); search.focus(); }, "tool-clear");
  const preview = stage.createDiv({ cls: "veynrel-tool-preview" });
  const info = preview.createDiv({ attr: { "aria-live": "polite", "aria-atomic": "true" } });
  const glyph = info.createSpan({ cls: "veynrel-tool-emblem", attr: { "aria-hidden": "true" } });
  const category = info.createEl("small"), title = info.createEl("h2"), description = info.createEl("p");
  const effect = preview.createEl("p", { cls: "veynrel-tool-effect" });
  const unavailable = t("@visual.ring-unavailable");
  const current = () => items.find(tool => tool.key === state.selected);
  let temporary: Item | undefined;
  let explanation: ToolExplanationModal | undefined;
  const open = (tool: Item, origin: HTMLElement): void => {
    if (!home.isConnected || explanation?.isShowing || !available(tool) || current() !== tool) return;
    explanation = new ToolExplanationModal(app, tool, origin, () => {
      if (!home.isConnected || current() !== tool || !available(tool)) return;
      if (tool.action) launch(tool.action);
      else if (tool.page) navigate(tool.page);
    });
    explanation.open();
  };
  const button = healthButton(preview, "", () => {
    const tool = current();
    if (tool && (!temporary || tool === temporary)) open(tool, button);
  }, "tool-open-selected", true, true);
  const rows: { tool: Item; hit: SVGElement; row: HTMLElement; select: HTMLButtonElement; detail: HTMLElement }[] = [];
  const show = (hover?: Item): void => {
    temporary = hover;
    const selected = current(), tool = hover ?? selected;
    const pinned = !!selected && tool === selected;
    setIcon(glyph, tool?.icon ?? "mouse-pointer-2");
    category.textContent = tool ? [tool.category, t(pinned ? "@visual.ring-selected" : "@visual.ring-preview")].join(" · ") : model.title;
    title.textContent = tool?.title ?? t("@visual.ring-preview");
    description.textContent = tool?.description ?? t("@visual.ring-hint");
    effect.textContent = tool ? available(tool) ? tool.effect : unavailable : model.description;
    button.disabled = !pinned || !tool || !available(tool);
    button.setText(t(tool && !pinned ? "@visual.choose-tool" : "@followup.open-tool"));
    for (const entry of rows) entry.hit.setAttribute("data-preview", String(entry.tool === hover));
  };
  const selectTool = (tool?: Item): void => {
    state.selected = tool && available(tool) ? tool.key : undefined;
    const selected = current();
    for (const entry of rows) {
      const active = entry.tool === selected;
      entry.hit.setAttribute("aria-pressed", String(active));
      entry.select.setAttribute("aria-pressed", String(active));
      entry.detail.hidden = !active;
    }
    setIcon(emblem, selected?.icon ?? "layout-grid");
    name.textContent = selected?.title ?? t("@visual.choose-tool");
    count.textContent = selected ? t("@visual.ring-selected") : t("@visual.ring-count", { count: items.filter(available).length, total: items.length });
    show(tool && !selected ? tool : undefined);
  };
  const point = (angle: number, r: number) => `${300 + r * Math.cos(angle)},${300 + r * Math.sin(angle)}`;
  const step = Math.PI * 2 / items.length;
  for (const [i, tool] of items.entries()) {
    const angle = i * step - Math.PI / 2, start = angle - step / 2 + .009, end = angle + step / 2 - .009;
    const hit = svg.createSvg("path", { cls: "veynrel-tool-hit", attr: {
      d: `M${point(start,296)} A296,296 0 0 1 ${point(end,296)} L${point(end,151)} A151,151 0 0 0 ${point(start,151)} Z`,
      role: "button", tabindex: i === 0 ? "0" : "-1", "aria-labelledby": `${ringId}-${i}`, "data-tool-segment": tool.key,
      "data-health-action": `segment-${tool.key}`, "aria-disabled": String(!available(tool)),
    } });
    // Obsidian's aria-label tooltip assumes HTMLElement.isShown, which SVG paths lack.
    hit.createSvg("title", { attr: { id: `${ringId}-${i}` } }).textContent = `${tool.title}. ${available(tool) ? tool.summary : unavailable}`;
    const label = wheel.createDiv({ cls: "veynrel-tool-label", attr: { "aria-hidden": "true", "data-label": tool.key } });
    label.style.left = `${50 + 37.5 * Math.cos(angle)}%`;
    label.style.top = `${50 + 37.5 * Math.sin(angle)}%`;
    setIcon(label.createSpan(), tool.icon);
    label.createSpan({ text: tool.label });
    const row = list.createDiv({ cls: "veynrel-tool-row" });
    const select = healthButton(row, "", () => selectTool(tool), `select-${tool.key}`);
    select.setAttribute("aria-disabled", String(!available(tool)));
    setIcon(select.createSpan({ attr: { "aria-hidden": "true" } }), tool.icon);
    const copy = select.createSpan({ text: tool.title });
    copy.createEl("small", { text: available(tool) ? tool.summary : unavailable });
    const detail = row.createDiv({ cls: "veynrel-tool-inline" });
    detail.createEl("p", { text: tool.description });
    detail.createEl("p", { text: tool.effect });
    const inline = healthButton(detail, t("@followup.open-tool"), () => open(tool, inline), `open-${tool.key}`, !available(tool), true);
    rows.push({ tool, hit, row, select, detail });
    for (const node of [hit, select]) {
      node.addEventListener("pointermove", event => { if (temporary !== tool && (event as PointerEvent).pointerType !== "touch") show(tool); });
      node.addEventListener("pointerleave", () => { if (temporary === tool) show(); });
      node.addEventListener("focus", () => show(tool));
      node.addEventListener("blur", () => { if (temporary === tool) show(); });
    }
    hit.addEventListener("click", () => selectTool(tool));
    hit.addEventListener("keydown", event => {
      let next = i;
      if (["ArrowRight", "ArrowDown"].includes(event.key)) next = (i + 1) % items.length;
      else if (["ArrowLeft", "ArrowUp"].includes(event.key)) next = (i + items.length - 1) % items.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = items.length - 1;
      else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectTool(tool); return; }
      else return;
      event.preventDefault();
      rows.forEach(({ hit }, j) => hit.setAttribute("tabindex", j === next ? "0" : "-1"));
      rows[next].hit.focus();
    });
  }
  const aux = home.createDiv({ cls: "veynrel-ring-aux" });
  const chooser = healthButton(aux, t("@visual.choose-name"), () => {
    const choices = items.map(tool => ({ title: tool.title, icon: tool.icon, open: () => { search.value = ""; filter(); selectTool(tool); open(tool, chooser); } }));
    for (const item of model.editor.items) choices.push({ title: item.title, icon: item.icon,
      open: () => new ToolExplanationModal(app, item, chooser).open() });
    new class extends FuzzySuggestModal<typeof choices[number]> {
      private chosen = false;
      getItems() { return choices; }
      getItemText(item: typeof choices[number]) { return item.title; }
      renderSuggestion(match: FuzzyMatch<typeof choices[number]>, el: HTMLElement): void {
        el.addClass("veynrel-tool-choice");
        setIcon(el.createSpan({ attr: { "aria-hidden": "true" } }), match.item.icon);
        super.renderSuggestion(match, el.createSpan());
      }
      onChooseItem(item: typeof choices[number]) { this.chosen = true; item.open(); }
      onClose(): void { super.onClose(); queueMicrotask(() => { if (!this.chosen && chooser.isConnected) chooser.focus(); }); }
    }(app).open();
  }, "tool-chooser");
  const help = home.createEl("p", { cls: "veynrel-ring-keys", text: t("@visual.ring-keys") }); help.hidden = true;
  const keyboard = healthButton(aux, t("@visual.keyboard"), () => {
    help.hidden = !help.hidden; keyboard.setAttribute("aria-expanded", String(!help.hidden));
  }, "tool-keyboard");
  keyboard.setAttribute("aria-expanded", "false");
  const quickCompare = compare && healthButton(field, localLabel("Сверка карточек", "Compare cards"), compare, "compare");
  const filter = (): void => {
    state.query = search.value;
    const query = search.value.trim().toLocaleLowerCase();
    const byName = !!query || !!state.list;
    home.setAttribute("data-list", String(byName));
    wheelMode.setAttribute("aria-pressed", String(!byName));
    listMode.setAttribute("aria-pressed", String(byName));
    for (const { row, tool } of rows) {
      row.hidden = ![tool.title, tool.label, tool.summary, tool.description].some(text => text.toLocaleLowerCase().includes(query));
    }
    if (quickCompare) quickCompare.hidden = !query || !rows.some(entry => !entry.row.hidden && entry.tool.page === "recall");
    empty.hidden = rows.some(entry => !entry.row.hidden);
    selectTool(rows.find(entry => !entry.row.hidden && entry.tool.key === state.selected)?.tool);
  };
  search.addEventListener("input", filter);
  home.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    event.preventDefault(); event.stopPropagation();
    if (!help.hidden) keyboard.click();
    else if (search.value) { search.value = ""; filter(); search.focus(); }
    else { selectTool(); search.focus(); }
  });
  filter();
}
