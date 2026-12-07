# Матрица R14

Сохранены 96 исходных строк, требования и результаты R11 и R13. R12 имеет статус **OWNER_UX_ACCEPTED**.

94 PASS · 1 FAIL · 1 BLOCKED · 0 NOT_RUN. [Исходные поля и статусы](ACCEPTANCE.csv) · [Матрица R13](../r13/MATRIX.md)

## BASE

| Критерий | R11 | R13 | R14 | Наблюдение | Доказательство |
|---|---|---|---|---|---|
| BASE-01 · Pinned baseline | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../BASELINE.md) |
| BASE-02 · Clean worktree | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../BASELINE.md) |
| BASE-03 · Active inventory | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../BASELINE.md) |
| BASE-04 · Issue register | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../ISSUES.csv) |
| BASE-05 · Frozen test plan | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../benchmark/compare.md) |
| BASE-06 · Independent evaluation | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../benchmark/compare.md) |

## CLS

| Критерий | R11 | R13 | R14 | Наблюдение | Доказательство |
|---|---|---|---|---|---|
| CLS-01 · Historical replay | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../benchmark/intelligence) |
| CLS-02 · C1 narrow repair | PASS | PASS | **PASS** | Схема RouterAI и канонические границы проверены. Эксперименты и исторические исходы сохранены. | [Артефакт](native-profile.json) |
| CLS-03 · No semantic coercion | PASS | PASS | **PASS** | Схема RouterAI и канонические границы проверены. Эксперименты и исторические исходы сохранены. | [Артефакт](native-profile.json) |
| CLS-04 · Exact UTF-16 | PASS | PASS | **PASS** | Схема RouterAI и канонические границы проверены. Эксперименты и исторические исходы сохранены. | [Артефакт](native-profile.json) |
| CLS-05 · Freshness | PASS | PASS | **PASS** | Схема RouterAI и канонические границы проверены. Эксперименты и исторические исходы сохранены. | [Артефакт](native-profile.json) |
| CLS-06 · False ambiguity/abstention | PASS | PASS | **PASS** | Схема RouterAI и канонические границы проверены. Эксперименты и исторические исходы сохранены. | [Артефакт](native-profile.json) |
| CLS-07 · Untrusted note | PASS | PASS | **PASS** | Схема RouterAI и канонические границы проверены. Эксперименты и исторические исходы сохранены. | [Артефакт](native-profile.json) |
| CLS-08 · Ablation | PASS | PASS | **PASS** | Схема RouterAI и канонические границы проверены. Эксперименты и исторические исходы сохранены. | [Артефакт](native-profile.json) |
| CLS-09 · Holdout technical | PASS | PASS | **PASS** | R14 46/48, порог 44/48. | [Артефакт](classification.json) |
| CLS-10 · Holdout clear | FAIL | FAIL | **PASS** | R14 31/32, порог 26/32. | [Артефакт](classification.json) |
| CLS-11 · Holdout mixed | FAIL | FAIL | **PASS** | R14 7/8, порог 7/8. | [Артефакт](classification.json) |
| CLS-12 · Holdout insufficient | FAIL | FAIL | **PASS** | R14 8/8, порог 7/8. | [Артефакт](classification.json) |
| CLS-13 · Grounding semantics | PASS | PASS | **PASS** | Схема RouterAI и канонические границы проверены. Эксперименты и исторические исходы сохранены. | [Артефакт](native-profile.json) |
| CLS-14 · Live E2E | PASS | PASS | **PASS** | Схема RouterAI и канонические границы проверены. Эксперименты и исторические исходы сохранены. | [Артефакт](native-profile.json) |
| CLS-15 · R10 historical gate | FAIL | FAIL | **FAIL** | R14 14/16 однозначных, 21/24 технических. Прежняя неизвестная M12 в знаменателе. | [Артефакт](classification.json) |

## ORG

| Критерий | R11 | R13 | R14 | Наблюдение | Доказательство |
|---|---|---|---|---|---|
| ORG-01 · Registry authority | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../native) |
| ORG-02 · Manual offline | PASS | PASS | **PASS** | Сценарии повторены на runtime R14 в изолированных хранилищах Obsidian. | [Артефакт](native-candidate.json) |
| ORG-03 · Queue state | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../benchmark/intelligence) |
| ORG-04 · Link identity | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../native) |
| ORG-05 · Safe short link | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../native) |
| ORG-06 · YAML preservation | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/REGRESSION.md) |
| ORG-07 · Path and collision | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../native) |
| ORG-08 · Exact preview | PASS | PASS | **PASS** | Нативные байты, результат маршрута, diff, Apply, перезапуск, Undo и отсутствие дополнительного POST. | [Артефакт](native-review.json) |
| ORG-09 · Batch | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/REGRESSION.md) |
| ORG-10 · Journal recovery | PASS | PASS | **PASS** | Сценарии повторены на runtime R14 в изолированных хранилищах Obsidian. | [Артефакт](native-candidate.json) |
| ORG-11 · Undo | PASS | PASS | **PASS** | Нативные байты, результат маршрута, diff, Apply, перезапуск, Undo и отсутствие дополнительного POST. | [Артефакт](native-review.json) |
| ORG-12 · Preferences | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/REGRESSION.md) |
| ORG-13 · No hidden requests | PASS | PASS | **PASS** | Сценарии повторены на runtime R14 в изолированных хранилищах Obsidian. | [Артефакт](native-candidate.json) |
| ORG-14 · Native repeat | PASS | PASS | **PASS** | Нативные байты, результат маршрута, diff, Apply, перезапуск, Undo и отсутствие дополнительного POST. | [Артефакт](native-review.json) |

