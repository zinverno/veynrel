import { orgText as l } from "./organizationView";
export function routeReason(reason: string): string {
  const labels: Record<string, [string, string]> = {
    "unsafe-title": [
      "Enter a safe file name without a path",
      "Укажите безопасное имя без пути",
    ],
    "unknown-type": ["Select a defined type", "Выберите определённый тип"],
    "unknown-choice": [
      "Selected rule is unavailable",
      "Выбранное правило недоступно",
    ],
    "inbox-unavailable": [
      "Inbox folder is unavailable",
      "Папка Входящие недоступна",
    ],
    "no-match": [
      "No enabled rule matches this type and project",
      "Для типа и проекта нет подходящего включённого правила",
    ],
    "different-effects": [
      "Matching rules propose different results",
      "Подходящие правила предлагают разные результаты",
    ],
    "folder-unavailable": [
      "Folder is missing, ambiguous or excluded",
      "Папка отсутствует, неоднозначна или исключена",
    ],
    "template-unavailable": [
      "Template is missing, ambiguous or excluded",
      "Шаблон отсутствует, неоднозначен или исключён",
    ],
    "tag-not-allowed": [
      "A rule tag is unavailable for new materials",
      "Тег правила недоступен для новых материалов",
    ],
    "same-source": ["This is the original note", "Это исходная заметка"],
    collision: [
      "The proposed path is occupied or unsafe",
      "Предлагаемый путь занят или небезопасен",
    ],
    "property-conflict": [
      "Existing property has a different value",
      "У свойства уже есть другое значение",
    ],
    explicit: ["Selected rule", "Выбранное правило"],
    "type-project": ["Exact type and project", "Совпадение типа и проекта"],
    type: ["Exact type", "Совпадение типа"],
    legacy: [
      "This v1 registry has no routes",
      "У этого реестра v1 нет маршрутов",
    ],
    authority: ["Check the active source", "Проверьте активный источник"],
    "source-changed": [
      "Review the current source",
      "Проверьте текущий источник",
    ],
    revision: [
      "Recalculate for this revision",
      "Повторите расчёт для этой ревизии",
    ],
  };
  const pair = labels[reason];
  return pair ? l(...pair) : reason;
}
