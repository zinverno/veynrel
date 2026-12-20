# Veynrel changelog

## Unreleased

- **Overview** shows available cards, topics and a temporary session limit. Start a session or return to its paused question. Review a note from its editor menu or the optional floating panel.
- **Recall** puts the source, progress, reveal control and due intervals together. Quick sessions restore the previous question on a confirmed grade undo. Choose a vocabulary direction, open a forecast or preview changes to due dates.
- **Search and review** keep the initial search tab available, show both sources of a possible duplicate and distinguish a rate refusal from a missing payment receipt.
- **Notes and Inbox** link directly to a broken link or an already prepared move. Review the target and affected links before confirming. A verified single move can show its inverse next to the result.

- **Tools** shows all 16 entries on a labeled wheel or in a searchable list. Hover or focus to preview a tool, select it, then use **Open tool** to review its scope before continuing.
- **Floating Actions** opens around a fixed button, uses two arcs in corners and switches to a scrollable list in tight spaces. Each action identifies what it will use. Changing the editor or selection closes the menu so the next action cannot silently target a different note or range.

[Keyboard controls, action scopes and native examples](../docs/product-ux/radial/README.md)

## 2.5.0

- RouterAI support for chat, embeddings and opt-in manual rerank with independent settings and keys.
- Evidence-checked Inbox classification, editable titles, retained attempt state and route and diff previews for Apply and Undo. DeepSeek V4 Pro 0813 is the measured RouterAI recommendation for Inbox.
- Inbox list refresh avoids redundant body reads while retaining recovery and freshness checks.
- Generated Recall cards open a preview before insertion. Recall schedules and authored MOC remain protected. Comparison views preserve already-read sources through vault events.
- Cohere Rerank 5 Fast is the measured RouterAI rerank recommendation. Existing provider selections and the OpenRouter integration are retained.

[Release notes in English and Russian](../docs/releases/2.5.0.md) · [Final matrix and owner exceptions](r15/MATRIX.md)

## Candidate history

