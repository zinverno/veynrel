"""Integrity only. No generator, prompt, source content or answer key in the report."""
import hashlib, json, os
from pathlib import Path
from collections import Counter

def panel():
    receipt = json.loads(Path('research/benchmark-lab/holdout-receipt.json').read_bytes())
    root = Path(os.environ['OLD'])/'private-holdout'
    hashes = {}
    def read(name):
        data = (root/name).read_bytes()
        hashes[name] = hashlib.sha256(data).hexdigest()
        assert hashes[name] == receipt['sha256'][name]
        return data
    sources = list(map(json.loads, read('inputs/sources.jsonl').splitlines()))
    gold = list(map(json.loads, read('reviewer/source-gold.jsonl').splitlines()))
    read('reviewer/rubric.md')
    read('reviewer/strata.jsonl')
    mapping = {g['case_id']:g for g in gold}
    assert len(gold)==len(sources)==len(mapping)==96 and set(mapping)=={s['case_id'] for s in sources}
    assert sum(len(g['atoms']) for g in gold)==216
    assert Counter((s['lang'],mapping[s['case_id']]['sufficient']) for s in sources)=={
        (lang,ok):36 if ok else 12 for lang in ['ru','en'] for ok in (True,False)}
    return sources, hashes

if __name__=='__main__':
    print(json.dumps(dict(verified=panel()[1],sources=96,atoms=216,sufficient=72,insufficient=24,
                          generation='NOT_RUN',humanRatings='NOT_RUN'),indent=2))
