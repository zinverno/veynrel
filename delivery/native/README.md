# Нативная приёмка Veynrel R11

[Нативный прогон третьей сборки и защита служебных заметок](scope-review/README.md)

[Recall, раскрытие, Good и перезапуск](scope-review/video/recall-good-restart.mp4) · [H036, оплаченный ответ](../benchmark/intelligence/native/H036-live-worker.mp4) · [H036 после перезапуска, применение и отмена](../benchmark/intelligence/native/H036-review-to-undo.mp4)



[Нативный прогон второй сборки и непрерывные записи](transport-review/README.md)


Исходный commit `86719a6b1b20b1d0564feea3bc8e6e94570de0cd`. Obsidian 1.13.7 и Electron 43.6.0 в Linux. Каждый сценарий использовал отдельное синтетическое хранилище, профиль, X11-экран и изолированное сетевое пространство. Метаданные и хеши привязаны к трём файлам установщика. [Манифест](manifest.json) · [Наблюдения](proof.json) · [Контактный лист](contact-sheet.jpg)

## Что изменилось во «Входящих»

При вводе двух символов в середину названия R10 получал A1B2. R11 сохраняет A12B и положение курсора между 2 и B. Обновление сохраняет выделенный диапазон в поле поиска. Пробел меняет состояние выбранной строки и оставляет фокус на её checkbox. Первые три сравнения сделаны на одинаковом наборе записей, языке, теме и размере окна. Ещё шесть пар показывают те же экраны на R10 и R11. Время создания тестовых записей и первоначальная сортировка в независимых запусках могут отличаться.

## Непрерывная запись экрана

- [Inbox, diff, подтверждение и история отмены](video/01-inbox-apply-undo.mp4) · 27.1 с, 1600 × 1000.
- [Локальная проверка, заметки и безопасное изменение](video/02-health-check-preview.mp4) · 11.1 с, 1600 × 1000.
- [Семантические сценарии и действия над выделением](video/03-semantic-and-toolbar.mp4) · 149.5 с, 1600 × 1000.
- [Тег, конкретное вхождение битой ссылки и откат](video/04-link-repair-and-tag.mp4) · 17.8 с, 1600 × 1000.

## До и после

| Область | R10 | Кандидат R11 |
|---|---|---|
| Ручное редактирование | [Снимок](screenshots/00-r10-keyboard-title.png) | [Снимок](screenshots/04-keyboard-title.png) |
| Диапазон поиска | [Снимок](screenshots/00-r10-keyboard-selection.png) | [Снимок](screenshots/05-keyboard-selection.png) |
| Фокус пакетной отметки | [Снимок](screenshots/00-r10-keyboard-checkbox.png) | [Снимок](screenshots/06-keyboard-checkbox.png) |
| Обзор | [Снимок](screenshots/00-r10-ru-obsidian-1280-home.png) | [Снимок](screenshots/01-ru-obsidian-1280-home.png) |
| Очередь | [Снимок](screenshots/00-r10-ru-obsidian-1280-inbox.png) | [Снимок](screenshots/02-ru-obsidian-1280-inbox.png) |
| Точный diff | [Снимок](screenshots/00-r10-03-format-diff.png) | [Снимок](screenshots/10-03-format-diff.png) |
| Семантическая карта | [Снимок](screenshots/00-r10-routes-map-ru-dark.png) | [Снимок](screenshots/14-routes-map-ru-dark.png) |
| Карточка Recall | [Снимок](screenshots/00-r10-vocabulary-question.png) | [Снимок](screenshots/19-vocabulary-question.png) |
| Настройки RouterAI | [Снимок](screenshots/00-r10-r10-visual-ru-obsidian-1280.png) | [Снимок](screenshots/20-r10-visual-ru-obsidian-1280.png) |

## Полноразмерные снимки

- [Обзор](screenshots/01-ru-obsidian-1280-home.png)
- [Очередь](screenshots/02-ru-obsidian-1280-inbox.png)
- [Узкий экран](screenshots/03-ru-moonstone-390-inbox.png)
- [Ручное редактирование](screenshots/04-keyboard-title.png)
- [Диапазон поиска](screenshots/05-keyboard-selection.png)
- [Фокус пакетной отметки](screenshots/06-keyboard-checkbox.png)
- [Согласие на embeddings](screenshots/07-current-note-consent.png)
- [Согласие на пакет](screenshots/08-batch-consent.png)
- [Исход неизвестен](screenshots/09-unknown.png)
- [Точный diff](screenshots/10-03-format-diff.png)
- [История](screenshots/11-13-history.png)
- [Подтверждение отмены](screenshots/12-14-undo.png)
- [Конфликт отмены](screenshots/13-15-undo-conflict.png)
- [Семантическая карта](screenshots/14-routes-map-ru-dark.png)
- [Соседство заметки](screenshots/15-routes-neighborhood-en-dark.png)
- [Сравнение пары](screenshots/16-routes-pair-review-en.png)
- [Плавающая панель](screenshots/17-panel-expanded-ru-light-1100.png)
- [Находка локальной проверки](screenshots/18-finding-evidence-en-dark.png)
- [Карточка Recall](screenshots/19-vocabulary-question.png)
- [Настройки RouterAI](screenshots/20-r10-visual-ru-obsidian-1280.png)
- [Настройки embeddings](screenshots/21-r10-visual-ru-embeddings-moonstone-390.png)
- [После обновления 2.4.0](screenshots/22-after-upgrade.png)
- [Запрос не отправлен](screenshots/23-not-sent.png)
- [Выбор тега](screenshots/24-tag-choices.png)
- [Проверка локального исправления](screenshots/25-repair-review.png)
- [R10 · курсор в названии](screenshots/00-r10-keyboard-title.png)
- [R10 · выделение в поиске](screenshots/00-r10-keyboard-selection.png)
- [R10 · клавиатурный фокус](screenshots/00-r10-keyboard-checkbox.png)
- [R10 · Обзор](screenshots/00-r10-ru-obsidian-1280-home.png)
- [R10 · Очередь](screenshots/00-r10-ru-obsidian-1280-inbox.png)
- [R10 · Точный diff](screenshots/00-r10-03-format-diff.png)
- [R10 · Семантическая карта](screenshots/00-r10-routes-map-ru-dark.png)
- [R10 · Карточка Recall](screenshots/00-r10-vocabulary-question.png)
- [R10 · Настройки RouterAI](screenshots/00-r10-r10-visual-ru-obsidian-1280.png)

