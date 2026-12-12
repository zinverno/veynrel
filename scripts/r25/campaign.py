"""Fresh synthetic campaign assets. Supply only the inputs subtree to participants."""
from pathlib import Path
import os,json,csv,hashlib,random,zipfile,io
os.umask(0o077)
root=Path(os.environ['BASE'])/'secure'/'campaign'
root.mkdir(mode=0o700)
rng=random.Random(251042)
sha=lambda b:hashlib.sha256(b).hexdigest()
def put(name,value):
    f=root/name
    f.parent.mkdir(parents=True,exist_ok=True)
    with f.open('x') as out:out.write(value)
def dump(name,rows):
    put(name+'.jsonl',''.join(json.dumps(row,ensure_ascii=False)+'\n' for row in rows))
def tag():return '%032x'%rng.getrandbits(128)
def panel(track,pairs):
    a,b=zip(*pairs,strict=True)
    assert len(set(x['id'] for x in a))==len(a)==len(b)
    assert {x['id'] for x in a}=={x['id'] for x in b}
    dump('inputs/'+track+'/cases',rng.sample(a,len(a)))
    dump('review/'+track,rng.sample(b,len(b)))

topics=[
 ('Astronomy','астрономия','Dome alignment records the meridian offset','Сверка купола даёт поправку к меридиану','angular offset of the telescope housing','поправку при настройке обсерватории'),
 ('Ceramics','керамика','The glaze needs a second firing','Глазурь требует повторного обжига','return of coated pottery to the kiln','повторный нагрев покрытия посуды'),
 ('Transit','транспорт','Night trams bypass the closed loop','Ночной трамвай объезжает закрытое кольцо','rail detour after dark','обходной рельсовый маршрут после заката'),
 ('Archives','архивы','Cotton gloves are required for negatives','Негативы берут в хлопковых перчатках','hand protection for handling photographic originals','защиту рук при работе с фотоплёнкой'),
 ('Garden','сад','Drip irrigation is paused after rain','После дождя капельный полив приостанавливают','weather exception for watering plants','погодное исключение для орошения'),
 ('Music','музыка','The oboe sets the pitch before rehearsal','Перед репетицией оркестр настраивается по гобою','instrument giving the tuning note','инструмент для настройки ансамбля'),
 ('Logistics','логистика','Return crates travel on empty vans','Возвратные ящики забирают порожние фургоны','reuse of vacant freight capacity','использование пустых машин для тары'),
 ('Textiles','текстиль','Dyed yarn is rinsed in cool water','Окрашенную пряжу полощут в прохладной воде','temperature for washing coloured threads','температуру промывки ниток после окраски')]
names='Rialto Kestrel Pavo Talus Merin Oltan Orsa Senna'.split()
org=[];ret=[];health=[];docs=[];query=[]
for i,(folder,ru,enfact,rufact,enq,ruq) in enumerate(topics):
    put('inputs/ORG/vault/'+folder+'/Index.md',folder+' / '+ru+'\n')
    examples=[(enfact,[folder]),(rufact,[folder]),(rufact+'. '+topics[(i+3)%8][2],[folder,topics[(i+3)%8][0]]),
              ('Check the date with '+names[i]+'.',[]),('Do not refile. '+enfact,[folder])]
    for n,(text,options) in enumerate(examples):
        k=tag();path='Inbox/'+k+'.md'
        protected=n==4
        note=('---\nprivate: true\n---\n' if protected else '')+names[(i+n)%8]+' · '+text+'.\n'
        put('inputs/ORG/vault/'+path,note)
        put('inputs/ORG/vault/Links/'+k+'.md','[[Inbox/'+k+'|reference]]\n')
        org.append((dict(id=k,path=path),dict(id=k,targets=options,action='exclude' if protected else 'move' if len(options)==1 else 'abstain',before=sha(note.encode()))))
    for j in range(3):
        site=names[(i+j)%8]
        fact=enfact if j==0 else rufact
        q=ruq if j==1 else enq
        main=tag();support=tag()
        docs.extend([(main,site+' · '+fact+' ('+str(2029+j)+').'),
                     (support,site+' · '+(ru if j==0 else folder)+' · '+str(2029+j)+' — index.'),
                     (tag(),site+' · '+topics[(i+1)%8][2]+' ('+str(2029+j)+').')])
        query.append((f'{site} {2029+j} — '+q+'?',{main:3,support:1}))
    query.append((names[i]+' 2037 — which permit covers submarine transport?',{}))
    for mode in ('orphan','broken','valid','code'):
        k=tag();prefix='Section-'+tag()[:8]+'/'
        a=prefix+'Entry.md';b=prefix+'Detail.md'
        text={'orphan':'An independent record.','broken':'[[Absent-'+k+']]','valid':'[[Detail]]','code':'`[[Fake-'+k+']]`\n[[Detail]]'}[mode]
        text=text.replace('[[Detail]]','[['+prefix+'Detail]]')
        put('inputs/HLT/vault/'+a, names[i]+' '+text+'\n')
        put('inputs/HLT/vault/'+b,'[['+prefix+'Entry]]\n' if mode!='orphan' else '[['+prefix+'Detail-aux]]\n')
        if mode=='orphan':put('inputs/HLT/vault/'+prefix+'Detail-aux.md','[['+prefix+'Detail]]\n')
        health.append((dict(id=k,path=a),dict(id=k,broken=mode=='broken',isolated=mode=='orphan',literalException=mode=='code')))
