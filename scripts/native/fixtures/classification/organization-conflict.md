---
veynrel-service: organization-registry
---

# Правила организации

Синтетический контрольный документ.

```veynrel-organization
{
  "version": 2,
  "profile": {
    "version": 1,
    "categories": []
  },
  "tags": [
    {
      "tag": "тема/архитектура",
      "state": "allowed",
      "description": "Синтетическое определение"
    },
    {
      "tag": "тема/теория",
      "state": "allowed",
      "description": "Синтетическое определение"
    },
    {
      "tag": "роль/задача",
      "state": "allowed",
      "description": "Синтетическое определение"
    },
    {
      "tag": "роль/источник",
      "state": "allowed",
      "description": "Синтетическое определение"
    },
    {
      "tag": "роль/референс",
      "state": "allowed",
      "description": "Синтетическое определение"
    },
    {
      "tag": "роль/проект",
      "state": "allowed",
      "description": "Синтетическое определение"
    },
    {
      "tag": "роль/старый",
      "state": "deprecated",
      "description": "Не применять"
    }
  ],
  "conventions": [],
  "routing": {
    "version": 1,
    "inbox": "00_Входящие",
    "types": [
      {
        "id": "idea",
        "label": "Идея"
      },
      {
        "id": "task",
        "label": "Задача"
      },
      {
        "id": "concept",
        "label": "Понятие"
      },
      {
        "id": "source",
        "label": "Источник"
      },
      {
        "id": "reference",
        "label": "Референс"
      },
      {
        "id": "project",
        "label": "Проект"
      },
      {
        "id": "custom",
        "label": "Мой тип"
      }
    ],
    "rules": [
      {
        "id": "route-idea",
        "enabled": true,
        "match": {
          "typeId": "idea"
        },
        "destination": {
          "folder": "03_Проекты/Идеи"
        },
        "properties": {
          "type": {
            "kind": "literal",
            "value": "idea"
          },
          "status": {
            "kind": "literal",
            "value": "draft"
          }
        },
        "tags": [
          "тема/архитектура"
        ]
      },
      {
        "id": "atlas-idea",
        "enabled": true,
        "match": {
          "typeId": "idea",
          "projectId": "Atlas"
        },
        "destination": {
          "folder": "03_Проекты/Atlas/Идеи"
        },
        "properties": {
          "type": {
            "kind": "literal",
            "value": "idea"
          },
          "status": {
            "kind": "literal",
            "value": "draft"
          },
          "project": {
            "kind": "literal",
            "value": "Atlas"
          }
        },
        "tags": [
          "тема/архитектура"
        ]
      },
      {
        "id": "route-task",
        "enabled": true,
        "match": {
          "typeId": "task"
        },
        "destination": {
          "folder": "03_Проекты/Задачи"
        },
        "properties": {
          "type": {
            "kind": "literal",
            "value": "task"
          },
          "status": {
            "kind": "literal",
            "value": "open"
          }
        },
        "tags": [
          "роль/задача"
        ]
      },
      {
        "id": "delta-task",
        "enabled": true,
        "match": {
          "typeId": "task",
          "projectId": "Delta"
        },
        "destination": {
          "folder": "03_Проекты/Задачи"
        },
        "properties": {
          "type": {
            "kind": "literal",
            "value": "task"
          },
          "status": {
            "kind": "literal",
            "value": "open"
          },
          "project": {
            "kind": "literal",
            "value": "Delta"
          }
        },
        "tags": [
          "роль/задача"
        ]
      },
      {
        "id": "route-concept",
        "enabled": true,
        "match": {
          "typeId": "concept"
        },
        "destination": {
          "folder": "04_Знания/Понятия",
          "templatePath": "Шаблоны/Понятие.md"
        },
        "properties": {
          "type": {
            "kind": "literal",
            "value": "concept"
          },
          "status": {
            "kind": "literal",
            "value": "draft"
          }
        },
        "tags": [
          "тема/теория"
        ]
      },
      {
        "id": "route-source",
        "enabled": true,
        "match": {
          "typeId": "source"
        },
        "destination": {
          "folder": "04_Знания/Источники"
        },
        "properties": {
          "type": {
            "kind": "literal",
            "value": "source"
          },
          "status": {
            "kind": "literal",
            "value": "draft"
          }
        },
        "tags": [
          "роль/источник"
        ]
      },
      {
        "id": "route-reference",
        "enabled": true,
        "match": {
          "typeId": "reference"
        },
        "destination": {
          "folder": "04_Знания/Референсы"
        },
        "properties": {
          "type": {
            "kind": "literal",
            "value": "reference"
          },
          "status": {
            "kind": "literal",
            "value": "draft"
          }
        },
        "tags": [
          "роль/референс"
        ]
      },
      {
        "id": "route-project",
        "enabled": true,
        "match": {
          "typeId": "project"
        },
        "destination": {
          "folder": "03_Проекты"
        },
        "properties": {
          "type": {
            "kind": "literal",
            "value": "project"
          },
          "status": {
            "kind": "literal",
            "value": "draft"
          }
        },
        "tags": [
          "роль/проект"
        ]
      },
      {
        "id": "atlas-research",
        "enabled": true,
        "match": {
          "typeId": "idea",
          "projectId": "Atlas"
        },
        "destination": {
          "folder": "03_Проекты/Atlas/Исследования"
        },
        "properties": {
          "type": {
            "kind": "literal",
            "value": "idea"
          },
          "status": {
            "kind": "literal",
            "value": "draft"
          },
          "project": {
            "kind": "literal",
            "value": "Atlas"
          }
        },
        "tags": [
          "тема/архитектура"
        ]
      }
    ]
  }
}
```
