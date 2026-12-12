# R16 development freeze

The two Veynrel arms share manifest version 2.5.0. Use the JS hash in [sources](sources.json) to distinguish them. Release hashes verified against GitHub and SHA256SUMS. The three runtime files per plugin came from the pinned GitHub releases, resolved through the official Obsidian registry. See each repository at the recorded commit for licensing. No third-party code or customer data is redistributed. Each process ran with only loopback, a new HOME, vault, Xvfb, session bus and no credentials. See [environment](env.json), [registration and action traces](native.json) and [redesign harness](redesign.json). Raw media kept outside git. Registration alone does not demonstrate feature quality.

## Scope and outcomes

Common item Pine, one synthetic Q&A, no tuning. Decks receives a tagged heading and paragraph. True Recall uses the import modal with a double colon. SR, Flashcard Studio and Veynrel receive tagged Markdown. Good is chosen manually by automation. Times include driver waits and concurrent startup, not human time or a performance ranking. Default schedules need not match. A generated review trace is not a human memory test. No global winner. Unsupported live tasks and incomplete paths remain unranked.

- [True Recall](https://github.com/pieralukasz/true-recall) documents SQLite, projects, optimization and analytics. [Decks](https://github.com/dscherdi/decks) documents heading cards, local tuning and Anki migration. [SR](https://github.com/st3v3nmw/obsidian-spaced-repetition) documents SM-2 and FSRS. These claims are not crash or optimizer tests.
- Flashcard Studio and PDL document exams and alternate formats. PDL, Spaced Repetition AI and AI Flashcard Generator were checked for offline registration. The latter was installed with SR, no separate scheduler score. No AI feature was graded from a stub. Anki 26.11 is source-pinned only, no installed binary. No licenses for raw personal histories assumed.
- Preliminary trials had a host sysfs vs network namespace check error, two X display failures and missed focus/modal transitions. The driver now checks /proc/net/dev and closes Settings. Preserve failures separately. SR displayed a fast-review warning after Good even though Markdown acquired an SR schedule. No claim that all follow-up paths work.
- Veynrel only, 45 checks including keyboard rating, topic, vocabulary, source edits, path reuse, restart and byte comparisons. The eight localhost fixture calls are not independent generations. Matched rename, export, conflicts, large-vault restart and undo across all competitors are incomplete. No P0 established in this subset, no safety waiver.

## Existing evidence, no new model observations

[R11](../../../../delivery/benchmark/intelligence/compare.md) reported 45/49 accepted over 24 sources. [R14 organization](../../../../delivery/r14/ORGANIZATION.md) gave 35/36 vs 30/36 and 30/36 on a shared panel with adapter and replay limits. [R14 retrieval](../../../../delivery/r14/SEMANTIC.md) gave nDCG@10 0.6591 to 0.8073 on the same pool, Recall@10 0.7361. [Earlier matrix](../../../../delivery/r14/MATRIX.md) retained CLS-15 and SEM-06. No new native ORG, RET or HLT rank is inferred here.

## Development and decision

48 input/gold joins, 108 UTF-16 slices, 12 insufficient sources and 32 labelled pairs. One developer review flagged pair-003 vs pair-011 (different retrieval direction). Keep the original labels, do not train on them or claim fully adjudicated gold. FSRS oracle uses py-fsrs 6.3.2 at 9446cb06605c597a063aeee49f7d188d42e34dc2 with disabled fuzzing. Latest downloaded metadata 6.3.4 is separate. [ts-fsrs](https://open-spaced-repetition.github.io/ts-fsrs/guide/optimizer/) requires consistent model version across training and prediction. FSRS-7 remains a separate research arm. No evidence to replace v6.

GO for isolated R17–19 development against identified gaps. NO_GO for ranking, release, policy replacement or paid comparisons. See [issues](issues.csv).
