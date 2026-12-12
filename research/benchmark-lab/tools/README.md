# Runnable starter tools (Python 3.10+ standard library)

From the unpacked package:

```sh
python tools/make_vault.py /tmp/recall-development-NEW
python tools/make_vault.py /tmp/recall-scale-NEW --scale 1000
python tools/test_scoring.py
python tools/score.py generation observations.jsonl --gold fixtures/development-gold.jsonl
python tools/score.py pairs pair-observations.jsonl --gold fixtures/pair-gold.jsonl
python tools/score.py prediction heldout-predictions.jsonl
```

Generation observation rows: `case_id`, `status` in valid/invalid/timeout/unknown/not_run/unsupported/refused/transport_error, `explicit_no_card` boolean (only valid explicit abstention), `cards` list. Each generated card has reviewer booleans `grounded,atomic,clear,conditions,useful,nonduplicate`, and `atom_ids` (independently reviewed coverage). Preserve rejected and duplicate outputs. Missing assignments are NOT_RUN; only reviewed valid useful nonduplicate cards count. The scorer cannot infer correctness from text. An empty observation file is legitimate evidence of no tests run, not 100% quality. For pair scoring: `case_id,prediction` (four classes or uncertain/missing/invalid/unsupported). For prediction scoring: `case_id,user_id,probability,target` (0/1); ensure temporal heldout and exact common inclusion before use. This starter computes point metrics and calibration, not confidence intervals or optimizer weights; implement paired cluster bootstrap/CI in Lab. A missing unsupported arm is shown separately rather than erased. Native adapters, licensing, data validation beyond this small schema, and real measurements remain implementation tasks.

