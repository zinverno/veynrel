"""Generate new custom-policy probes from the same external py-fsrs 6.3.2 as Veynrel v1.

python -B scripts/r24/fsrs-oracle.py /path/to/py-fsrs-9446cb0
The inputs here are deterministic parity probes. No parameter training.
"""
from datetime import datetime, timedelta, timezone
import hashlib
from pathlib import Path
import sys

root = Path(sys.argv[1]).resolve()
assert hashlib.sha256((root / "fsrs/scheduler.py").read_bytes()).hexdigest() == \
    "dd04d86ba98ee22106f6bbdb7eede00fa3c848dbf15d18e33db4584f333bac46"
sys.path.insert(0, str(root))
from fsrs import Card, Rating, Scheduler
from fsrs.scheduler import DEFAULT_PARAMETERS

w = list(DEFAULT_PARAMETERS)
w[2], w[20] = 3.125, 0.22
scheduler = Scheduler(parameters=w, learning_steps=tuple(timedelta(minutes=m) for m in (1, 3, 10, 30)),
                      relearning_steps=tuple(timedelta(minutes=m) for m in (2, 8, 15)),
                      enable_fuzzing=False, desired_retention=0.93)
at = datetime(2026, 1, 1, tzinfo=timezone.utc)
card = Card(card_id=1, due=at)
for grade in (3, 3, 2, 3, 3, 1, 3, 3, 3, 4):
    card, _ = scheduler.review_card(card, Rating(grade), review_datetime=at)
    print(grade, int((card.due-at).total_seconds()*1000), card.stability, card.difficulty)
    at = card.due
