# Organization apply verification

The delivery matrix records the final commit, install hashes, native verdicts and CI artifact comparison. Run native cases with a fresh disposable vault using `python3 scripts/native/run.py inbox PHASE BUILD --output /tmp/veynrel-inbox-native-UNIQUE`. The release package contains three runtime files. Focused mechanics and fault injection run with `npm test -- organizationApply/organization.test.ts`. Mutation checks use `node scripts/proposal-mutation-audit.mjs --organization`.

| ID | Criterion | Verification |
|---|---|---|
| AP01 | #166/#167 ancestry; exact clean baseline and no version/dependency changes without necessity | ancestry |
| AP02 | Inbox opening remains lazy; no network/Markdown writes and 0 note bodies for list | inbox/scale |
| AP03 | All existing Inbox entries and Overview/ring/catalog/command open same queue | inbox/full, lifecycle |
| AP04 | Manual ready proposal hands off through current resolver, correct route, no network | apply-single |
| AP05 | AI synthetic ready proposal hands off; stale/unknown/deferred/corrupt states cannot apply | apply-ai, inbox/faults |
| AP06 | Standalone saved note uses same planner; paste create; selection copy never edits origin, stale leaf blocks | apply-saved, apply-selection, apply-selection-stale, apply-create |
| AP07 | Rule/template/source/destination/selected context digest rechecked; no consent transfer | guards, rules, organization.test |
| AP08 | Move-only shows exact source/destination, byte-identical body if allowed by rules | apply-batch, apply-links |
| AP09 | Format shows exact YAML/body diff; preserves unknown properties, comments, code and valid tags | apply-single, apply-consent, organization.test |
| AP10 | Complex YAML, invalid syntax, duplicate key, contradictory values never silently coerce/overwrite | organization.test |
| AP11 | Template literal safe subset; unsupported placeholder/Templater/JS blocked, no code executed | organization.test |
| AP12 | Filename validation, traversal, NUL, slash, protected paths, normalization/case collisions | routing tests, organization.test |
| AP13 | Destination already exists, duplicate names; no overwrite, alternate title resolver or skip | apply-guards, apply-partial |
| AP14 | Registry conflict uses only eligible rule IDs; rule revision change invalidates plan | inbox/rules, classify/full |
| AP15 | Link update setting ON/OFF tests; wiki, Markdown, embeds, aliases, headings, blocks, relative targets; all exact declared or refuse | apply-guards, apply-links |
| AP16 | Unresolved/ambiguous references, incomplete cache/coverage block unsafe mutation; attachments unchanged | apply-links, organization.test |
| AP17 | Source dirty/open editor (incl split/popout), changed bytes/identity after preview or confirm → fail closed | apply-windows, apply-guards |
| AP18 | Path occupied after confirmation, rules/template changed, late events → no unintended writes | apply-guards, organization.test |
| AP19 | Consent review shows exact files/action/count; cancel/back/close/unload = zero writes | apply-single, apply-consent, organization.test |
| AP20 | One-use consent, rapid double click, two leaves/coordinators, shared lock with R05 | organization.test, apply-windows |
| AP21 | Journal prepare/backup/write witness failure before file mutation → zero writes | organization.test |
| AP22 | Successful operation verifies exact resulting files/paths/digests; no hidden network or writes | apply-single, apply-ai |
| AP23 | Fault injection after first mutation, before mark; no auto rollback/replay, mixed state shown | apply-recover-mixed, apply-recover-after |
| AP24 | Real desktop restart: before state, after state and mixed state reconciled read-only, no restored consent | apply-recover-before/mixed/after |
| AP25 | Corrupt/torn/missing evidence blocks overlap; visible safe recovery paths, no false success | apply-damaged, organization.test |
| AP26 | Successful apply then Inbox refresh/restart; idempotent receipt reconciliation, no duplicate op | apply-batch, apply-ai |
| AP27 | Format-only/in-Inbox outcome discoverable; untouched items retain proposals | apply-in-place, apply-in-place-template |
| AP28 | Batch 1/20/21 boundary, exact chosen subset, blocked rows excluded only with visible new consent | organization.test, apply-batch, apply-subset |
| AP29 | Cross-plan path/read/write/link overlap/collision rejected or exact combined plan reviewed | organization.test |
| AP30 | Batch 3: stop after first/current, restart, remaining require fresh consent, no replay | apply-batch |
| AP31 | Partial success + conflict: first remains verified, remaining not-started, no false global rollback | apply-partial |
| AP32 | History integrated, scope/paths/receipt accurately shown, old history compatible | apply-single, upgrade-r093, actions |
| AP33 | Undo preview inverse exact, successful undo restores hashes/paths and link targets | apply-single, apply-links |
| AP34 | Undo later source/destination/backlink edit, new dependency/editor, occupied path → refuse unchanged | apply-undo, organization.test |
| AP35 | Undo create-note exact after and no new dependencies; otherwise refuse; source paste/selection unchanged | apply-create, apply-selection, apply-subset, organization.test |
| AP36 | Preferences unchecked by default; only explicit save, no private text/network, editing/deleting works | apply-single, apply-consent, organization.test |
| AP37 | Stale rule/revision/vault scope, conflicting preference never overrides Registry, no auto apply | organization.test |
| AP38 | RU/EN dark/light custom theme; 390/1100/1280 widths, keyboard focus/back, no clipping/overflow | apply-single, apply-windows, Minimal run |
| AP39 | Scale 1k/5k/10k: list body reads 0, page <= baseline, explicit preparation bounded, collect cold/warm times not fake targets | 1000, 5000, 10000 |
| AP40 | Upgrade published 2.4.0 and merged #167; retained Inbox records and R05 histories no data loss; regressions R05–R09.3 | upgrade, upgrade-r093, native R05 through R09.3 |
| AP41 | Native film & screenshot matrix, original failed attempts retained, Mobbin actual visual review and 20 mockup comparison | native gallery and three uninterrupted recordings |
| AP42 | Full Vitest/TS/build/lint/CI, existing mutation suite plus new critical mutants; install ZIP exact CI bytes/SHA256; draft PR no auto-merge | Vitest, production scanner, both mutation suites, CI artifact comparison |