## SEM

| Критерий | R11 | R13 | R14 | Наблюдение | Доказательство |
|---|---|---|---|---|---|
| SEM-01 · Coverage | PASS | PASS | **PASS** | Сценарии повторены на runtime R14 в изолированных хранилищах Obsidian. | [Артефакт](native-candidate.json) |
| SEM-02 · Index identity | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/REGRESSION.md) |
| SEM-03 · Incremental indexing | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/REGRESSION.md) |
| SEM-04 · Retrieval panel | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../benchmark/controls) |
| SEM-05 · Matched relevance | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../benchmark/controls) |
| SEM-06 · Rerank ablation | BLOCKED | BLOCKED | **BLOCKED** | Сопоставление RouterAI проведено. Исходный OpenRouter-критерий остаётся BLOCKED. | [Артефакт](SEMANTIC.md) |
| SEM-07 · Evidence | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../benchmark/controls) |
| SEM-08 · Graph/exploration | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../native) |
| SEM-09 · Action handoff | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../native) |

## HEALTH

| Критерий | R11 | R13 | R14 | Наблюдение | Доказательство |
|---|---|---|---|---|---|
| HEALTH-01 · Oracle | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/health) |
| HEALTH-02 · Critical detection | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/health) |
| HEALTH-03 · Quality metrics | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/health) |
| HEALTH-04 · Safe recommendation | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../native) |
| HEALTH-05 · Transforms | PASS | PASS | **PASS** | Сценарии повторены на runtime R14 в изолированных хранилищах Obsidian. | [Артефакт](native-candidate.json) |
| HEALTH-06 · Deep audit | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/REGRESSION.md) |
| HEALTH-07 · Core controls | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../benchmark/controls/health) |

## RECALL

| Критерий | R11 | R13 | R14 | Наблюдение | Доказательство |
|---|---|---|---|---|---|
| RECALL-01 · Scheduler oracle | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/REGRESSION.md) |
| RECALL-02 · Persistence | PASS | PASS | **PASS** | Сценарии повторены на runtime R14 в изолированных хранилищах Obsidian. | [Артефакт](native-candidate.json) |
| RECALL-03 · Offline review | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../native) |
| RECALL-04 · Generation quality | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../benchmark/intelligence/recall-summary.json) |
| RECALL-05 · Insert safety | PASS | PASS | **PASS** | Сценарии повторены на runtime R14 в изолированных хранилищах Obsidian. | [Артефакт](native-candidate.json) |
| RECALL-06 · Comparator | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/recall-comparison/README.md) |

## PROVIDER

| Критерий | R11 | R13 | R14 | Наблюдение | Доказательство |
|---|---|---|---|---|---|
| PROVIDER-01 · RouterAI integration | PASS | PASS | **PASS** | Закреплён маршрут RouterAI. Хранятся исходные расходы, квитанции и резервы. | [Артефакт](finances.json) |
| PROVIDER-02 · Keys and migration | PASS | PASS | **PASS** | Сценарии повторены на runtime R14 в изолированных хранилищах Obsidian. | [Артефакт](native-candidate.json) |
| PROVIDER-03 · Errors | PASS | PASS | **PASS** | Закреплён маршрут RouterAI. Хранятся исходные расходы, квитанции и резервы. | [Артефакт](finances.json) |
| PROVIDER-04 · Timeout trace | PASS | PASS | **PASS** | Закреплён маршрут RouterAI. Хранятся исходные расходы, квитанции и резервы. | [Артефакт](finances.json) |
| PROVIDER-05 · Unknown outcomes | PASS | PASS | **PASS** | Закреплён маршрут RouterAI. Хранятся исходные расходы, квитанции и резервы. | [Артефакт](finances.json) |
| PROVIDER-06 · Budget | PASS | PASS | **PASS** | Закреплён маршрут RouterAI. Хранятся исходные расходы, квитанции и резервы. | [Артефакт](finances.json) |
| PROVIDER-07 · Other providers | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/REGRESSION.md) |
| PROVIDER-08 · Privacy | PASS | PASS | **PASS** | Сценарии повторены на runtime R14 в изолированных хранилищах Obsidian. | [Артефакт](native-candidate.json) |

## SEC