[R11 acceptance matrix](MATRIX.md) · [R10 historical acceptance](https://github.com/zinverno/veynrel/blob/e9a4d12cb89dba19bd48a3ce3b0386e3d19293f4/docs/r10-acceptance.md)

## R10 candidate · English

- Choose RouterAI in the existing language-model settings. Search the current text-model catalog or enter the exact model ID. Embeddings have their own provider, model and key.
- Review incoming materials using the vault's confirmed rules. Choose fields locally or inspect the model's evidence, review the exact file changes, confirm Apply and inspect the operation in history. Undo opens its own preview.
- Classification keeps exact valid UTF-16 ranges. An incorrect numeric range can be recovered when the quotation occurs exactly once in the current text. Review the type, project and title before applying.
- Existing configurations retain their provider. A changed embedding space requires explicit rebuilding. The historical R10 live panel stopped after 11 complete answers. The release thresholds remain unmet. [Benchmark](https://github.com/zinverno/veynrel/blob/e9a4d12cb89dba19bd48a3ce3b0386e3d19293f4/docs/r10-classification-benchmark.md)

## R10 candidate · Русский

- В настройках языковой модели появился RouterAI. Найдите модель в актуальном каталоге или введите точный ID. Для эмбеддингов отдельно задаются провайдер, модель и ключ.
- Разбирайте входящие по подтверждённым правилам хранилища. Заполните поля вручную или проверьте цитаты модели, изучите точные изменения и подтвердите применение. В истории доступен предпросмотр отмены.
- Классификатор сохраняет верные диапазоны UTF-16. При ошибке координат он восстанавливает только единственное дословное совпадение в актуальном тексте. Проверьте тип, проект и название перед применением.
- При обновлении сохраняется выбранный провайдер. Смена пространства эмбеддингов требует явной перестройки. Историческая серия R10 остановилась после 11 полных ответов. Пороги выпуска пока не достигнуты. [Результаты приёмки](https://github.com/zinverno/veynrel/blob/e9a4d12cb89dba19bd48a3ce3b0386e3d19293f4/docs/r10-classification-benchmark.md)


## R11 changes for owner review

- Generating a cluster map shows each destination. A previously generated map can be updated while its recorded contents and path still match. Handwritten, edited and legacy maps keep their contents.

- Inbox retains the text cursor, selection and keyboard focus while the list refreshes. A dispatched classification retains its request fingerprint for review after an interruption.
- Organization preview permits a short wikilink only when the planner proves the same physical destination across the move. An ambiguous basename or a changed dependency still blocks the operation.
- Current-note indexing checks the active source before reading and before transfer. Remote embeddings request confirmation for that note. Closing search cancels a queued embedding before dispatch. Already dispatched requests can still incur a charge.
- Changing a card source from Markdown to another extension removes it from the review queue. Returning it to its original path can restore its existing schedule. Reveal and rating work offline.
- The release decision also requires live classification results and the owner's UX review. RouterAI remains selectable independently for chat and embeddings. Keys are stored with the corresponding local plugin settings. Use a disposable vault for review.

## Изменения R11 для приёмки

- При обновлении входящих сохраняются позиция курсора, выделение и фокус клавиатуры. У отправленной классификации сохраняется отпечаток запроса, который помогает разобрать прерванную попытку.
- Предпросмотр организации допускает короткую вики-ссылку, когда до и после переноса доказана одна и та же физическая цель. Неоднозначное имя или изменившаяся зависимость блокируют операцию.
- Индексация текущей заметки проверяет активный источник до чтения и отправки. Для удалённого провайдера запрашивается согласие на эту заметку. Закрытие поиска отменяет ожидающую отправку запроса эмбеддингов. Уже отправленный запрос может быть оплачен.
- При смене расширения Markdown карточки источника уходят из очереди. При возвращении файла на прежний путь может восстановиться его расписание. Раскрытие ответа и оценка работают без сети.
- Решение о выпуске требует живых результатов классификации и проверки интерфейса владельцем. RouterAI выбирается отдельно для чата и эмбеддингов. Ключи находятся в локальных настройках соответствующего профиля. Для приёмки используйте отдельную копию хранилища.

При создании MOC из кластера показываются все целевые пути. Обновить можно оглавление с совпадающими исходным путём и контрольной суммой. Старые карты, рукописные заметки и личные правки сохраняются.

### Надёжность отправки

У официального RouterAI чат, потоковый ответ и embeddings используют тело запроса, которое браузер не может автоматически отправить снова после разрыва. Перенаправление прерывает операцию. Для повторной отправки после неизвестного исхода требуется отдельное решение пользователя. При полной индексации Veynrel больше не повторяет пакет embeddings автоматически после 429 или 5xx для любого выбранного провайдера.

RouterAI chat, streaming and embeddings use a one-shot request body and reject redirects. An indeterminate operation needs a separate user decision. Vault indexing leaves a failed batch for an explicit new action across all supported embedding providers.

Фоновая очередь индекса сохраняет изменившиеся файлы после ошибки embedding-провайдера. Новая заметка сама по себе больше не возобновляет отправку неудавшегося пакета. Для продолжения подтвердите обновление индекса.

Защищённые buffered-запросы к остальным моделям и к Companion на desktop поддерживают HTTP/1 и проверяют сертификат HTTPS. Серверный redirect завершает текущую операцию. Для Companion доступно явное согласование состояния после потери ответа. В мобильном веб-движке для защищённых POST требуется поддержка одноразовой потоковой отправки.

Служебные заметки и инструкции распознаются по фактическому YAML даже во время запуска, когда metadataCache ещё пуст. Неоднозначный или незакрытый начальный блок YAML останавливает передачу. Plain Markdown с обычным упоминанием названия полей в тексте сохраняет доступность.

Knowledge operations check the actual Markdown frontmatter when the metadata cache is cold or stale. Service records and prompt notes are excluded, and an unreadable frontmatter block cannot authorize transmission.
