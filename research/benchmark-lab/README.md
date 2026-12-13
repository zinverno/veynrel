# Veynrel Benchmark Lab

Offline research only. Run at repository root with Python 3.10+ and the locked Node tooling. Replay runs no plugin or provider. [Protocol](PROTOCOL.md), [public fixture origin](fixtures/README.md), [baseline](runs/R16/EVIDENCE.md), [review matrix](ACCEPTANCE.csv).

```sh
lab=research/benchmark-lab
python3 -B -m unittest discover -s "$lab/tools"
out=$(mktemp -d)
python3 -B "$lab/tools/lab.py" prepare "$out/vault"
python3 -B "$lab/tools/lab.py" replay "$out/replay" "$lab/runs/R20/replay-v2/run.json"
python3 -B "$lab/tools/lab.py" verify "$out/replay"
diff -ru "$lab/runs/R20/replay-v2" "$out/replay"
```

Replay v2 uses the same observations after moving the Node harnesses into scripts/benchmark-lab. For the historical v1 layout, use commit f5a2d4d. No observation was regenerated. The replay is retrospective and intentionally pinned. Its original 9 observations and candidate are development traces. Two assignments per participant cover startup and the Pine review path. The unit is a single material, unfit for generalization. Identical artifacts must compare byte for byte. To establish a new series, change the panel ID and input paths in a separate adapter revision, freeze a new manifest with `lab.py freeze NEW` and preserve old evidence at its commit. Never compare across a changed panel. SHA256SUMS detects damage, it cannot authenticate its own origin.

## Physical desktop adapter

Linux native setup follows scripts/native/run.py. Prepare BASE outside the repository with empty runs/ and assets/<id>/ containing only the three licensed release artifacts. Match runs/R16/sources.json including exact hashes. For redesign build commit 3d63d9f. For candidate run npm ci and npm run build in this checkout. Network namespaces must be supported. Use synthetic data only. Remote access is disabled, loopback remains available. Run as the ordinary user.

```sh
export BASE
"$lab/run-native" new-pine candidate
python3 -B "$lab/tools/scale.py" new-scale
```

One fresh profile per participant. Inspect each log and isolation/result.json. Require exit 0, closed CDP and clean process group. Never publish raw profiles. The CDP agent and runtime never read reviewer files. Do not mount private gold below the repository or assets. For independent review, `lab.py blind NEW_DIR answers.jsonl` expects arm, case_id (unique per card within arm), source, question, answer. Distribute only ballot.jsonl after removing identifying language. `lab.py judge NEW.jsonl ballot.jsonl first.jsonl second.jsonl` takes boolean useful judgments keyed by case_id, preserves missing and conflicting votes. Never infer adjudication from reviewer count. Use tools/score.py for multi-criterion adjudicated data. `lab.py compare NEW.json left.json right.json [clusters.json]` accepts two equally keyed maps of boolean outcomes and optional unit-to-cluster mapping. No exact test across dependent pairs. No overall score. Missing trials are visible in assignments and cannot be silently removed from a paired analysis.

The finance fold operates on decimal strings and refuses duplicate attempts, missing reservations and overages. Unreconciled reserves stay held. The Lab has no live dispatcher. [Separate estimate](LIVE_ESTIMATE.md).

## R25.4 · targeted comparisons

[Results](../r254/LEADERBOARD.md) · [Preregistered thresholds](../r254/PROTOCOL.md) · [Replay without a provider](../r254/REPLAY.md) · [All 98 criteria](../r254/ACCEPTANCE.csv) · [Previous matrix after CI](../r254/history/ACCEPTANCE-after-CI.csv)

The R25.4 report separates new routing decisions from replay of the previous decisions, new desktop operations, and historical checks. Human REC-Q and the next blind Recall audit remain sealed.

## R25.5 · final competitive quality gate

[Leaderboard](../r255/LEADERBOARD.md) · [Protocol](../r255/PROTOCOL.md) · [Offline replay](../r255/REPLAY.md) · [98 criteria](../r255/ACCEPTANCE.csv) · [History after R25.4 CI](../r255/history/ACCEPTANCE-after-CI.csv)

The new independent Organization comparison uses 96 paired assignments and topic-level uncertainty. The Recall classifier comparison uses disclosed development pairs. Two blind AI ratings of card generation remain preliminary. Historical Discover and Health results retain their original scope.
