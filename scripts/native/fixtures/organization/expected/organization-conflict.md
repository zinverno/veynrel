---
veynrel-service: organization-registry
---

# Правила организации

Эту пользовательскую прозу нужно сохранить.

```veynrel-organization
{
  "version": 2,
  "profile": {
    "version": 1,
    "categories": []
  },
  "tags": [
    {
      "tag": "роль/идея",
      "state": "allowed",
      "description": "Идеи"
    },
    {
      "tag": "роль/теория",
      "state": "allowed",
      "description": "Понятия"
    },
    {
      "tag": "роль/задача",
      "state": "allowed",
      "description": "Задачи"
    },
    {
      "tag": "роль/старый",
      "state": "deprecated",
      "description": "Не использовать для новых записей"
    },
    {
      "tag": "роль/служебный",
      "state": "excluded",
      "description": "Не использовать для новых знаний"
    }
  ],
  "conventions": [
    {
      "subject": "folder",
      "value": "04_Знания/Понятия",
      "description": "Теоретические понятия."
    }
  ],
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
        "id": "ideas",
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
          "роль/идея"
        ]
      },
      {
        "id": "atlas-ideas",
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
          "роль/идея"
        ]
      },
      {
        "id": "concepts",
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
          "роль/теория"
        ]
      },
      {
        "id": "tasks",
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
        "id": "second-atlas",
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
          },
          "status": {
            "kind": "literal",
            "value": "draft"
          }
        },
        "tags": [
          "роль/идея"
        ]
      }
    ]
  }
}
```

## Личное исключение

Не переносить архивные заметки.
