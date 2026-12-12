"""Stage pinned public assets and synthetic inputs only. No plugin gets the review key."""
import hashlib,os,json,subprocess
from pathlib import Path
base=Path(os.environ['BASE'])
assets=base/'assets'
sources=json.loads(Path('research/benchmark-lab/runs/R16/sources.json').read_bytes())
prior=json.loads(Path('delivery/benchmark/controls/releases.json').read_bytes())
meta=json.loads(Path('research/r25/campaign.json').read_bytes())
root=base/'secure/campaign'
if not root.exists():
    result=subprocess.check_output(['python','-B','scripts/r25/campaign.py'])
    assert json.loads(result)==meta
subprocess.run(['sha256sum','-c','--quiet','SHA256SUMS'],cwd=root,check=True)
sha=lambda data:hashlib.sha256(data).hexdigest()
assert sha((root/'schedule.jsonl').read_bytes())==meta['schedule'] and sha((root/'input-only.zip').read_bytes())==meta['inputArchive']
for arm in sources:
    name=arm['id']
    if name in ('anki','py-fsrs'):continue
    dest=assets/name
    dest.mkdir(exist_ok=True)
    for f in ('main.js','manifest.json','styles.css'):
        data=(Path(os.environ['OLD'])/'assets'/name/f).read_bytes()
        assert sha(data)==arm['hashes'][f]
        if not (dest/f).exists():(dest/f).write_bytes(data)
        assert (dest/f).read_bytes()==data
for arm in prior:
    if arm['id'] not in ('find-unlinked-files','obsidian-linter','smart-connections','copilot'):continue
    dest=assets/arm['id']
    dest.mkdir(exist_ok=True)
    for f,digest in arm['sha256'].items():
        if not (dest/f).exists():
            url=arm['url'].replace('/tag/','/download/')+'/'+f
            call=subprocess.run(['curl','-qfsSL','--max-time','60','--proto','=https',url],stdout=subprocess.PIPE)
            if call.returncode or sha(call.stdout)!=digest:
                print(arm['id'],f,'blocked',call.returncode,flush=True)
                break
            (dest/f).write_bytes(call.stdout)
        assert sha((dest/f).read_bytes())==digest
    else:print(arm['id'],'verified',flush=True)
