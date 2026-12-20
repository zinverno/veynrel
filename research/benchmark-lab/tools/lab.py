"""Offline-only replay and review functions. No provider, token or network client."""
import argparse, csv, hashlib, hmac, json, math, random, re, secrets, statistics
from collections import Counter
from decimal import Decimal
from pathlib import Path
from score import STATUSES, index
from make_vault import ROOT, create, rows

BASE = ROOT/'runs/R16'
CANDIDATE = ROOT/'runs/R20/pine.json'
LOADED = ['stable','redesign','true-recall','decks','obsidian-spaced-repetition','flashcard-studio',
          'ai-flashcard-generator','pdl-flashcard','spaced-repetition-ai','candidate']
REVIEWS = LOADED[:6]+['candidate']
def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()

def encode(value):
    return json.dumps(value,ensure_ascii=False,sort_keys=True,allow_nan=False)+'\n'

def lines(path,data):
    with path.open('x') as out:
        for record in data:
            out.write(encode(record))

def money(value):
    if not isinstance(value,str) or not re.fullmatch(r'[0-9]{1,9}(\.[0-9]{1,14})?',value):
        raise ValueError('use a non-negative decimal string')
    return Decimal(value)

def balance(limit, ledger):
    """Fold a reservation log. An unknown stays reserved and cannot be submitted twice."""
    limit=money(limit)
    reserves, closed, unknown = {}, {}, set()
    for entry in ledger:
        key,kind = entry['assignment'],entry['event']
        if not key or key in closed or key in unknown:
            raise ValueError('terminal event or duplicate attempt')
        if kind=='reserve' and key not in reserves:
            value=money(entry['amount'])
            if not value or sum(reserves.values())+sum(closed.values())+value>limit:
                raise ValueError('stop before dispatch')
            reserves[key]=value
        elif kind=='unknown' and key in reserves:
            unknown.add(key)
        elif kind=='receipt' and key in reserves:
            value=money(entry['amount'])
            if value>reserves.pop(key):
                raise ValueError('overcharge, halt')
            closed[key]=value
        else:
            raise ValueError('missing reserve or duplicate dispatch')
    return {'confirmed':str(sum(closed.values())),'held':str(sum(reserves.values())),'unknown':len(unknown)}

def paired(left,right,clusters=None):
    """Exact two-sided discordance test for independent binary pairs. Bootstrap whole clusters."""
    if not left or left.keys()!=right.keys() or (clusters is not None and left.keys()!=clusters.keys()):
        raise ValueError('unmatched panel')
    groups={}
    for k in sorted(left):
        if type(left[k]) is not bool or type(right[k]) is not bool:
            raise ValueError('reviewed booleans only')
        groups.setdefault(k if clusters is None else clusters[k],[]).append(int(right[k])-int(left[k]))
    diff=[d for group in groups.values() for d in group]
    wins,losses=diff.count(1),diff.count(-1)
    n=wins+losses
    p=min(1.,sum(math.comb(n,i) for i in range(min(wins,losses)+1))*2/(2**n)) if len(groups)==len(diff) else None
    ci=None
    if len(groups)>1:
        rng=random.Random(260)
        totals=[(sum(g),len(g)) for g in groups.values()]
        samples=[]
        for _ in range(5000):
            numer,denom=zip(*rng.choices(totals,k=len(groups)))
            samples.append(sum(numer)/sum(denom))
        samples.sort()
        ci=[samples[124],samples[4874]]
    return dict(n=len(diff),clusters=len(groups),difference=statistics.mean(diff),wins=wins,losses=losses,
                exact_p=p,bootstrap95=ci)

def blind(records, key):
    """Caller stores the mapping separately. Only the ballot leaves the scorer."""
    if len(key)<32:
        raise ValueError('need a private randomization key')
    mapping={}
    ballot=[]
    for r in records:
        uid=hmac.digest(key,encode([r['arm'],r['case_id']]).encode(),'sha256').hex()[:24]
        if uid in mapping:
            raise ValueError('duplicate ballot')
        mapping[uid]=(r['arm'],r['case_id'])
        ballot.append(dict(case_id=uid,source=r['source'],question=r['question'],answer=r['answer']))
    return sorted(ballot,key=lambda r:r['case_id']),mapping

def judgments(ids,reviewers):
    if not reviewers:
        raise ValueError('no reviewer')
    votes={k:{} for k in ids}
    for reviewer,records in reviewers.items():
        labels=index(records)
        if not labels.keys()<=votes.keys():
            raise ValueError('unknown ballot')
        for k,r in labels.items():
            if type(r['useful']) is not bool:
                raise ValueError('unreviewed')
            votes[k][reviewer]=r['useful']
    return [dict(case_id=k,votes=v,disagreement=len(set(v.values()))>1,missing=len(reviewers)-len(v))
            for k,v in votes.items()]

def inputs():
    files=[*sorted((ROOT/'fixtures').glob('*')),*sorted((ROOT/'tools').glob('*.py')),
           BASE/'native.json',BASE/'sources.json',BASE/'env.json',CANDIDATE,ROOT/'holdout-receipt.json',
           ROOT/'PROTOCOL.md',ROOT/'run-native',ROOT/'offline']
    scripts=ROOT.parents[1]/'scripts/benchmark-lab'
    return {str(p.relative_to(ROOT.parents[1])):digest(p) for p in [*files,*sorted(scripts.glob('*.mjs'))]}

