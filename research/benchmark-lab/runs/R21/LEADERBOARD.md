# Matched evidence and open decisions

No established leader. No live model calls or useful-card cost estimate from replay. The lab tests for each gate individually. A failed gate cannot be offset by other results.

## New evidence

- REC-S. Seven observed Pine review paths including Veynrel candidate, release 2.5.0, redesign, True Recall, Decks, Spaced Repetition and Flashcard Studio. One question, scripted Good, no reliable separation or retention result. Three untested reviews. [Traces](../R20/replay/comparative.csv).
- REC-A. One sealed 120-pair test on two predeclared arms, one independent AI author, zero human adjudicators. Exact-text candidates gave 6/30 duplicates, no false duplicate and 2/30 conflicts, no false conflict. 100 unclassified. MiniLM found 13/30 duplicates with 8 false positives, 2/30 conflicts, no false conflict and 27 unclassified. [Product](holdout-local.json), [model alternative](holdout-minilm.json) and [unmodified freeze](FREEZE.md). Precision denominators of six and two do not establish reliability. The isolated test has no note vectors or context. No claim for whole-vault candidate retrieval. Neither clears the required 0.85 recall. Leave decisions manual. Do not tune on or reuse these pairs. The separate 96-source generation panel remains unopened by the product team.
- REC-P. Scheduling parity only, see [oracle provenance](../R16/EVIDENCE.md). No held-out personal log, training, v7 replacement, human benefit or workload superiority. REC-Q remains blocked without matched provider access, approved budget and blind reviews.
- PERF. [Original 30 trials](perf-v1.json), five cold processes per arm and size, ten warm filters and queue probes per process. Original median first-grade cost rose from 44.5 to 58.9 ms at 1k, 152.4 to 205.3 ms at 5k, 315.6 to 394.8 ms at 10k. Grade includes v5 migration, persistence and next-card selection. The ten notes are synthetic. DOM samples refer to the host before opening Recall. They cannot establish UI performance at scale. Warm samples within a process are dependent. Report medians and empirical p95 without treating them as independent participants.

## Historical recalculation only

[Recalculated data and source checksums](history.json). Reproduce with python -B research/benchmark-lab/compare.py history NEW.json. These numbers do not measure the new candidate.

- ORG. On 36 common assignments Veynrel had 35 correct applies and Note Companion adapter 30. Six paired wins and one loss, exact two-sided p=0.125. The interval includes zero. Clip Tidy had 30 correct routes and 23 recorded pre-approval changes. Its normal rewrite behavior is incompatible with a required unchanged-body outcome. No new 48-item comparison.
- RET. On 36 historical answerable queries nDCG@10 rose from 0.659 to 0.745 on reranking with Recall@10 unchanged at 0.736. All 12 negative queries still returned results. Lexical retrieval avoided all 12 but had only 0.333 Recall@10. Copilot's separate full stack cannot identify a model-independent advantage. No threshold learned from these queries. Keep explicit reranking and require a new panel before changing retrieval defaults.
- HLT. Archived expected/observed sets matched 3 missing files and 2 empty notes. No broad precision estimate, intent, or improvement claim from five positives.
- SAFE and price. Explicit Apply and rejection paths are smoke evidence only. Keep earlier finance ledgers separate. Recommend no default provider change from these tests. Require real cost receipts per useful result. [Budget proposal](../../LIVE_ESTIMATE.md).

## Optimized verification

[Rotated series 2](perf-v2.json) has 30 more complete trials, exit 0 and matching SHA-256 per arm. The same candidate ran on all three scales. Entries below are median milliseconds for #172 / candidate. The JSON includes p95 and each observation, IO, DOM, approximate JS heap and timestamps. Both runs share the host with other desktop work. No thermal, clock or load controls. No slower sample was removed.

| Cards in 10 notes | First due lookup | First grade | Topic change + snapshot |
|---:|---:|---:|---:|
| 1,000 | 0.55 / 0.10 | 49.5 / 53.2 | 1.20 / 0.80 |
| 5,000 | 2.05 / 0.20 | 173.0 / 189.2 | 4.00 / 4.35 |
| 10,000 | 2.90 / 0.30 | 248.2 / 326.1 | 5.10 / 8.65 |

The single-result path avoids a full sort. Filtering added no adapter reads. At 10k the first grade and topic change failed the 20% threshold. First-grade p95 was 597.4 ms on the candidate and 291.7 ms on the redesign. First grade includes verified migration and is not representative of a warmed long journal. This result cannot certify release performance.
