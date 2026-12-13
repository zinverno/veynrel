"""Offline R25.7 replay. Never launches Obsidian or requests model predictions."""
from pathlib import Path
import re,subprocess
from aa import root,read
assert __debug__
def run(*args):subprocess.run(args,check=True)
run('node','scripts/r257/replay.mjs')
run('node','scripts/r257/plan.mjs')
for item in ['score','analyze','matrix']:run('python3','-B',f'scripts/r257/{item}.py')
run('node_modules/.bin/vitest','run','--maxWorkers=1','scripts/r257/evidence.test.mjs','scripts/r256/classify.test.mjs',
    'scripts/r255/decision.test.mjs','recallPairCloud.test.ts','recall/pairAdvice.test.ts','recall/pairs.test.ts')
previous=read('research/r256/qualification.json')
named=[r['id'][:6] for panel in ['dev','stability','dense'] for r in previous[panel]['decisions'] if r['reason']=='targets']
table=(root/'REVIEW.md').read_text().split('Итого')[0]
assert len(named)==len(set(named))==20 and all(table.count(k)==1 for k in named)
for doc in root.glob('*.md'):
    for path in re.findall(r'\]\(([^ )]+)\)',doc.read_text()):
        if not path.startswith('https://'):assert (doc.parent/path.split('#')[0]).is_file(),path
for file in ['R25_PROGRESS.md','docs/roadmap/vault-assistant-plan.md']:
    doc=Path(file).read_text().splitlines()[:20]
    assert all(v in '\n'.join(doc) for v in ['R25.7','R25.8','R25.9','R26','R27','NOT_RUN','BLOCKED','FAIL','auto-merge'])
print('Verified R25.7 archive, abstentions, A/A, roadmap and unchanged 98 statuses')