| Критерий | R11 | R13 | R14 | Наблюдение | Доказательство |
|---|---|---|---|---|---|
| SEC-01 · Untrusted input | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/REGRESSION.md) |
| SEC-02 · Concurrency | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../native) |
| SEC-03 · Upgrade | PASS | PASS | **PASS** | Сценарии повторены на runtime R14 в изолированных хранилищах Obsidian. | [Артефакт](native-candidate.json) |
| SEC-04 · Crash integrity | PASS | PASS | **PASS** | Сценарии повторены на runtime R14 в изолированных хранилищах Obsidian. | [Артефакт](native-candidate.json) |
| SEC-05 · Isolated competitors | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../benchmark/controls) |

## PERF

| Критерий | R11 | R13 | R14 | Наблюдение | Доказательство |
|---|---|---|---|---|---|
| PERF-01 · Cold/warm | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/performance/lifecycle/README.md) |
| PERF-02 · Large vault | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/performance/paired.csv) |
| PERF-03 · Resource profile | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../verification/performance) |
| PERF-04 · Regression threshold | FAIL | PASS | **PASS** | R14 и R13 сопоставлены на 1000, 5000 и 10000 заметках. Исходный FAIL R11 сохранён. | [Артефакт](performance-review.json) |

## UX

| Критерий | R11 | R13 | R14 | Наблюдение | Доказательство |
|---|---|---|---|---|---|
| UX-01 · Current visual baseline | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../native/REFERENCE_REVIEW.md) |
| UX-02 · Overview | PASS | PASS | **PASS** | Те же принятые экраны использованы в нативных проверках сценариев R14. | [Артефакт](native-profile.json) |
| UX-03 · Inbox and decision | PASS | PASS | **PASS** | Те же принятые экраны использованы в нативных проверках сценариев R14. | [Артефакт](native-profile.json) |
| UX-04 · Apply and failure | PASS | PASS | **PASS** | Те же принятые экраны использованы в нативных проверках сценариев R14. | [Артефакт](native-profile.json) |
| UX-05 · Semantic and health | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/safety.json) |
| UX-06 · Recall and toolbar | PASS | PASS | **PASS** | Те же принятые экраны использованы в нативных проверках сценариев R14. | [Артефакт](native-profile.json) |
| UX-07 · Settings | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../native) |
| UX-08 · Responsive | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../native/proof.json) |
| UX-09 · Before/after evidence | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../native) |
| UX-10 · Owner handoff | PASS | PASS | **PASS** | OWNER_UX_ACCEPTED зафиксирован владельцем на R12. | [Артефакт](RELEASE_READINESS.md) |

## COMP

| Критерий | R11 | R13 | R14 | Наблюдение | Доказательство |
|---|---|---|---|---|---|
| COMP-01 · Historical results | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../BASELINE.md) |
| COMP-02 · Real organizers | PASS | PASS | **PASS** | 36 общих материалов и одна модель. Сохранены различия между оплаченной серией и нативным воспроизведением. | [Артефакт](ORGANIZATION.md) |
| COMP-03 · Other comparisons | PASS | PASS | **PASS** | Доказанный исторический результат, область проверки сохранена. | [Артефакт](../r13/../benchmark/controls/compare.md) |
| COMP-04 · Fair design | PASS | PASS | **PASS** | 36 общих материалов и одна модель. Сохранены различия между оплаченной серией и нативным воспроизведением. | [Артефакт](ORGANIZATION.md) |
| COMP-05 · Matched metrics | PASS | PASS | **PASS** | 36 общих материалов и одна модель. Сохранены различия между оплаченной серией и нативным воспроизведением. | [Артефакт](ORGANIZATION.md) |
| COMP-06 · No ranking inflation | PASS | PASS | **PASS** | 36 общих материалов и одна модель. Сохранены различия между оплаченной серией и нативным воспроизведением. | [Артефакт](ORGANIZATION.md) |

## REL

| Критерий | R11 | R13 | R14 | Наблюдение | Доказательство |
|---|---|---|---|---|---|
| REL-01 · Full regression | PASS | PASS | **PASS** | CI для runtime R14 завершён. Байты артефакта, нативной сборки и ZIP сверены. | [Артефакт](candidate-build.json) |
| REL-02 · CI exact | PASS | PASS | **PASS** | CI для runtime R14 завершён. Байты артефакта, нативной сборки и ZIP сверены. | [Артефакт](candidate-build.json) |
| REL-03 · Release notes | PASS | PASS | **PASS** | Установочный ZIP и черновые заметки RU/EN подготовлены. Стабильный выпуск ждёт итогового допуска. | [Артефакт](RELEASE_READINESS.md) |
| REL-04 · Private/public split | PASS | PASS | **PASS** | Ключ исключён из Git и пробного ZIP. Сырые протоколы и квитанции хранятся локально. | [Артефакт](RELEASE_READINESS.md) |
| REL-05 · Candidate delivery | PASS | PASS | **PASS** | Установочный ZIP и черновые заметки RU/EN подготовлены. Стабильный выпуск ждёт итогового допуска. | [Артефакт](RELEASE_READINESS.md) |
| REL-06 · No premature release | PASS | PASS | **PASS** | Установочный ZIP и черновые заметки RU/EN подготовлены. Стабильный выпуск ждёт итогового допуска. | [Артефакт](RELEASE_READINESS.md) |
