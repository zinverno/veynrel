# Матрица R13

Все 96 исходных строк, статусы и требования R11 сохранены в отдельных полях CSV. В колонке R13 показан последний доказанный статус. Где новая проверка не проводилась, это отмечено рядом с историческим результатом. Идентификаторы и пороги сохранены. [CSV](ACCEPTANCE.csv) · [Матрица R11](../MATRIX.md)

**R11** — 90 PASS, 5 FAIL, 1 BLOCKED. **R13** — 91 PASS, 4 FAIL, 1 BLOCKED. Новая независимая классификация — NOT_RUN.

## BASE

| Критерий | R11 | R13 | Наблюдение | Доказательство |
|---|---|---|---|---|
| BASE-01 · Pinned baseline | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../BASELINE.md) |
| BASE-02 · Clean worktree | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../BASELINE.md) |
| BASE-03 · Active inventory | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../BASELINE.md) |
| BASE-04 · Issue register | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../ISSUES.csv) |
| BASE-05 · Frozen test plan | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/compare.md) |
| BASE-06 · Independent evaluation | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/compare.md) |

## CLS

| Критерий | R11 | R13 | Наблюдение | Доказательство |
|---|---|---|---|---|
| CLS-01 · Historical replay | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/intelligence) |
| CLS-02 · C1 narrow repair | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| CLS-03 · No semantic coercion | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| CLS-04 · Exact UTF-16 | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| CLS-05 · Freshness | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| CLS-06 · False ambiguity/abstention | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/compare.md) |
| CLS-07 · Untrusted note | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| CLS-08 · Ablation | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/intelligence) |
| CLS-09 · Holdout technical | PASS | **PASS** | PASS перенесён с последнего реального контроля R11 (46/48). Новый независимый контроль R13 — NOT_RUN. | [Артефакт](EVALUATION.md) |
| CLS-10 · Holdout clear | FAIL | **FAIL** | Последний сопоставимый результат 12/32 при пороге 26/32. Контроль R13 — NOT_RUN. | [Артефакт](INTELLIGENCE.md) |
| CLS-11 · Holdout mixed | FAIL | **FAIL** | Последний сопоставимый результат 5/8 при пороге 7/8. Контроль R13 — NOT_RUN. | [Артефакт](INTELLIGENCE.md) |
| CLS-12 · Holdout insufficient | FAIL | **FAIL** | Последний сопоставимый результат 6/8 при пороге 7/8. Контроль R13 — NOT_RUN. | [Артефакт](INTELLIGENCE.md) |
| CLS-13 · Grounding semantics | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/intelligence/blinded-review.json) |
| CLS-14 · Live E2E | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/intelligence/native) |
| CLS-15 · R10 historical gate | FAIL | **FAIL** | Последняя историческая серия 9/16 при пороге 13/16. Новый прогон — NOT_RUN. | [Артефакт](INTELLIGENCE.md) |

## ORG

| Критерий | R11 | R13 | Наблюдение | Доказательство |
|---|---|---|---|---|
| ORG-01 · Registry authority | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| ORG-02 · Manual offline | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| ORG-03 · Queue state | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/intelligence) |
| ORG-04 · Link identity | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| ORG-05 · Safe short link | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| ORG-06 · YAML preservation | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| ORG-07 · Path and collision | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| ORG-08 · Exact preview | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| ORG-09 · Batch | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| ORG-10 · Journal recovery | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| ORG-11 · Undo | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| ORG-12 · Preferences | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| ORG-13 · No hidden requests | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| ORG-14 · Native repeat | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |

## SEM

| Критерий | R11 | R13 | Наблюдение | Доказательство |
|---|---|---|---|---|
| SEM-01 · Coverage | PASS | **PASS** | Защитный сценарий повторён в настоящем Obsidian на байтах R13. Предыдущая запись R11 сохранена. | [Артефакт](safety.json) |
| SEM-02 · Index identity | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| SEM-03 · Incremental indexing | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| SEM-04 · Retrieval panel | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/controls) |
| SEM-05 · Matched relevance | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/controls) |
| SEM-06 · Rerank ablation | BLOCKED | **BLOCKED** | Сопоставление на том же пуле выполнено локально. Живой OpenRouter rerank ждёт отдельного разрешения. | [Артефакт](SEMANTIC.md) |
| SEM-07 · Evidence | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/controls) |
| SEM-08 · Graph/exploration | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| SEM-09 · Action handoff | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |

## HEALTH

| Критерий | R11 | R13 | Наблюдение | Доказательство |
|---|---|---|---|---|
| HEALTH-01 · Oracle | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/health) |
| HEALTH-02 · Critical detection | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/health) |
| HEALTH-03 · Quality metrics | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/health) |
| HEALTH-04 · Safe recommendation | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| HEALTH-05 · Transforms | PASS | **PASS** | Защитный сценарий повторён в настоящем Obsidian на байтах R13. Предыдущая запись R11 сохранена. | [Артефакт](safety.json) |
| HEALTH-06 · Deep audit | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| HEALTH-07 · Core controls | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/controls/health) |

