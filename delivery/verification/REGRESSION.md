# Техническая регрессия и происхождение сборки

Runtime `fa578fd0327e408ff196c45dc00dfe2ef808266a` проверен на 5 780 Vitest в 228 файлах, включая 227 целевых тестов при возобновлении. Обе конфигурации TypeScript, production build, проверка изоляции и два mutation audit по 5/5 завершены. Obsidian lint сохранил шесть предупреждений об использовании fetch в проверенных маршрутах и завершился без ошибок. Первый общий запуск в ограниченном окружении столкнулся с запретом открыть loopback и таймаутом одного теста. Полная серия в изолированной сети и CI прошли.

Суммы трёх runtime-файлов проверены по распакованному установщику и артефакту GitHub Actions. Нативные результаты для той же сборки сохранены отдельно. [CI](ci-continuation.json) · [Хеши установщика](../install/BUILD.json) · [Нативный прогон](../native/continuation/proof.json)


Существенные изменения проверялись на двух этапах. Первый включает защиту MOC, Recall, Inbox, области embeddings и источников семантического поиска. На этом этапе 5 726 тестов в 225 файлах прошли локально и в GitHub Actions. В CI также прошли две конфигурации TypeScript, тесты процесса нативного хоста, production build, Obsidian lint с двумя историческими предупреждениями и без ошибок, две серии mutation audit по 5/5, установки сканером на npm 10.9.2 и 11.11.0. В ci-ui.json записаны хеши физического комплекта, SHA ветки и отдельный SHA, который GitHub использовал для PR checkout. [Запуск первичной сборки](https://github.com/zinverno/veynrel/actions/runs/47668973841) · [Хеши и результаты](ci-ui.json)

Начальные тесты ограничений источника, лишних перечислений заметок и сохранения MOC сначала воспроизвели дефект. Промежуточный полный локальный Vitest под давлением нескольких Electron и моделей превысил стандартные таймауты. В следующем полном запуске те же условия ожидания тестов оставлены без изменений. Две промежуточные ревизии исправляли только TypeScript-описание и binding имитации workspace для теста. Один прерванный локальный lint не учитывался как успешный. Неудачные первые нативные сценарии представлены в proof.json и legacy-harness с контекстом последующих проверок.

| Область | Проверки в исходном дереве |
|---|---|
| Смысл и цитаты | classification/contract.test.ts, classification/r10-panel.test.ts, native classify |
| Независимость согласия и состояния | api.test.ts, deepSettings.test.ts, embeddings/embeddings.test.ts, inbox/store.test.ts, instructions/registry.test.ts, native inbox-faults |
| Применение, восстановление, свойства, конкурентные вызовы | organizationApply/organization.test.ts, proposals/application.test.ts, proposals/obsidianVault.test.ts, consolidation/safeApply.test.ts |
| Область поиска и источники | semantic/obsidianSemanticController.test.ts, semantic/semanticAutoSync.test.ts, semantic/semanticConcurrency.integration.test.ts, indexing/indexingService.test.ts, rerank/refinedSearch.test.ts |
| Аудит и карта | health/analyzers/local, health/topology, health/connections, health/workbench, deep/health и deep/product |
| Recall | recall/product/noteEvents.test.ts, recall/scheduler/fsrs6.test.ts, recall/store, recall/authoring.test.ts, recall/generatorContract.test.ts |
| Редактор, сохранение, дополнительные компоненты | editorStream.test.ts, companionSync, connect, studio/preservationChecks.test.ts, studio/retiredDiagrams.test.ts |

Запуск из исходного checkout требует совместимых Node и npm. Установщику Obsidian они не нужны. Для повторения CI используйте npm ci, npm test, node --test scripts/native/session-check.mjs, npm run lint, npm run audit:proposals и node scripts/proposal-mutation-audit.mjs --organization. Реальный RouterAI не вызывается этими командами.

Проверка политики повторов после 429/5xx сначала воспроизвела разрешённые повторы у OpenRouter, OpenAI-compatible и Ollama. После изменения пользовательского маршрута полный набор контроллера и индексатора прошёл 195 тестов. При повторном явном действии индексатор может продолжить работу с сохранённого состояния. [Причины и исправления](../ISSUES.csv)

После отказа фонового embedding-провайдера очередь сохраняется, а её дальнейшая отправка требует подтверждения обновления. В промежуточном CI одна старая имитация requestUrl перестала перехватывать новый RouterAI fetch, из-за чего 13 проверок одного файла не завершились корректно. После переноса тестовой границы и отдельной проверки остальных адаптеров полный файл из 123 интеграционных тестов прошёл. В прикладном коде нет тестовой подмены транспорта.

Второй набор транспортных проверок покрывает остальные пять chat-профилей, чувствительные запросы Companion, Decisions и rerank. В HTTP/1 fixture проверяются исходный POST, отсутствие передачи на целевой redirect, обработка обрыва/статуса и отказ TLS с неверным именем или недоверенным сертификатом. Контекст каждого опыта и точная проверяемая сборка находятся в [протоколе](provider-errors/non-router-transport).

При холодном кэше независимые нативные сравнения проверили полный индекс, отдельную заметку, Deep Audit и Recall. В панели из пяти типов служебных записей, prompt-маркера и повреждённого YAML предыдущая сборка раскрыла 7/7 узнаваемых фрагментов в Deep и 7/7 в Recall. На итоговой сборке для этих записей не было физического POST. Обычная YAML-заметка прошла в каждом режиме. Покрытие смешанной выборки Deep показано как 1/8. Тесты исходного кода также проверяют защиту перед следующими стадиями и передачей производных данных. [Нативные результаты](ingress/deep-recall.json)
