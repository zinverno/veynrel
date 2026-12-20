"""R24 driver with the precommitted case order and load rule only."""
import time
from pathlib import Path
src=Path('scripts/r24/scale.py').read_text()
a=src.index('cases=[]')
b=src.index('def load():')
src=src[:a]+"""
cases=[tuple(x) for x in json.loads(Path('research/r255/design.json').read_text())['cold']['cases']]
assert len(cases)==len(set(cases))==90
def observe():
    checks=[]
    for i in range(7):
        r=load()
        r['high']=r['load'][0]>os.cpu_count() or r['MemAvailable']<1572864
        checks.append(r)
        if not r['high'] or i==6:return checks
        time.sleep(10)

"""+src[b:]
def replace(a,b):
    global src
    assert src.count(a)==1
    src=src.replace(a,b)
replace('sources=[',"sources=['scripts/r255/scale.py','research/r255/design.json',")
# Six bounded local processes. Enforce an identical runtime and a complete,
# contiguous prefix even when the host limits the lifetime of a single process.
replace('    folder.mkdir()',"""    part=int(os.environ['BLOCK'])
    assert 0<=part<6
    if not part:folder.mkdir()""")
replace("write(folder/'run.json',dict(runId=name", "manifest=dict(runId=name")
replace("maxMedianRatio=1.20))","""maxMedianRatio=1.20)
    if not part:write(folder/'run.json',manifest)
    else:assert json.loads((folder/'run.json').read_text())==json.loads(json.dumps(manifest))
    previous=[json.loads(p.read_bytes()) for p in folder.glob(name+'-*.json')]
    assert sorted({(x['count'],x['trial'],x['arm']) for x in previous})==sorted(cases[:15*part])""")
replace('for n,k,arm in cases:' , '''for step,(n,k,arm) in enumerate(cases[part*15:part*15+15]):
        if step%3==0: checks=observe()''')
replace('resources=load()', 'resources=dict(loadGate=checks,cpu=os.cpu_count(),**load())')
exec(compile(src,'scripts/r24/scale.py','exec'))
