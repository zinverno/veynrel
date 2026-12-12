"""Score the fixed free tasks from completed, isolated clients. Missing routes are not zeroes."""
from pathlib import Path
import random, hashlib, json, math, os, re, statistics, shutil
base=Path(os.environ['BASE'])
lab=Path('research/r25c')
runs=base/'runs'
campaign=base/'secure/campaign'
read=lambda f:json.loads(f.read_bytes())
sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
def lines(path):
    return {r['id']:r for r in map(json.loads,path.read_text().splitlines())}
plan=read(lab/'free-plan.json')
for k,h in plan['assets'].items():assert sha(Path(k))==h
assert sha(campaign/'schedule.jsonl')==plan['schedule']
def client(track,arm,log=None):
    raw=(runs/(log or f'free-{track.lower()}-{arm}.log')).read_text().splitlines()
    status=json.loads(raw[-1])
    path=Path(raw[0])/'veynrel-control'
    f=path/'observation.json'
    row=read(f)
    assert status['exitCode']==0 and status['processGroupClean'] and status['cdpClosed']
    assert row['loaded'] and 'failure' not in row and (row['track'],row['arm'])==(track,arm)
    assert row['network']=='loopback only'
    if arm=='candidate':assert row['hashes']=={'candidate/'+p:h for p,h in plan['candidate'].items()}
    assert len((path/'native-sessions.jsonl').read_text().splitlines())==(2 if track=='REC-S' else 1)
    proof={k:row[k] for k in ('hashes','plugins','readyMs','network','registered')}
    proof.update(observation=sha(f),portsClosed=True,cleanExit=True,
        versions={k:read(path/'vault/.obsidian/plugins'/k/'manifest.json')['version'] for k in row['plugins']})
    if track!='REC-S':assert len(row['input'])==72 and row['modified']==[]
    if (path/'end.png').is_file():
        dest=base/'delivery/competition'/((log or f'{track}-{arm}').removesuffix('.log')+'.png')
        dest.parent.mkdir(exist_ok=True,parents=True)
        if not dest.exists():shutil.copyfile(path/'end.png',dest)
        assert sha(path/'end.png')==sha(dest)
        proof['screen']=sha(dest)
    return row,proof

def recall(d):
    restart=d['restart']
    assert restart['loaded'] and restart['sameNote']
    facts={k:d[k] for k in ('question','answer','good','controls','automationMs','gradeControlGoneMs','csv','search') if k in d}
    if 'good' in d:
        assert d['question'] and d['answer']
        facts['recordedSteps']=next(i+1 for i,s in enumerate(d['steps']) if '^Good' in s)
    facts.update(sourceChanged=d['before']!=d['after'],sameNoteAfterRestart=True,
                 extraMarkdown=sum(k.endswith('.md') and k!='Pine.md' for k in d['files']),
                 panelMatches=restart.get('search'))
    if d['arm']=='candidate':
        assert d['search']==[True,False] and d['csv']==[{'can':True,'count':4},{'can':False,'count':4}]
        assert restart['history']['schedule']['reviewCount']==1 and restart['history']['undo']
        assert restart['undo']['schedule']['reviewCount']==0 and restart['undo']['reviewed']==2
        facts.update(reviewCount=[1,0],eventCount=[1,2])
    return facts