## RECALL

| Критерий | R11 | R13 | Наблюдение | Доказательство |
|---|---|---|---|---|
| RECALL-01 · Scheduler oracle | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| RECALL-02 · Persistence | PASS | **PASS** | Защитный сценарий повторён в настоящем Obsidian на байтах R13. Предыдущая запись R11 сохранена. | [Артефакт](safety.json) |
| RECALL-03 · Offline review | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| RECALL-04 · Generation quality | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/intelligence/recall-summary.json) |
| RECALL-05 · Insert safety | PASS | **PASS** | Защитный сценарий повторён в настоящем Obsidian на байтах R13. Предыдущая запись R11 сохранена. | [Артефакт](safety.json) |
| RECALL-06 · Comparator | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/recall-comparison/README.md) |

## PROVIDER

| Критерий | R11 | R13 | Наблюдение | Доказательство |
|---|---|---|---|---|
| PROVIDER-01 · RouterAI integration | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/provider-errors/final-identity.json) |
| PROVIDER-02 · Keys and migration | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| PROVIDER-03 · Errors | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/provider-errors/final-provider-errors.json) |
| PROVIDER-04 · Timeout trace | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/intelligence) |
| PROVIDER-05 · Unknown outcomes | PASS | **PASS** | Защитный сценарий повторён в настоящем Obsidian на байтах R13. Предыдущая запись R11 сохранена. | [Артефакт](safety.json) |
| PROVIDER-06 · Budget | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/intelligence/closing-audit.json) |
| PROVIDER-07 · Other providers | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| PROVIDER-08 · Privacy | PASS | **PASS** | Защитный сценарий повторён в настоящем Obsidian на байтах R13. Предыдущая запись R11 сохранена. | [Артефакт](safety.json) |

## SEC

| Критерий | R11 | R13 | Наблюдение | Доказательство |
|---|---|---|---|---|
| SEC-01 · Untrusted input | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| SEC-02 · Concurrency | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| SEC-03 · Upgrade | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| SEC-04 · Crash integrity | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| SEC-05 · Isolated competitors | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/controls) |

## PERF

| Критерий | R11 | R13 | Наблюдение | Доказательство |
|---|---|---|---|---|
| PERF-01 · Cold/warm | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/performance/lifecycle/README.md) |
| PERF-02 · Large vault | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/performance/paired.csv) |
| PERF-03 · Resource profile | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/performance) |
| PERF-04 · Regression threshold | FAIL | **PASS** | Все девять сопоставлений R13 к R10 в пределах +20%. Исходное превышение R11 сохранено. | [Артефакт](PERFORMANCE.md) |

## UX

| Критерий | R11 | R13 | Наблюдение | Доказательство |
|---|---|---|---|---|
| UX-01 · Current visual baseline | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native/REFERENCE_REVIEW.md) |
| UX-02 · Overview | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| UX-03 · Inbox and decision | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| UX-04 · Apply and failure | PASS | **PASS** | Защитный сценарий повторён в настоящем Obsidian на байтах R13. Предыдущая запись R11 сохранена. | [Артефакт](safety.json) |
| UX-05 · Semantic and health | PASS | **PASS** | Защитный сценарий повторён в настоящем Obsidian на байтах R13. Предыдущая запись R11 сохранена. | [Артефакт](safety.json) |
| UX-06 · Recall and toolbar | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| UX-07 · Settings | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| UX-08 · Responsive | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native/proof.json) |
| UX-09 · Before/after evidence | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../native) |
| UX-10 · Owner handoff | PASS | **PASS** | Владелец подтвердил OWNER_UX_ACCEPTED для R11. В R13 принятую компоновку и тексты не меняли. | [Артефакт](RELEASE_READINESS.md) |

## COMP

| Критерий | R11 | R13 | Наблюдение | Доказательство |
|---|---|---|---|---|
| COMP-01 · Historical results | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../BASELINE.md) |
| COMP-02 · Real organizers | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/controls/organization/cloud-native-summary.csv) |
| COMP-03 · Other comparisons | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/controls/compare.md) |
| COMP-04 · Fair design | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/controls) |
| COMP-05 · Matched metrics | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/per_case.csv) |
| COMP-06 · No ranking inflation | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../benchmark/compare.md) |

## REL

| Критерий | R11 | R13 | Наблюдение | Доказательство |
|---|---|---|---|---|
| REL-01 · Full regression | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/REGRESSION.md) |
| REL-02 · CI exact | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/ci-continuation.json) |
| REL-03 · Release notes | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../CHANGELOG.md) |
| REL-04 · Private/public split | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../verification/PACKAGE.md) |
| REL-05 · Candidate delivery | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../REPORT.md) |
| REL-06 · No premature release | PASS | **PASS** | Исторический результат R11 перенесён с его областью доказательства. | [Артефакт](../BASELINE.md) |
