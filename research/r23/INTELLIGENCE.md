# R23 · Pair review

## What runs

Cards and quality → Check duplicates. No network, embedding, additional vault index or writes. The scope is the selected active library. Questions and answers use NFC, trim and whitespace folding for literal matching. Typed exercises use the real prompt and accepted answer set. Kind, language, translation direction and exercise type partition comparisons. Different note paths keep distinct identities. Intentional variants may still look identical.

For each card, gather exact text, normalized goal, concept, prefix and answer postings in memory. An ordinary posting over 96 entries is ignored. Common exact and goal groups retain 96 anchors. Rank by exactness, goal, Dice overlap, answer evidence and inverse frequency. Traverse the full scope in both directions with at most twelve neighbors per card. Cancellation releases the temporary data. The UI collapses repeated equivalent comparisons, prefers duplicate/conflict leads and shows at most 100. Scoring measures the pre-display classifier. It does not imply visibility of every match at the cap.

The decision compares normalized goals including order, version, restrictions and polarity. A small RU/EN dictionary and restricted question patterns cover some paraphrases. Check alternative sets, ordered terms, opposite predicates and explicit integer quantities in matching units, with limited time conversions. Related terms (Dice ≥ 0.36) can only suggest inspection. The method is incomplete for free paraphrases, morphology, aliases, open predicates, decimal quantities, scope expressed only in the note, arbitrary units, rare languages and multiple plausible answers. The presence of a conflict suggestion determines neither truth nor which card should change.

A second explicit action reuses the already-ready compatible semantic runtime to shortlist up to eight other notes in scope. It ranks the eligible cards on each source, returns up to three and rechecks every shown peer. The cosine score describes the sources. The app computes the separate card verdict using the same rules. No hidden semantic initialization or separate vector store. Neither a real note index nor a trained reranker is used in the blind synthetic test.

## Optional model

Preview for local model → inspect the destination, exact system message and both questions and answers → Send this pair. Only a configured Ollama profile at http://127.0.0.1:PORT/v1 without a key or cloud model identifier can offer a ticket. Operators must verify that the local service itself will not forward data. Recheck active identity, disk source, reserved paths, service markers, editor consistency and connection before sending and before showing a result. The host reuses the existing single-request completion transport with no retry. Closing, cancelling, or an invalid answer produces no decision. Already received data cannot be recalled. No history, grades, paths or prompts from other features in the payload. Votes have no authority over schedules or content. Review both sources manually. Defer only hides a row.

[40 development pairs](dev.tsv) plus 1,000 synthetic distractors. [First pass](dev-first.json) found 8/10 per class with zero false positives. Errors included position of clauses and paraphrases. Development data informed the final rules. [Local model observations](qwen-dev.json) are separate, using [Qwen3 1.7B](https://huggingface.co/Qwen/Qwen3-1.7B-GGUF) [Q4_K_M weights](https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/tree/d7f544eead698dbd1f15126ef60b45a1e1933222) and [llama.cpp b13171](https://github.com/ggml-org/llama.cpp/releases/tag/b13171) inside an unshared network namespace. The [driver](../../scripts/r23/local.py) uses a fixed seed, thinking disabled and 16 output tokens. Raw D/C precision was 8/12 and 3/7, recall 8/10 and 3/10. The extra template options are laboratory controls. Serving an arbitrary model in Ollama can differ. The model stays advisory. No model on the independent test. No redistributed weights or paid requests.

## Assessment

[Prespecified method](PROTOCOL.md), [independent receipt](seal.json). One AI author, 48 English, 48 Russian and 24 mixed pairs. Opaque identifiers. Publication excludes labels, prompts from the sealed cases, hidden links and any unreviewed content. Before scoring, pin runtime bundle, evaluator, seal and development fixture. The [evaluator](../../scripts/r23/pairs.mjs) materializes all decisions on pairs and shuffled collection before accessing labels and links. Unannotated neighbors are unjudged. Treat their count as a review burden. A targeted manual review is still required even if point estimates meet both thresholds.

## Primary independent outcome

[One completed run](independent.json) at 60a939c with [the pinned classifier](freeze.json). A structural error on the first attempt was caught by the production parser. One question used a reserved delimiter. No predictions or labels had been read back. The [evaluator amendment](freeze-admission.json) accounts for rejected input instead of crashing. The byte-identical classifier ran with 239 admitted cards and all 120 original pairs in the denominator. The excluded card was part of a duplicate. The private evidence includes 1,855 distinct candidate pairs, 100 annotated and 1,755 unjudged. No calibration on closed examples.

|Stage|Duplicates|Conflicts|
|---|---:|---:|
|Found partner in either top 12|26/30 (86.7%)|27/30 (90%)|
|Wilson 95% for retrieval|70.3–94.7%|74.4–96.5%|
|Correct label on supplied pairs|0/30|0/30|
|Correct after retrieval|0/30|0/30|
|Classifier recall, 95% Wilson|0% (0–11.4%)|0% (0–11.4%)|
|Precision|undefined (0 predictions)|undefined (0 predictions)|

The first detector assigned 7 positive duplicate pairs and 13 positive conflict pairs to related. It assigned 22 and 17 respectively to unrelated. This is a material failure in goal and answer recognition after successful retrieval. A normalized goal key is too strict as a prerequisite for a positive decision. The development cases were much easier. The [earlier R21 result](../benchmark-lab/runs/R21/LEADERBOARD.md) used different pairs. There is no paired estimate of a change in recall from that earlier study. R17-10, R17-11 and R17-20 fail. The old R17-19 precision observation cannot transfer to a classifier with zero predictions. No claim for open collection precision or competitive rank.

## Manual fallback

Find pairs to review on any library card exposes its top-12 candidates plus reverse links (combined UI limit 100), including those without a positive or related verdict. Keep the two sources visible for users who wish to compare them or ask a local model. This changes presentation only. The frozen detector, runtime hash and failed result stand. No retest on the closed data. A second, development-only wording experiment was stopped after five completions when model paging exceeded 19 GB of disk reads. The in-flight request returned 503 at shutdown. No usable aggregate or change of production prompt from that experiment. The first 40-row evaluation is complete.