def health(d):
    gold=lines(campaign/'review/HLT.jsonl')
    cases=lines(base/'assets/HLT/cases.jsonl')
    assert set(cases)==set(gold) and len(cases)==32
    targets={cases[k]['path']:v for k,v in gold.items()}
    if 'predictions' in d:
        iso={p for t,p in d['predictions'] if t=='orphan-note'}
        broken={p for t,p in d['predictions'] if t=='broken-link'}
    else:
        iso=set(re.findall(r'^- \[\[([^\]]+)\]\]',d['orphaned files output.md'],re.M))
        broken={p.removesuffix('.md')+'.md' for p in re.findall(r' in \[\[([^\]]+)\]\]',d['broken links output.md'])}
        assert len(iso)==d['orphaned files output.md'].count('- [[')
        assert len(broken)==d['broken links output.md'].count('- [[')
    result={'literalHits':sum(targets[k]['literalException'] for k in (iso|broken)&targets.keys()),
            'validHits':sum(not any(targets[k][t] for t in ('broken','isolated','literalException')) for k in (iso|broken)&targets.keys())}
    for task,pred in [('isolated',iso),('broken',broken)]:
        expected={k for k,v in targets.items() if v[task]}
        assert len(expected)==8
        selected=pred & targets.keys()
        tp=len(selected & expected)
        result[task]=dict(tp=tp,fp=len(selected)-tp,fn=8-tp,precision=tp/len(selected) if selected else None,
                          recall=tp/8,f1=2*tp/(8+len(selected)),outsideScope=len(pred-selected))
    return result

def retrieval(rows,pool,per_query=None):
    truth=lines(campaign/'review/RET.jsonl')
    cases=lines(base/'assets/RET/cases.jsonl')
    assert len(rows)==len(truth)==32 and set(cases)==set(truth)=={r['id'] for r in rows}
    notes={p.stem for p in (base/'assets/RET/vault').glob('*.md')}
    assert len(notes)==72
    answers=[]
    empty=negative=0
    for row in rows:
        k=row['id']
        gold=truth[k]['grades']
        keys=[p.removesuffix('.md') for p in row['paths'][:10]]
        assert len(set(keys))==len(keys) and set(keys)<=notes
        if pool:assert set(keys)<=set(cases[k]['pool']) and set(gold)<=set(cases[k]['pool'])
        if not gold:
            empty+=not keys
            negative+=1
            continue
        assert sorted(gold.values())==[1,3]
        dcg=sum((2**gold.get(p,0)-1)/math.log2(i+2) for i,p in enumerate(keys))
        if per_query is not None:per_query[k]=dcg/(7+1/math.log2(3))
        hits=[i+1 for i,p in enumerate(keys) if p in gold]
        first=sum(n<=5 for n in hits)
        answers.append(dict(nDCG10=dcg/(7+1/math.log2(3)),MRR=1/hits[0] if hits else 0,
                            P5=first/5,recall5=first/2,recall10=len(hits)/2))
    assert len(answers)==24 and negative==8
    return dict(positive=24,negative=8,emptyNegative=empty,**{k:statistics.mean(r[k] for r in answers) for k in answers[0]})

data={'schedule':plan['schedule'],'clients':{},'recall':{},'health':{},'retrieval':{},'costRUB':0}
for track,arm in plan['jobs']:
    d,item=client(track,arm)
    data['clients'][track+'/'+arm]=item
    if track=='REC-S':data['recall'][arm]=recall(d)
    if track=='HLT' and arm!='obsidian-linter':data['health'][arm]=health(d)
    if arm=='host':data['retrieval']['host-full']=retrieval(d['queries'],False)
a=json.loads((runs/'anki.log').read_text().splitlines()[-1])
assert a['release']=='26.11' and a['graded']==a['restart'] and a['csvAdded']==3 and a['csvRepeated']==0
data['backendOnly']=a
results=read(lab/'search.json')
for pool in (True,False):
    data['retrieval']['miniLM-'+('pool' if pool else 'full')]=retrieval([r for r in results['rows'] if r['pool']==pool],pool)
