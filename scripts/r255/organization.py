"""Four disjoint synthetic vaults. Labels are not read here or sent to inference."""
from pathlib import Path
import json,os,hashlib,shutil
from urllib.parse import quote
base=Path(os.environ['BASE'])
root=Path('research/r255/panel')
sha=lambda file:hashlib.sha256((root/file).read_bytes()).hexdigest()
assert sha('seal.json')=='6b6f8d5ecfa549e5e686e04a57aeb5f34a6a810f0c09a3d9aa342465785288ac'
assert sha('org.json')==json.load(open(root/'seal.json'))['files']['org.json']
rows=json.load(open(root/'org.json'))
assert len(rows)==len(set(r['title'].casefold() for r in rows))==len(set(r['id'] for r in rows))==96
for part in range(4):
    dest=base/('org'+str(part))
    v=dest/'assets/ORG/vault'
    for p in ('Inbox','Links','Cross','Music','Design','Botany','Transport'):
        (v/p).mkdir(parents=True)
        if p not in ('Inbox','Links','Cross'):(v/p/'Index.md').write_text('# '+p+'\n')
    cases=[]
    for i,r in enumerate(rows[24*part:24*(part+1)]):
        assert set(r)=={'id','title','text'} and r['title'].replace(' ','').isalnum()
        title=r['title'];id=r['id'];p='Inbox/'+title;path=p+'.md'
        (v/path).write_text('# Details\n\n'+r['text']+' ^line\n')
        style=i%4
        alias='[['+p+'#Details|read]]'
        embed='![['+p+'#^line|sample]]'
        relative='[read](../'+quote(path)+'#Details)'
        absolute='![sample]('+quote(path)+'#%5Eline)'
        links=[['[['+p+'|source]]'],[relative],[alias,embed],[embed+' and '+relative,absolute+' and '+alias]][style]
        paths=['Links/'+title+'.md','Cross/'+id+'.md'][:len(links)]
        for f,s in zip(paths,links):(v/f).write_text(s+'\n')
        cases.append(dict(id=id,path=path,style=style,dependencies=paths))
    (v.parent/'cases.jsonl').write_text(''.join(json.dumps(r)+'\n' for r in cases))
    assert len(list(v.rglob('*.md')))==64
    shutil.copytree(base/'assets/clip-tidy',dest/'assets/clip-tidy')
    shutil.copy2(base/'offline',dest/'offline')
    (dest/'runs').mkdir()
