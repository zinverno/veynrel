"""Restrict a new regression report to the verified desktop runtime."""
from pathlib import Path
import hashlib,json,os
root=Path('research/r256')
logs=Path(os.environ['BASE'])/'runs'
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
assets={p:sha(p) for p in ['main.js','manifest.json','styles.css']}
assert {p:h for h,p in (s.split() for s in (logs/'production.hash').read_text().splitlines())}==assets
assert assets==json.loads(Path('research/r255/native/installer.json').read_bytes())['assets']
exits={r[1]:int(r[3]) for line in (logs/'verification.log').read_text().splitlines() if (r:=line.split())[2]=='exit'}
assert len(exits)==18 and set(exits.values())=={0}
proof={}
for name,expected in [('full',['251 passed (251)','5979 passed (5979)']),('full-lint',['0 errors, 6 warnings','tsc --noEmit','esbuild.config.mjs production']),('recall-mut',['11/11 Recall mutations killed']),('lab',['Ran 11 tests','OK']),('isolation',['pass 2','fail 0'])]:
    log=logs/(name+'.log')
    assert all(s in log.read_text() for s in expected)
    proof[name]=dict(verified=expected,sha256=sha(log))
native=json.loads((root/'native/media.json').read_bytes())
assert len(native['scenarios'])==14 and sum(native['scenarios'].values())==301
for f in [native['video'],native['gate']]:
    assert f['sha256']==sha(logs.parent/'delivery'/f['name'])
for f,info in native['screens'].items():assert info['sha256']==sha(logs.parent/'delivery'/f)
assert 'SyntaxError' in next((Path((logs/'probe-0.log').read_text().splitlines()[0])).rglob('harness.log')).read_text()
result=dict(runtime=assets,logExits=exits,proof=proof,
    initialDiagnostic='JS parse error before app startup in separate pause probe. Corrected probe rerun in two fresh profiles.',
    delaySHA256=sha(root/'delays.json'),mediaSHA256=sha(root/'native/media.json'))
with (root/'regression.json').open('x') as out:json.dump(result,out,indent=2)
