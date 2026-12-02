import { BATCH_PRESETS } from "../constants";
import { currentLanguage, localLabel, t } from "../i18n";
import { relationshipPrompt } from "../consolidation/relationshipPrompt";
import { tagSystemPrompt } from "../consolidation/tagAnalyzer";
import { RAG_SYSTEM_PROMPT } from "../rag/ragPrompt";
import { SINGLE_NOTE_PROMPT } from "./singlePrompt";

import { CLASSIFY_ID, protocol } from "../classification/contract";

export const batchIds = [
  "batch-style",
  "batch-examples",
  "batch-summarize",
  "batch-tags",
  "batch-conclusion",
  "batch-grammar",
  "recall",
] as const;
export const workflowIds = [
  "style",
  "recall",
  "atomize",
  "pair",
  "taxonomy",
  "ask",
  "editor-write",
  "editor-selection",
  "editor-vault",
  "quick-style",
  "quick-shorten",
  "quick-rephrase",
  ...batchIds.slice(0, 6),
  "batch-custom",
  "dataview",
  "audit",
  "moc",
  "deep-map",
  "deep-cluster",
  "deep-merge",
  "deep-final",
  "deep-single",
  CLASSIFY_ID,
] as const;
export type Workflow = (typeof workflowIds)[number];
export type Roles = { system: string; user: string };
export const label = localLabel;
const names: Partial<Record<Workflow, [string, string]>> = {
  [CLASSIFY_ID]: ["Разобрать материал", "Classify material"],
  style: ["Улучшить стиль", "Improve style"],
  recall: ["Карточки Recall", "Recall cards"],
  atomize: ["Атомизация", "Atomization"],
  pair: ["Сравнение заметок", "Compare notes"],
  taxonomy: ["Рекомендации тегов", "Tag recommendations"],
  ask: ["Вопрос хранилищу", "Ask Vault"],
  "editor-write": ["Дополнить заметку", "Continue note"],
  "editor-selection": ["Обработать выделение", "Edit selection"],
  "editor-vault": ["Запись с контекстом", "Write with context"],
  "quick-style": ["Стиль выделения", "Selection style"],
  "quick-shorten": ["Сократить выделение", "Shorten selection"],
  "quick-rephrase": ["Перефразировать", "Rephrase"],
  "batch-custom": ["Своя пакетная задача", "Custom batch task"],
  dataview: ["Запрос Dataview", "Dataview query"],
  audit: ["Дашборд аудита", "Audit dashboard"],
  moc: ["Описание MOC", "MOC description"],
  "deep-map": ["Анализ заметок", "Map notes"],
  "deep-cluster": ["Кластеры", "Cluster summaries"],
  "deep-merge": ["Объединение кластеров", "Merge clusters"],
  "deep-final": ["Итоговый отчёт", "Final report"],
  "deep-single": ["Подробный анализ", "Single-note analysis"],
};
export function title(id: Workflow): string {
  const n = names[id];
  return n
    ? label(...n)
    : t(BATCH_PRESETS[batchIds.findIndex((value) => value === id)].title);
}
export function group(id: Workflow): string {
  if (id.startsWith("batch-"))
    return label("Пакетная обработка", "Batch processing");
  if (id.startsWith("deep-") || id === "audit" || id === "moc")
    return label("Аудит и MOC", "Audit and MOC");
  if ([CLASSIFY_ID, "ask", "pair", "taxonomy", "atomize", "recall"].includes(id))
    return label("Инструменты", "Tools");
  return label("Редактор", "Editor");
}
export const stateName = (kind?: string) =>
  kind === "file"
    ? label("Markdown-файл", "Markdown file")
    : kind === "local"
      ? label("Локальная", "Local")
      : label("Встроенная", "Built-in");