for arm in ['flashcard-studio','true-recall','pdl-flashcard']:
    d,item=client('REC-S',arm,'stock-'+arm+'.log')
    data['clients']['stock/'+arm]=item
    assert d['restart']['sameNote']
    if arm=='flashcard-studio':
        assert d['suspended'] and all('1 new in the queue' in d[k] for k in ('undo','again')) and 'All done for today' in d['afterSuspend']
        item.update(undoToNew=True,persisted=True,suspend=True)
    if arm=='true-recall':
        assert d['undo'] and '1 learning card due' in d['again']
        item.update(commandDispatched=True,learningStillScheduled=True)
    if arm=='pdl-flashcard':
        assert d['first']['counts']==[1]*3 and d['second']['counts']==[2]*3
        item.update(imported=[d[k]['counts'] for k in ('first','second')],newNotes=[d[k]['newNotes'] for k in ('first','second')])
ranks={}
for arm in ['candidate','smart-lookup','smart-connections']:
    d,item=client('RET',arm,'extra-'+arm+'.log')
    data['clients']['supplement/'+arm]=item
    item.update(model=d['model'],indexed=d.get('indexed') or d['index']['vectorCount'],minChars=d.get('minChars'))
    assert item['indexed']==72
    if 'queries' in d:ranks[arm+'-full']=d['queries']
    else:item.update(relatedVisible=len(d['related']))
for key,log,size in [('miyo-full','cli.log',72),('miyo-pool','cli-pool.log',12)]:
    result=json.loads((runs/log).read_text().splitlines()[-1])
    assert result['indexed']==size and result['model']=='daec91ffb5dd0c27411bd71f29932917c49cf529a641d0168496c3a501e3062c'
    ranks[key]=result['queries']
    data['clients'][key]=dict(model=result['model'],indexed=size,source=sha(runs/log))
for key,rows in ranks.items():
    data['retrieval'][key]=retrieval(rows,key.endswith('-pool'))
    data['retrieval'][key]['medianMs']=statistics.median(r['ms'] for r in rows)
data['ranks']=ranks
data['adapters']={p.name:sha(p) for p in Path('scripts/r25c').iterdir() if p.stem in ('lookup','supplement','miyo','auxiliary','ret-native','compare-score')}
# Paired exploratory intervals. The generator assigns three sites/years to each topic.
cases=lines(base/'assets/RET/cases.jsonl')
def topic(k):
    site,year=cases[k]['query'].split()[:2]
    return ('Rialto Kestrel Pavo Talus Merin Oltan Orsa Senna'.split().index(site)-int(year)+2029)%8
def delta(left,right,pool):
    a,b={},{}
    retrieval(left,pool,a)
    retrieval(right,pool,b)
    assert a.keys()==b.keys()
    rng=random.Random(251042)
    diff=[]
    for i in range(8):
        items=[a[k]-b[k] for k in a if topic(k)==i]
        assert len(items)==3
        diff.append(statistics.mean(items))
    samples=sorted(sum(rng.choices(diff,k=8))/8 for _ in range(10000))
    return dict(nDCG10Difference=statistics.mean(diff),nTopics=8,bootstrap95=[samples[249],samples[9749]])
data['paired']={'nativeMinusMiyo':delta(ranks['candidate-full'],ranks['miyo-full'],False),
                'nativeMinusSmartLookup':delta(ranks['candidate-full'],ranks['smart-lookup-full'],False),
                'poolServiceMinusMiyo':delta([r for r in results['rows'] if r['pool']],ranks['miyo-pool'],True)}
print(data['paired'],data['retrieval']['miyo-pool'])
dest=lab/'free.json'
if dest.exists():assert read(dest)==data
else:
    with dest.open('x') as out:json.dump(data,out,indent=2);out.write('\n')
if (lab/'chunk-control.json').exists():
    replay=read(lab/'chunk-control.json')
    assert replay['matches']==32 and replay['hashMatches']==72
    subset=[r for r in replay['rows'] if r['pool']]
    output=dict(quality=retrieval(subset,True),paired=delta(subset,ranks['miyo-pool'],True))
    print(output)
    target=lab/'chunk-pool.json'
    if target.exists():assert read(target)==output
    else:
        with target.open('x') as out:json.dump(output,out,indent=2);out.write('\n')
