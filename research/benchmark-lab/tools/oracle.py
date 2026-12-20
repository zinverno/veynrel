"""Generate development expectations with the external MIT reference, never with Veynrel."""
from datetime import datetime, timezone
from pathlib import Path
import hashlib, json
from fsrs import Scheduler, Card, Rating, scheduler

assert hashlib.sha256(Path(scheduler.__file__).read_bytes()).hexdigest() == 'dd04d86ba98ee22106f6bbdb7eede00fa3c848dbf15d18e33db4584f333bac46'
engine = Scheduler(enable_fuzzing=False)
cases = json.loads((Path(__file__).resolve().parents[1]/'fixtures/scheduler-traces.json').read_text())
out = {}
for case in cases['traces']:
    if not case['valid']:
        continue
    now = case['start_at_ms']
    card = Card(card_id=1, due=datetime.fromtimestamp(now/1000, timezone.utc))
    states = out[case['case_id']] = []
    for event in case['events']:
        now += event['elapsed_ms']
        card, _ = engine.review_card(card, Rating[event['rating'].title()], datetime.fromtimestamp(now/1000, timezone.utc))
        states.append(dict(dueAt=round(card.due.timestamp()*1000), phase=card.state.name.lower(),
                           step=card.step, difficulty=card.difficulty, stability=card.stability))
print(json.dumps(out, indent=2))
