# Veynrel 2.5.0 acceptance matrix

The base is `e4e57ef6a9e9fe6d1d0544a6ef6945b8dccf247e`. Native checks use desktop Obsidian 1.13.7 on Linux with disposable vaults. Local HTTPS tests use the production RouterAI endpoint and transport inside a network namespace that can reach only a synthetic server. The live panel stopped at M12 under its predefined unknown-outcome rule.

| Gate | Evidence and result |
| --- | --- |
| Preserve R09 research | Five private research ZIPs verified against their original SHA-256 files. Original R09.4 commit and tree recorded in the [research closure](r10-classification-benchmark.md). |
| Classify and ground | Offline replay checks all 14 original response and source hashes. Original C0 accepted 8 abstentions. C1 accepted 14 with 9 recovered ranges and unchanged semantic fields. |
| Provider and credentials | Chat and embedding unit tests cover separate keys, fixed endpoint, capability-filtered catalog, error and completion handling. Settings regression switches providers and reloads previous credentials. |
| Native RouterAI chain | Seven distinct synthetic materials completed one explicitly confirmed chat POST each, review, diff, confirmed Apply, process restart, history and confirmed Undo. Filesystem hashes verified the intended move and exact restoration. |
| Retained live decisions | M02, M06, M07 and M09 used the original on-disk Inbox results after restarting Obsidian. All four passed source recheck, diff, confirmation, Apply, operation history and confirmed Undo with zero further model requests. Vault content hashes matched after each restoration. |
| Writes, links and manual decisions | Manual apply, paste/create, batch, selected subset, in-place, link, stale-selection, consent and recovery fixtures use actual vault files. Guard cases check collisions, changed source, invalid targets and affected links. Manual actions issue zero model requests. |
| Upgrade from published 2.4.0 | Installed the three published assets from `b48046fa0e8b37dbf0fbff262b270b5a8b441db2`, then replaced only those assets. Settings, note index, binary vectors and manifest, Recall cards and schedules, stored recipes and run history retained their byte hashes. Inbox decisions are checked separately across a candidate restart. |
| Visual and restart | Chat and embedding settings exercised in RU and EN, light and dark themes, at 390 and 1280 CSS px. Separate catalog pickers select compatible synthetic models. Both selections are checked after restart. |
| Local build and CI | Full Vitest, both TypeScript projects, Obsidian lint, production build, native harness checks and both mutation audits. Exact revisions and check results are recorded on [Draft PR 169](https://github.com/zinverno/veynrel/pull/169). |
| Live GPT-4o-mini | 11/24 technically eligible (minimum 22), 4/16 clear cases fully correct (minimum 13). Eleven received responses, one unknown outcome, twelve unsent. Three mixed cases and one insufficient fragment had no committed route. [Results and missing observations](r10-classification-benchmark.md) |
| Release and provenance | Version bump, final install ZIP, checksums and three 2.5.0 runtime assets follow the live thresholds. Publishing the tag and stable release, then GitHub provenance verification, requires owner acceptance. |

The controls exercise specified paths and supported link forms. A grounding success only establishes quotation and position. Ranking models, generalizing semantic accuracy and claiming safety across every operating system or power-loss point would require additional evidence.
