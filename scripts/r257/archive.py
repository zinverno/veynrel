"""One-time local export from the already disclosed synthetic pair sets only."""
import hashlib, json, re, sys
from pathlib import Path
from aa import root, read, save, digest
assert __debug__
base=Path(sys.argv[1])
archive=[]
def hashed(path,h):
    assert digest(path)==h
    return read(path)
def public(name):return read('research/'+name+'.json')
def record(series,uid,material,response,expected,vote,h):
    content=response['content']
    assert hashlib.sha256(content.encode()).hexdigest()==h
    cards=json.loads(material)
    assert len(cards)==2 and all(sorted(c)==['answers','question'] and len(c['answers'])==1 for c in cards)
    assert not re.search(r'Bearer |sk-[a-zA-Z0-9]{12}|/home/|api[_-]?key|gen-[0-9]{5}',material+content,re.I)
    assert expected in ('duplicate','conflict','related','unrelated')
    archive.append(dict(series=series,id=uid,material=material,content=content,usable=response['usable'],gold=expected,
                        original=vote,sha=h))
pilot=public('r25/pilot')
for i in [3,4]:
    body=pilot['bodies'][i]
    text=(base/'veynrel-r25-1/secure'/f'result-{i+1}.txt').read_text()
    h=public('r25/ledger')['slots'][i]['responseSHA256']
    record('r25-pilot',str(i+1),body['messages'][1]['content'],dict(content=text,usable=True),
           pilot['expected'][i-3],public('r25/pilot-results')['outcomes'][i]['direct'],h)
def collect(lab,phase,results,queue):
    for i,(r,q) in enumerate(zip(results,queue,strict=True),1):
        p=folder/'secure'/f'{phase}-{i}.out'
        out=read(p) if p.is_file() else dict(content='',usable=False)
        assert r.get('id',q['id'])==q['id']
        series=lab+'-'+phase
        if lab=='r25c' and phase=='dev':series+='-new' if r['current'] else '-prior'
        if lab=='r252':series+='-'+r['arm']
        if lab=='r25b' and phase=='audit' and i>120:series+='-sample'
        record(series,q['id'],q['messages'][1]['content'],out,r['expected'],r.get('actual',r.get('label')),r['sha'])
for lab,rev in [('r25b','1b'),('r25c','1c')]:
    folder=base/('veynrel-r25-'+rev)
    plan=public(lab+'/plan')
    proof=public(lab+'/freeze')['proof']['hashes']
    def exposed(name):return hashed(folder/'independent'/name,proof[name])
    gold={r['id']:r['label'] for r in exposed('gold.json')}
    if lab=='r25b':
        compact={r['id']:i for i,r in enumerate(exposed('compact.json'))}
        for row in exposed('compact-gold.json'):
            a,b=sorted(compact[row[k]] for k in ('leftId','rightId'))
            gold[f'c-{a}:{b}']=row['label']
        for phase,name,n in [('select','replay',16),('challenge','challenge',12)]:
            collect(lab,phase,public('r25b/admission')[name]['results'],read(folder/'secure'/(phase+'.json'))[:n])
    else:
        for phase in ('dev','qualification','final-dev','property'):
            results=public('r25c/'+('admission' if phase=='dev' else phase))['results']
            collect(lab,phase,results,hashed(folder/'secure'/(phase+'.json'),public(lab+'/'+phase+'-plan')['sha']))
    audit=hashed(folder/'runs/closed/predictions.json',Path('research/'+lab+'/predictions.sha256').read_text().strip())
    collect(lab,'audit',[dict(r,expected=gold[r['id']]) for r in audit],hashed(folder/'secure/audit.json',plan['queue']))
folder=base/'veynrel-r25-2'
dev=Path('research/r252/development.tsv').read_text().strip().splitlines()
rows=public('r252/development')['out']
collect('r252','dev',[dict(r,expected=dev[int(r['id'])].split('\t')[0]) for r in rows],
        hashed(folder/'secure/dev.json',public('r252/dev-plan')['sha']))
folder=base/'veynrel-r25-3'
for phase in ('slot','dev'):
    labels={r['id']:r['label'] for r in public('r252/panel/rec-gold')}
    data=[dict(r,expected=labels[r['id']]) for r in public('r253/'+phase+'-outputs')['out']]
    collect('r253',phase,data,hashed(folder/'secure'/(phase+'.json'),public('r253/'+phase+'-plan')['sha']))
assert len(archive)==len(set((r['series'],r['id']) for r in archive))==698
path=root/'disclosed.json'
if path.exists():assert read(path)==archive
else:save(path,archive)
print(len(archive),'disclosed pairs checked')