def freeze(path):
    manifest=dict(runId='pine-v2',stage='stored-native-replay',sourceCommit='afb46ea2e45c5e951aff07968de4391970d04547',
        tree='3a323ddb49b50adf175b2cc18c6ea34325cc4c88',environment=json.loads((BASE/'env.json').read_bytes()),
        competitors={s['id']:s['sha'] for s in json.loads((BASE/'sources.json').read_bytes())},
        candidate=json.loads(CANDIDATE.read_bytes())['hashes'],split='development',hashes=inputs(),
        model=None,provider=None,budgetRUB='0',physicalCalls=0,primary='visible question, reveal, Good action',
        limits='One common material, no quality or superiority inference. Retrospective replay only.')
    with path.open('x') as out:
        out.write(json.dumps(manifest,indent=2,sort_keys=True)+'\n')

def check_rows(assignments, outcomes):
    a,o=index(assignments),index(outcomes)
    if a.keys()!=o.keys() or any(r['status'] not in STATUSES for r in o.values()):
        raise ValueError('bad coverage or status')
    return Counter(r['status'] for r in o.values())

def replay(manifest, destination):
    spec=json.loads(manifest.read_bytes())
    if spec['hashes']!=inputs() or spec['budgetRUB']!='0' or spec['physicalCalls']!=0:
        raise ValueError('frozen inputs changed')
    destination.mkdir()
    (destination/'run.json').write_bytes(manifest.read_bytes())
    assignments=[dict(case_id=a+'/'+task,arm=a,task=task) for a in LOADED for task in ('load','review')]
    lines(destination/'assignments.jsonl',assignments)
    raw=json.loads((BASE/'native.json').read_bytes())+[json.loads(CANDIDATE.read_bytes())]
    by=index([dict(r,case_id=r['arm']) for r in raw])
    if by.keys()!=set(LOADED):
        raise ValueError('unexpected participants')
    outcomes=[]
    for case in assignments:
        a,t=case['arm'],case['task']
        r=by[a]
        if r['network']!='loopback only' or r['model']!='none':
            raise ValueError('unexpected transport')
        tested=t=='load' or a in REVIEWS
        ok=r['loaded'] is True and (t=='load' or (r.get('question') is True and r.get('answer') is True and bool(r.get('good'))))
        outcomes.append(dict(case_id=case['case_id'],status=('valid' if ok else 'invalid') if tested else 'not_run',
                         provenance='replay',evidence='R20/pine.json' if a=='candidate' else 'R16/native.json',
                         ms=r.get('readyMs' if t=='load' else 'automationMs') if tested else None))
    counts=check_rows(assignments,outcomes)
    lines(destination/'outcomes.jsonl',outcomes)
    lines(destination/'review.jsonl',[])
    lines(destination/'ledger.jsonl',[])
    reviews={r['case_id'].split('/')[0]:r['status'] for r in outcomes if r['case_id'].endswith('/review')}
    summary=dict(assigned=len(assignments),counts=counts,physicalCalls=0,spend=balance('0',[]),
        paired=paired({'Pine':reviews['redesign']=='valid'},{'Pine':reviews['candidate']=='valid'}),
        eligibleLeader=False,hardSafety='incomplete')
    lines(destination/'metrics.json',[summary])
    with (destination/'comparative.csv').open('x') as out:
        w=csv.writer(out,lineterminator='\n')
        w.writerow(['participant','visible_review','supported_quality_rank'])
        for a,s in reviews.items():
            w.writerow([a,s,'unranked'])
    (destination/'LEADERBOARD.md').write_text('# Pine replay\n\n'+str(Counter(reviews.values())['valid'])+
        ' observed review paths on one item. Other paths untested. No quality, speed or durability winner. See comparative.csv.\n')
    (destination/'EVIDENCE.md').write_text('Stored native traces from R16/native.json and R20/pine.json. See run.json for identities and checksums. No new generations.\n')
    (destination/'MATRIX.md').write_text('See the repository ACCEPTANCE.csv. Safety and independent review remain open.\n')
    sums=destination/'SHA256SUMS'
    sums.write_text(''.join(f'{digest(p)}  {p.name}\n' for p in sorted(destination.iterdir())))

def verify(destination):
    sums=destination/'SHA256SUMS'
    actual=''.join(f'{digest(p)}  {p.name}\n' for p in sorted(destination.iterdir()) if p!=sums)
    if actual!=sums.read_text():
        raise ValueError('artifact mismatch')
    check_rows(rows(destination/'assignments.jsonl'),rows(destination/'outcomes.jsonl'))

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('action',choices=['prepare','freeze','replay','verify','blind','judge','compare'])
    parser.add_argument('output',type=Path)
    parser.add_argument('files',nargs='*',type=Path)
    args=parser.parse_args()
    action,out,files=args.action,args.output,args.files
    if action=='prepare':
        create(out,0)
    elif action=='freeze':
        freeze(out)
    elif action=='replay':
        replay(files[0],out)
    elif action=='verify':
        verify(out)
    elif action=='compare':
        lines(out,[paired(*(json.loads(p.read_bytes()) for p in files))])
    elif action=='blind':
        ballot,mapping=blind(rows(files[0]),secrets.token_bytes(32))
        out.mkdir(mode=0o700)
        lines(out/'private-key.json',[mapping])
        lines(out/'ballot.jsonl',ballot)
    elif action=='judge':
        lines(out,judgments(index(rows(files[0])),{str(i):rows(p) for i,p in enumerate(files[1:])}))
