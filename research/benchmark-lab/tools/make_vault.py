#!/usr/bin/env python3
"""Build only NEW disposable directories. Never copy gold into the model vault."""
import argparse, json, hashlib, random
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def rows(p): return [json.loads(l) for l in p.read_text(encoding='utf-8').splitlines() if l.strip()]
def create(path, count):
    if path.exists(): raise ValueError('destination already exists; choose a NEW directory')
    path.mkdir(parents=True)
    for r in rows(ROOT/'fixtures/development-inputs.jsonl'):
        f=path/'Sources'/(r['case_id']+'.md'); f.parent.mkdir(exist_ok=True)
        f.write_text(r['text'],encoding='utf-8')
    for r in rows(ROOT/'fixtures/pair-inputs.jsonl'):
        for side in ['left','right']:
            f=path/'Pair-audit'/(r['case_id']+'-'+side+'.md'); f.parent.mkdir(exist_ok=True)
            c=r[side]
            f.write_text(f"# {r['case_id']} {side}\n\nContext: {r['context']}\n\n## Flashcards\n#flashcards/audit {c['question']}::{c['answer']}\n",encoding='utf-8')
    (path/'Vocabulary').mkdir()
    (path/'Vocabulary'/'Spanish.md').write_text('---\nveynrel-recall: vocabulary\nrecall-language: es\nrecall-translation-language: ru\nrecall-direction: both\ntags:\n  - flashcards/languages/es/travel\n---\n\n## Vocabulary\ngracias::спасибо\nde nada::не за что\n¿Cuánto cuesta?::Сколько стоит?\n',encoding='utf-8')
    # Separate synthetic scale corpus; totals also include the above fixtures.
    if count:
        (path/'Scale').mkdir()
        for i in range(count):
            (path/'Scale'/f'scale-{i:06d}.md').write_text(f'# Synthetic record {i}\n\nThis fixture defines identifier V{i:06d}.\n\n## Flashcards\n#flashcards/scale What is the identifier of record {i}?::V{i:06d}\n',encoding='utf-8')
    files=sorted(path.rglob('*.md'))
    return {'destination':str(path),'markdown_files':len(files),'scale_cards':count,'sha256':{f.relative_to(path).as_posix():hashlib.sha256(f.read_bytes()).hexdigest() for f in files}}
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('destination',type=Path);p.add_argument('--scale',type=int,default=0,choices=[0,100,1000,5000,10000]);a=p.parse_args();print(json.dumps(create(a.destination,a.scale),ensure_ascii=False,indent=2))
