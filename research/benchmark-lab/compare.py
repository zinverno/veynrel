"""Public historical replay and separate native scale receipts. Standard library only."""
import hashlib, json, statistics, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent/'tools'))
from lab import paired
from scale import summary

def historical(root):
    files={}
    def read(name):
        payload=(root/name).read_bytes()
        files[name]=hashlib.sha256(payload).hexdigest()
        return json.loads(payload)
    org=read('r14/organization-metrics.json')
    routes={}
    for arm in org['metrics']:
        cases=[r for r in org['observations'] if r['arm']==arm]
        assert len({c['case'] for c in cases})==len(cases)==36
        routes[arm]={r['case']:bool(r['correctApply'] and r['originalBytesPreserved'] and
                                   r['unrelatedPreserved'] and not r['modifiedBeforeApproval']) for r in cases}
        assert sum(bool(r['correctApply']) for r in cases)==org['metrics'][arm]['correctApply']
    health={}
    for kind,r in read('benchmark/controls/health/oracle-metrics.json').items():
        if isinstance(r,dict) and 'expected' in r:
            gold,found=set(r['expected']),set(r['observed'])
            health[kind]=dict(expected=len(gold),found=len(found),tp=len(gold&found),
                precision=len(gold&found)/len(found),recall=len(gold&found)/len(gold),
                f1=2*len(gold&found)/(len(gold)+len(found)))
    retrieval={}
    for arm in ['veynrel-final','rerank','copilot-miyo-index-complete','lexical-warm-complete']:
        rows=read('benchmark/controls/retrieval/'+arm+'/per-query.json')
        assert len({r['id'] for r in rows})==len(rows)==48 and all(r['complete'] for r in rows)
        if retrieval:
            assert ids=={r['id']:r['class'] for r in rows}
        ids={r['id']:r['class'] for r in rows}
        pos=[r for r in rows if r['class']!='unanswerable']
        neg=[r for r in rows if r['class']=='unanswerable']
        retrieval[arm]=dict(answerable=len(pos),negatives=len(neg),falseReturns=sum(bool(r['returned_on_unanswerable']) for r in neg),
            **{k:statistics.mean(r[k] for r in pos) for k in ('ndcg10','rr10','recall5','recall10')})
    return dict(provenance='Historical observations only. No new generations, embeddings or native reruns.',
                organization={arm:dict(unchanged_correct=sum(x.values()),correct=org['metrics'][arm]['correctApply'],preapproval_changes=org['metrics'][arm]['modifiedBeforeApproval']) for arm,x in routes.items()},
                veynrel_vs_adapter=paired(routes['note-companion'],routes['Veynrel']),health=health,retrieval=retrieval,files=files)

def performance(folder):
    run=json.loads((folder/'run.json').read_bytes())
    rows=[json.loads(p.read_bytes()) for p in sorted(folder.glob('*.json')) if p.name!='run.json']
    assigned={(n,k,a) for n,k,a in run['assignments']}
    assert len(assigned)==len(run['assignments'])==30
    assert {(r['count'],r['trial'],r['arm']) for r in rows}==assigned
    results=summary(rows)
    regressions=[]
    for base,new in zip(results[::2],results[1::2]):
        for key in run['critical']:
            if base['cold']!=5 or new['cold']!=5 or new[key][0]>base[key][0]*run['maxMedianRatio']:
                regressions.append([base['count'],key])
    for r in rows:
        if r['status']=='complete':
            assert r['initial']==r['filtered'] and r['graded']['markdownread']-r['initial']['markdownread']<10
    return dict(run=run,stats=results,regressions=regressions,raw=rows)
if __name__=='__main__':
    data=historical(Path('delivery')) if sys.argv[1]=='history' else performance(Path(sys.argv[1]))
    with Path(sys.argv[2]).open('x') as out:
        json.dump(data,out,indent=2,sort_keys=True)
        out.write('\n')
