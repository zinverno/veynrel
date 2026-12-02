---
veynrel-service: organization-registry
---

# Правила организации

Эту пользовательскую прозу нужно сохранить.

```veynrel-organization
{
  "version": 1,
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
  ]
}
```

## Личное исключение

Не переносить архивные заметки.