export function sourceLabel(binding?: { kind: string; path?: string }): string {
  return (
    label("Инструкция", "Instruction") +
    " · " +
    stateName(binding?.kind) +
    (binding?.path ? " · " + binding.path : "")
  );
}
export function outputFormat(id: Workflow): string {
  if (id === "recall")
    return label("Карточки вопрос::ответ", "Question::answer cards");
  if (id === "dataview") return label("Запрос Dataview", "Dataview query");
  if (
    [
      CLASSIFY_ID,
      "atomize",
      "pair",
      "taxonomy",
      "deep-map",
      "deep-cluster",
      "deep-merge",
      "deep-single",
    ].includes(id)
  )
    return "JSON";
  if (id === "ask")
    return label("Ответ с цитатами [S1…Sn]", "Answer with [S1…Sn] citations");
  return label("Текст / Markdown", "Text / Markdown");
}
export function defaultSystem(id: Workflow): string {
  switch (id) {
    case CLASSIFY_ID:
      return label("Определи назначение материала по подтверждённым типам.", "Identify the material’s purpose using the confirmed types.") + "\n\n" + protocol;
    case "style":
      return t("@floating.style-system");
    case "recall":
      return t("@flashcards_prompt");
    case "pair":
      return relationshipPrompt(currentLanguage());
    case "taxonomy":
      return tagSystemPrompt(currentLanguage());
    case "ask":
      return RAG_SYSTEM_PROMPT;
    case "atomize":
      return t("@atomize_prompt");
    case "dataview":
      return t(
        "Только код dataview. Начинай с TABLE/LIST/TASK/CALENDAR. Без markdown-обёртки.",
      );
    case "audit":
      return t("Ты эксперт по визуализации знаний в Obsidian.");
    case "moc":
      return t("@moc_desc_sys");
    case "deep-map":
      return t("@map_sys");
    case "deep-cluster":
    case "deep-merge":
      return t("@cluster_sys");
    case "deep-final":
      return t("@final_sys");
    case "deep-single":
      return SINGLE_NOTE_PROMPT;
    case "editor-selection":
      return t(
        "Ты — редактор. Обработай текст по инструкции. Верни ТОЛЬКО результат без пояснений. Не повторяй фразы. Остановись когда задача выполнена.",
      );
    case "editor-vault":
    case "editor-write":
      return (
        t("Ты — ассистент для заметок Obsidian. ") +
        t("Дополни заметку согласно задаче. ") +
        t("НИКОГДА не повторяй уже написанный текст. ") +
        t("Остановись когда задача выполнена, не продолжай бесконечно.")
      );
    case "quick-style":
    case "quick-shorten":
    case "quick-rephrase":
      return t("Верни только результат, без пояснений.");
    default:
      return t("Ты — редактор. Верни ТОЛЬКО изменённый текст, без пояснений.");
  }
}
export function semanticText(id: Workflow, system = defaultSystem(id)): string {
  if (id === "style") return t(BATCH_PRESETS[0].prompt);
  const preset = batchIds.findIndex((entry) => entry === id);
  if (preset >= 0 && id !== "recall") return t(BATCH_PRESETS[preset].prompt);
  if (id === "quick-style") return t("Улучши стиль");
  if (id === "quick-shorten") return t("Сократи");
  if (id === "quick-rephrase") return t("Перефразируй");
  if (id === "batch-custom" || id === "dataview") return "";
  if (id === "recall" || id === "atomize")
    return system.split(/\r?\n\s*\r?\n/u)[0];
  return system.match(/^[^\n]*?(?:[.!?](?=\s)|(?=\n|$))/u)?.[0] ?? system;
}
export function systemWith(
  id: Workflow,
  system: string,
  instruction?: string,
): string {
  if (instruction === undefined) return system;
  const old = semanticText(id, system);
  return old && system.startsWith(old)
    ? instruction + system.slice(old.length)
    : instruction + "\n\n" + system;
}
export function editRoles(
  id: Workflow,
  material: string,
  task: string,
  instruction?: string,
): Roles {
  const system = defaultSystem(id),
    effective = instruction ?? semanticText(id, system);
  if (id === "style") return { system, user: effective + "\n\n" + material };
  if (id.startsWith("quick-"))
    return {
      system,
      user: `Текст:\n${material}\n\nИнструкция: ${instruction ?? task}`,
    };
  if (id.startsWith("batch-"))
    return {
      system:
        id === "batch-custom" ? systemWith(id, system, instruction) : system,
      user: `Текст заметки:\n${material}\n\nИнструкция: ${id === "batch-custom" ? task : (instruction ?? task)}\n\nВерни полный изменённый текст.`,
    };
  const user =
    id === "editor-selection"
      ? `Текст:\n${material}\n\nИнструкция: ${task}`
      : id === "dataview"
        ? `Запрос: ${task}`
        : `Заметка:\n${material}\n\nЗадача: ${task}`;
  return { system: systemWith(id, system, instruction), user };
}
