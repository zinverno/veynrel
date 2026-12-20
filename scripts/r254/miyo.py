"""Generate an isolated runner from the pinned service driver. Both filters use one index."""
import os,subprocess,sys
from pathlib import Path
src=Path('scripts/r25c/miyo.py').read_text().replace('==72','==192').replace('else 72','else 192').replace('==32','==144').replace('timeout=580','timeout=3000')
src=src.replace('            folders={}', '            start=time.monotonic()\n            folders={}')
a=src.index('            queries=[]')
b=src.index('            assert len(queries)',a)
src=src[:a]+'''            assert not pool
            for _ in range(600):
                if 'llama-server is healthy and ready' in Path('local.log').read_text():break
                assert proc.poll() is None
                time.sleep(.2)
            else:raise RuntimeError('Model never ready')
            indexMs=1000*(time.monotonic()-start)
            queries=[]
            for q in cases:
                row=dict(id=q['id'])
                for filtered in [False,True]:
                    names={stem+'.md' for stem in q['pool']} if filtered else set(docs)
                    assert len(names)==(12 if filtered else 192)
                    assert not filtered or {p for p in docs if any(k.lower() in p.lower() for k in names)}==names
                    args=[v for p in sorted(names) for v in ['--path',p]] if filtered else []
                    t=time.monotonic()
                    data=json.loads(cli('search',q['query'],'--folder','Free',*args,'--limit','10','--json'))
                    paths=list(dict.fromkeys(r['path'].removeprefix('Free/') for r in data['results']))
                    assert set(paths)<=names
                    row['limited' if filtered else 'paths']=paths
                    row['poolMs' if filtered else 'ms']=1000*(time.monotonic()-t)
                queries.append(row)
                with open('record.ndjson','a') as f:print(json.dumps(row),file=f)
''' +src[b:]
src=src.replace('range(330)', 'range(1500)').replace('range(180)', 'range(1500)').replace('model=digest,indexed','model=digest,indexMs=indexMs,indexed')
out=Path(os.environ['BASE'])/'runs/miyo-control.py'
with out.open('x') as f:f.write(src)
sys.exit(subprocess.call([sys.executable,'-B',str(out)]))
