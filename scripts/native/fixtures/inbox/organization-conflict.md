---
veynrel-service: organization-registry
---

# Контрольные правила

```veynrel-organization
{
  "version": 2,
  "profile": {
    "version": 1,
    "categories": []
  },
  "tags": [
    {
      "tag": "роль/idea",
      "state": "allowed",
      "description": "Идея"
    },
    {
      "tag": "роль/concept",
      "state": "allowed",
      "description": "Понятие"
    },
    {
      "tag": "роль/task",
      "state": "allowed",
      "description": "Задача"
    },
    {
      "tag": "роль/source",
      "state": "allowed",
      "description": "Источник"
    },
    {
      "tag": "роль/reference",
      "state": "allowed",
      "description": "Референс"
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
        "id": "concept",
        "label": "Понятие"
      },
      {
        "id": "task",
        "label": "Задача"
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
        "id": "custom",
        "label": "Мой тип"
      }
    ],
    "rules": [
      {
        "id": "idea-base",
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
          "роль/idea"
        ]
      },
      {
        "id": "concept-base",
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
          "роль/concept"
        ]
      },
      {
        "id": "task-base",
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
          }
        },
        "tags": [
          "роль/task"
        ]
      },
      {
        "id": "source-base",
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
          }
        },
        "tags": [
          "роль/source"
        ]
      },
      {
        "id": "reference-base",
        "enabled": true,
        "match": {
          "typeId": "reference"
        },
        "destination": {
          "folder": "04_Знания/Иллюстрации"
        },
        "properties": {
          "type": {
            "kind": "literal",
            "value": "reference"
          }
        },
        "tags": [
          "роль/reference"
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
          "folder": "03_Проекты/Atlas"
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
          "роль/idea"
        ]
      },
      {
        "id": "atlas-second",
        "enabled": true,
        "match": {
          "typeId": "idea",
          "projectId": "Atlas"
        },
        "destination": {
          "folder": "03_Проекты/Идеи"
        },
        "properties": {
          "type": {
            "kind": "literal",
            "value": "idea"
          }
        },
        "tags": [
          "роль/idea"
        ]
      }
    ]
  }
}
```
