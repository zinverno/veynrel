from pathlib import Path
import os,json
p=Path(os.environ['PREV'])/'independent'
def read(name):return json.loads((p/(name+'.json')).read_bytes())
out={}
for group,info in json.loads((Path(os.environ['BASE'])/'carddev-routes.json').read_bytes()).items():
    routes=info['routes']
    ids=[r['id'] for r in read(group)]
    if group=='collection':
        truth={r['id']:r['label'] for r in read('gold')}
        links=[dict(r,label=truth[r['id']]) for r in read('links')]
    else:links=read(group+'-gold')
    gold={}
    for link in links:
        i,j=sorted(ids.index(link[k+'Id']) for k in ('left','right'))
        gold[f'{i}:{j}']=link['label']
    assert len(gold)==(120 if group=='collection' else len(ids)*(len(ids)-1)//2)
    result=out[group]={}
    for key in ['truth','quick','adaptive','deep1','deep3','deep5','deep8','expanded','qa1','qa3','qa5','qa8','q1','q3','q5','q8']:
        chosen=gold if key=='truth' else {k for k,v in routes.items() if v.get(key)}
        result[key]=[len(chosen),*[sum(gold.get(k)==s for k in chosen) for s in ('duplicate','conflict')]]
    print(group,result)
Path('research/r252/carddev.json').write_text(json.dumps(out,indent=2)+'\n')