## Как читать доказательства

В proof.json у каждого прогона указаны код завершения, фактические runtime-хеши, результат и наблюдения. Данные страницы layout отражают размеры рабочей области семи маршрутов. Узкое настольное окно открывалось при 390 CSS px. Совместимая Minimal 9.0.2 получена из официального тега. Её применение подтверждено свойством активной темы в сценариях layout. Суффикс каталога запуска сам по себе тему не удостоверяет. [Исходники Minimal](https://github.com/kepano/obsidian-minimal/tree/338a7274c7d3b84042207d70f512874b6af0a9d4)

Отдельные проверки открывали опубликованную 2.4.0 и R10 перед заменой runtime. В upgrade.retained сохранены побайтовые хеши настроек, Recall, индекса, истории и скрытых данных. В старой 2.4.0 Inbox отсутствует, поэтому для очереди есть отдельная миграция с R10.

Для RouterAI использовался локальный TLS-сервер с синтетическими учетными данными и отдельными chat/embedding вызовами. Для карт и Recall использовались локальные фикстуры. Денежные списания, качество настоящей модели, оценка владельца, физический телефон, ассистивные технологии и удержание знаний человеком этими прогонами не измерялись.

На предыдущей сборке первые холодные сценарии застали загрузку метаданных тестовых заметок. Ручная организация после готовности metadata cache прошла. В старом сценарии прекращение до транспорта ошибочно ожидало неизвестного исхода. В актуальном сценарии отказ до отправки и прерывание после обработки запроса проверяются отдельно. R11 также отказал в добавлении вектора из другого пространства модели. На согласованном пространстве явное согласие отправило два фрагмента Source.md.

## Привязка к матрице

| Критерии | Сценарий в proof.json или файл |
|---|---|
| UX-01, UX-09 | [Визуальные основания](REFERENCE_REVIEW.md), девять пар R10/R11 и четыре непрерывные записи выше |
| UX-02, UX-03, UX-08 | Четыре inbox-layout-r11, inbox-keyboard-r11, inbox-keyboard |
| UX-04, ORG-02/03/08/11/13/14 | inbox-full, inbox-faults, inbox-manual-ready, inbox-apply-undo и inbox-apply-guards |
| UX-05, SEM-07/08/09 | semantic-floating-full, actions-pointer, local-notes-current и instructions-analysis |
| UX-06, RECALL-02/03/05 | recall-fresh, recall-ext-only, semantic-floating-edges, semantic-floating-full |
| UX-07, PROVIDER-01/02/08 | inbox-r10-visual-en/ru, inbox-scope-r11 |
| UX-10 | [18 сценариев владельца](../OWNER_REVIEW.md), решение владельца открыто |
| ORG-01/04/05, SEC-03 | registry-full, organization-rules-quiescent, inbox-apply-links, inbox-apply-short-links, inbox-upgrade, inbox-upgrade-r10 |

В более раннем R11 автоматическое CDP-нажатие Enter при очень быстром переходе к карте дважды не открыло выбор области. В одном финальном прогоне Enter оставил фокус на кнопке. В двух последующих независимых процессах системное нажатие Enter в X11 на карте открыло окно выбора с первой попытки и передало фокус в его поле ввода. Протокол сохраняет обе группы результатов. Обратите внимание на идентификатор сборки и результат каждого прогона. Для конкретного критерия применяются условия полной матрицы.

## Защита пользовательских MOC

В более раннем R11 подтверждение заменило рукописный файл `type: moc` и карту с личным абзацем. После исправления диалог показывает полные пути. При коллизии или открытом целевом редакторе действующий пользовательский файл сохраняется. В изменённом во время ответа каталоге карта не создаётся. [Согласие до исправления](../verification/transforms/moc-before-consent.png) · [Согласие после исправления](../verification/transforms/moc-after-consent.png) · [Шесть проверенных преобразований](../verification/transforms/evidence.json)


## Продолжение R11

[Предпросмотр Recall, сравнение, Apply/Undo и восстановление пакета](continuation/README.md). Эти материалы привязаны к байтам установщика для владельца.