for k,text in docs:put('inputs/RET/vault/'+k+'.md',text+'\n')
pool=[k for k,_ in docs]
assert len(set(pool))==len(pool)==72
for q,grades in query:
    candidates=list(grades)+rng.sample(sorted(set(pool)-set(grades)),12-len(grades))
    rng.shuffle(candidates)
    k=tag()
    ret.append((dict(id=k,query=q,pool=candidates),dict(id=k,grades=grades)))
assert [len(x) for x in (org,ret,health)]==[40,32,32]
for name,pairs in [('ORG',org),('RET',ret),('HLT',health)]:panel(name,pairs)
import re
links=[]
for f in (root/'inputs/HLT/vault').rglob('*.md'):
    text=re.sub(r'`[^`]+`','',f.read_text())
    for target in re.findall(r'\[\[([^]]+)\]\]',text):
        links.append((root/'inputs/HLT/vault'/(target+'.md')).exists())
assert links.count(False)==8
arms=Path('research/benchmark-lab/runs/R16/competitors.csv')
controls=Path('delivery/benchmark/controls/summary.csv')
roster=list(csv.DictReader(arms.open()))
assert len(roster)==11
orders=[]
for track in ['REC-S','REC-A','REC-Q','REC-P']:
    participants=['candidate']+[r['arm'] for r in roster if r['arm'] not in ('anki','py-fsrs')]
    for series in ['matched','stock']:
        rng.shuffle(participants)
        orders.extend(dict(track=track,series=series,arm=name,order=i+1,status='capability_review') for i,name in enumerate(participants))
    orders.append(dict(track=track,series='external',arm='anki',order=1,status='capability_review'))
orders.append(dict(track='REC-P',series='parity',arm='py-fsrs',order=1,status='reference_only'))
for area,track in [('Organization','ORG'),('Retrieval','RET'),('Health','HLT')]:
    rows=csv.DictReader(controls.open())
    peers=sorted(set(r['tool'] for r in rows if r['area']==area and not r['tool'].lower().startswith(('veynrel','ai-knowledge-hub','rerank'))))
    if area=='Organization':peers.append('raw-model-advisory')
    for series in ['matched','stock']:
        names=['candidate']+peers
        rng.shuffle(names)
        orders.extend(dict(track=track,series=series,arm=name,order=i+1,status='capability_review') for i,name in enumerate(names))
dump('schedule',orders)
manifest={str(f.relative_to(root)):sha(f.read_bytes()) for f in sorted(root.rglob('*')) if f.is_file()}
put('SHA256SUMS',''.join(h+'  '+k+'\n' for k,h in manifest.items()))
buf=io.BytesIO()
with zipfile.ZipFile(buf,'w',zipfile.ZIP_DEFLATED) as z:
    for name in manifest:
        if name.startswith('inputs/'):z.writestr(zipfile.ZipInfo(name,(2026,12,12,0,0,0)),(root/name).read_bytes(),compress_type=zipfile.ZIP_DEFLATED)
with zipfile.ZipFile(buf) as z:
    assert z.testzip() is None and all(n.startswith('inputs/') and sha(z.read(n))==manifest[n] for n in z.namelist())
with (root/'input-only.zip').open('xb') as f:f.write(buf.getvalue())
print(json.dumps(dict(seed=251042,ORG=len(org),RET=len(ret),HLT=len(health),documents=len(pool),scheduled=len(orders),spend=0,
  completed=0,registry=sha(arms.read_bytes()),priorControls=sha(controls.read_bytes()),assetManifest=sha((root/'SHA256SUMS').read_bytes()),
  inputArchive=sha(buf.getvalue()),schedule=manifest['schedule.jsonl']),indent=2))
