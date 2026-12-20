import { localLabel, t } from "../../i18n";
import type { VeynrelToolAction } from "../toolsPort";

export type CatalogPage = "recall" | "discover" | "connect" | "health" | "process" | "semantic" | "portrait" | "material-inbox" | "classify" | "instructions";
export interface CatalogItem { label: string; key: string; title: string; summary: string; description: string; effect: string; material: string; model?: string; icon: string; action?: VeynrelToolAction; page?: CatalogPage }
export function toolsViewModel() {
  const tool = (id: VeynrelToolAction, icon: string, effect: string, label: string): CatalogItem => ({ label, key: `tool-${id}`, action: id, icon, material: t(`@followup.material.${id}`),
    model: ["openAtomization", "openDeepAudit", "runLegacyVaultAudit"].includes(id) ? t("@followup.model.configured")
      : id === "generateMocs" ? t("@followup.model.mocs") : id === "openAskVault" ? t("@followup.model.ask")
      : undefined,
    title: t(`@tools.${id}`), summary: t(`@polish.tool.${id}`), description: t(`@tools.${id}.description`), effect: t(`@polish.effect.${effect}`) });
  const page = (id: CatalogPage, icon: string, effect: string, label: string): CatalogItem => ({ label, key: `tools-${id}`, page: id, icon, material: t(`@followup.material.${id}`),
    model: id === "process" ? t("@followup.model.batch") : id === "recall" ? t("@followup.model.recall") : undefined,
    title: t(`@polish.catalog.${id}`), summary: t(`@polish.catalog.${id}.summary`) + (id === "recall" ? localLabel(" · Сверка карточек", " · Compare cards") : ""), description: t(`@polish.catalog.${id}.details`), effect: t(`@polish.effect.${effect}`) });
  return {
    title: t("@workspace.tools"), description: t("@polish.catalog.description"),
    groups: [
      { title: t("@polish.group.process"), tools: [
        page("process", "layers", "preview", localLabel("Пакетно", "Bulk audit")),
        page("instructions","sliders-horizontal","instructions", localLabel("Промпты", "Prompts")),
        tool("openAtomization", "git-fork", "preview", localLabel("Разбить", "Atomize")),
        tool("generateMocs", "network", "write", localLabel("MOC", "MOCs"))
      ] },
      { title: t("@polish.group.explore"), tools: [
        tool("openDeepAudit", "scan-text", "audit", localLabel("Аудит", "Deep audit")),
        tool("openAskVault", "messages-square", "model", localLabel("Вопрос", "Ask vault")),
        page("discover", "search", "index", localLabel("Обзор", "Explore")),
        page("portrait", "chart-no-axes-column", "portrait", localLabel("Портрет", "Portrait"))
      ] },
      { title: t("@polish.group.check"), tools: [
        page("health", "list-checks", "local", localLabel("Проверка", "Check")),
        tool("runLegacyVaultAudit", "chart-no-axes-combined", "write", localLabel("Отчёт", "Report"))
      ] },
      { title: t("@polish.group.organize"), tools: [
        page("material-inbox","inbox","preview", localLabel("Входящие", "Inbox")),
        page("classify","list-filter","preview", localLabel("Разбор", "Classify")),
        tool("openTagTaxonomy", "tags", "local", localLabel("Правила", "Rules")),
        tool("openOperationHistory", "history", "journal", localLabel("История", "History")),
        page("connect", "plug", "proposals", localLabel("Агенты", "Agents")),
        page("recall", "gallery-vertical-end", "cards", localLabel("Карточки", "Recall"))
      ] },
    ],
    editor: { title: t("@tools.editor"), description: t("@tools.editor.description"),
      items: Object.entries({ write: "pen-line", selection: "text-select", "vault-write": "library", dataview: "table", atomize: "git-fork" }).map(([id, icon]) => ({
        id, icon, material: t("@followup.material.editor"), effect: t("@polish.effect.editor"), title: t(`@tools.editor.${id}`), description: t(`@tools.editor.${id}.description`), instructions: t(`@polish.editor.${id}`),
      })) },
  };
}
