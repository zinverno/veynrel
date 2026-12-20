"""Read-only public replay. Never load secure profiles, install plugins or contact providers."""
from decimal import Decimal as D
from pathlib import Path
import math,statistics,os,sys,hashlib,runpy,csv,json
if not __debug__:raise SystemExit('Enable assertions')
if len(sys.argv)>1:raise SystemExit('No arguments expected')
root=Path('research/r253')
def read(name):return json.loads((root/(name+'.json')).read_bytes())
def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def run(name):return runpy.run_path('scripts/r253/'+name+'.py')
def equal(a,b):
    if isinstance(a,float):assert math.isclose(a,b,abs_tol=1e-12)
    elif isinstance(a,dict):
        assert a.keys()==b.keys()
        for k,v in a.items():equal(v,b[k])
    elif isinstance(a,list):
        for x,y in zip(a,b,strict=True):equal(x,y)
    else:assert a==b
for p,h in read('freeze-rec')['hashes'].items():assert sha(p)==h,p
for line in (root/'freeze.txt').read_text().splitlines():
    if '  ' in line and len(line.split('  ')[0])==64:
        h,p=line.split('  ',1)
        if p in ['main.js','manifest.json','styles.css']:assert h==read('native/installer')['assets'][p]
        else:assert sha(p)==h
os.environ.setdefault('BASE','.')
panels=run('project')
for group,h in panels['seals'].items():
    seal='panel/seal-'+group
    assert sha(root/(seal+'.json'))==h
    for name,digest in read(seal)['files'].items():
        assert Path(name).name==name and sha(root/'panel'/name)==digest,name
for check,h in panels['reviews'].items():
    assert sha(root/'panel'/(Path(check).name+'.json'))==h
a=run('score-rec')['score']
equal(read('rec-score'),{p:a(p,q) for p,q in [('rec','audit'),('dense','dense')]})
s=run('score')
dev=read('retrieval-dev')
prior={r['id']:r['grades'] for r in read('../r252/panel/ret-gold')}
for name,ranks in dev['ranks'].items():
    rows=[dict(id=r['id'],paths=[dev['paths'][i] for i in r['paths']]) for r in ranks]
    m,_=s['evaluate'](rows,prior)
    equal(m,{k:dev['scores'][name][k] for k in m})
clean,_=s['evaluate'](read('clean-ranks'),prior)
print('Development, payload only',clean['ndcg'],clean['r10'])
equal(read('scores'),{k:s[k]() for k in ('search','health')})
# Exploratory sensitivity, binary independent responses only. Never change the primary gate.
second={r['id']:{a:1 for a in r['answers']} for r in read('panel/check-ret')}
gold=read('panel/ret-gold')
assert all(bool(second[q['id']])==bool(q['grades']) and
           (not q['grades'] or any(q['grades'].get(k)==3 for k in second[q['id']])) for q in gold)
for arm in ('bge','miyo'):
    m,_=s['evaluate'](read('search')[arm]['queries'],second)
    print('Second reader, full binary',arm,m['ndcg'],m['r10'])
equal(run('score-org')['score'](),read('org-score'))
equal(run('ratings')['result'],read('gen-score'))
ledger=read('ledger')
rows=ledger['rows']
assert len(rows)==len(set(r['sha'] for r in rows))==ledger['verified']==595
assert ledger['unresolvedNew']==1 and ledger['unknown']['sha'] not in {r['sha'] for r in rows}
assert ledger['unknown']['slot']==119 and ledger['unstarted']==['slot-120']
for name,phase in ledger['phases'].items():
    group=[r for r in rows if r['phase']==name]
    spent=sum(D(r['exposure']) for r in group)
    for r in group:
        assert max(D(r[k]) for k in ('cost','debit','billed'))==D(r['exposure'])<=D(r['reserve'])
        assert r['input']<=r['inputLimit'] and (r['output'] or 0)<=r['outputLimit']
    if name=='slot':spent+=D(ledger['unknown']['reserve'])
    assert len(group)+int(name=='slot')==phase['n']
    assert spent==D(phase['spent'])<=D(phase['estimate'])<=D(phase['limit'])
total=sum(D(p['spent']) for p in ledger['phases'].values())
assert total==D(ledger['newExposure'])<=150 and total+D(ledger['priorWithin250'])==D(ledger['aggregate'])<=250
def matrix(p):return list(csv.DictReader((root/p).open()))
after,before=matrix('ACCEPTANCE.csv'),matrix('history/ACCEPTANCE-after-CI.csv')
assert len(after)==len(before)==98 and len(set(x['id'] for x in after))==98
for x,y in zip(after,before):
    assert list(x.values())[:5]==list(y.values())[:5] and Path(x['evidence_path']).is_file()
performance=read('delivery-performance')
assert len(performance['gate'])==24 and len(performance['assignments'])==45
assert performance['complete'] and performance['maxMedianRatio']==1.2
assert all(x['passed'] for x in performance['gate'])==performance['passed']
trials=performance['attempts']
assert len(trials)==45 and all(t['status']=='complete' for t in trials)
assert len({(t['count'],t['arm'],t['trial']) for t in trials})==45
for gate in performance['gate']:
    m=gate['metric']
    def median(arm):
        rows=[t for t in trials if t['arm']==arm and t['count']==gate['n']]
        assert len(rows)==5
        if m=='ordinaryMs':return statistics.median(x['gradeMs'] for t in rows for x in t['daily'])
        if m in ('filterMs','queueMs'):return statistics.median(x[m] for t in rows for x in t['warm'])
        return statistics.median(t[m] for t in rows)
    ratio=median('candidate')/median('redesign')
    assert ratio==gate['ratio'] and (ratio<=1.2)==gate['passed']
assert read('native/installer')['assets']==performance['runtime']['candidate']
assert all(read('native/'+name)['artifacts']==performance['runtime']['candidate'] for name in read('native/media')['scenarios'])
repair=read('repair')
assert repair['applied']==['Ridge Spacing.md'] and repair['resolved'] and repair['undo'] and not repair['modified']
assert repair['hashes']=={'candidate/'+p:h for p,h in performance['runtime']['candidate'].items()}
print('OK: independent retrieval, both card panels, operations, AI ballots, receipts, matrix and installer hashes')
