from pathlib import Path
import os,json,secrets,random
b=Path(os.environ['BASE'])
cases={x['id']:x for x in json.load(open('research/r255/generation.json'))}
rows=json.load(open('research/r255/generation-outputs.json'))
assert len(rows)==len(set((x['arm'],x['id']) for x in rows))==60
keys={}
for n in ['one','two']:
    tmp=b/'ratings'/n
    tmp.mkdir(mode=0o700,parents=True,exist_ok=True)
    pack=[]
    for i,x in enumerate(rows):
        k=secrets.token_hex(7);keys[k]=i
        case=cases[x['id']]
        pack.append(dict(key=k,text=case['text'],units=case['units'],cards=x['cards']))
    random.SystemRandom().shuffle(pack)
    with (tmp/'input.json').open('x') as out:json.dump(pack,out,indent=2,ensure_ascii=False)
with (b/'ratings/map.json').open('x') as out:json.dump(keys,out)
for a in {x['arm'] for x in rows}:
 print(a,[(r['state'],len(r['cards'])) for r in rows if r['arm']==a])
