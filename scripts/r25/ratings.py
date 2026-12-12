"""Generate private, unfilled blind sheets and reconcile two independent ratings offline."""
import json,sys,hashlib,os
from pathlib import Path
from recq import panel
sys.path.insert(0,'research/benchmark-lab/tools')
from score import CRITERIA,generation,STATUSES

def write(file,data):
    with file.open('x') as out:
        for obj in data:print(json.dumps(obj,ensure_ascii=False),file=out)

def index(path):
    data=list(map(json.loads,path.read_bytes().splitlines()))
    result={x['id']:x for x in data}
    assert len(result)==len(data)==192
    return result

def validated(sheet,form):
    assert set(sheet)==set(form)
    for k,row in sheet.items():
        cards=row['cards']
        assert len(cards)==len(form[k]['cards'])
        for c in cards:
            assert set(c)==set(CRITERIA+['atom_ids'])
            assert all(type(c[x]) is bool for x in CRITERIA)
            assert type(c['atom_ids']) is list and set(c['atom_ids'])<={a['atom_id'] for a in form[k]['atoms']}
            c['atom_ids']=sorted(set(c['atom_ids']))

def main():
    os.umask(0o077)
    root=Path(os.environ['BASE'])/'secure/recq'
    key=json.loads(Path('research/r25/assignments.json').read_bytes())
    for name,h in key['sha256'].items():assert hashlib.sha256((root/name).read_bytes()).hexdigest()==h
    cases={x['case_id']:x for x in panel()[0]}
    gold=list(map(json.loads,(Path(os.environ['OLD'])/'private-holdout/reviewer/source-gold.jsonl').read_bytes().splitlines()))
    truth={g['case_id']:g for g in gold}
    mapping={r['id']:r for r in json.loads((root/'mapping.json').read_bytes())}
    assert len(mapping)==192
    if sys.argv[1]=='prepare':
        # Only technical outcomes and displayed cards are admitted. No prompts, provider names or costs.
        observed=index(Path(sys.argv[2])) if len(sys.argv)>2 else {
          k:dict(status='not_run',explicit_no_card=False,cards=[]) for k in mapping}
        assert set(observed)==set(mapping)
        for k,r in observed.items():
            assert r['status'] in STATUSES and type(r['explicit_no_card']) is bool
            assert not r['explicit_no_card'] or (r['status']=='valid' and not r['cards'])
            assert isinstance(r['cards'],list)
            for c in r['cards']:
                assert set(c)=={'question','answer','quote'} and all(type(v) is str for v in c.values())
        folder=root/('blank' if len(sys.argv)==2 else 'blind')
        folder.mkdir()
        for i in [1,2]:
            order=json.loads((root/f'order-{i}.json').read_bytes())
            assert set(order)==set(mapping) and len(order)==192
            write(folder/f'form-{i}.jsonl',(
                dict(id=k,source=cases[mapping[k]['case_id']]['text'],atoms=truth[mapping[k]['case_id']]['atoms'],
                     cards=observed[k]['cards'],status=observed[k]['status'],explicit_no_card=observed[k]['explicit_no_card']) for k in order))
            write(folder/f'rater-{i}.jsonl',(
                dict(id=k,cards=[dict(**dict.fromkeys(CRITERIA),atom_ids=[]) for _ in observed[k]['cards']]) for k in order))
        print('Prepared',len(observed),'assignments per reviewer. No ratings inferred.')
        return
    assert sys.argv[1]=='compare'
    folder=root/'blind'
    form=index(folder/'form-1.jsonl')
    assert form==index(folder/'form-2.jsonl') and set(form)==set(mapping)
    assert all(r['status']!='not_run' for r in form.values())
    a,b=[index(folder/f'rater-{i}.jsonl') for i in (1,2)]
    validated(a,form);validated(b,form)
    diff=[dict(id=k,first=a[k]['cards'],second=b[k]['cards']) for k in form if a[k]!=b[k]]
    if len(sys.argv)==2:
        write(folder/'disagreement.jsonl',diff)
        print('Disputed assignments',len(diff),'of',len(form))
        return
    agreed=index(Path(sys.argv[2]))
    validated(agreed,form)
    for k in agreed:
        if a[k]==b[k]:assert agreed[k]['cards']==a[k]['cards']
        else:assert agreed[k]['reason'].strip()
    for arm in ['baseline','grounded']:
        obs=[dict(case_id=row['case_id'],cards=agreed[k]['cards'],status=form[k]['status'],
                  explicit_no_card=form[k]['explicit_no_card']) for k,row in mapping.items() if row['arm']==arm]
        assert len(obs)==96
        summary=generation(gold,obs)
        assert summary['gold_atoms']==216 and summary['adequate_sources']==72
        write(folder/(arm+'-score.jsonl'),[summary])

if __name__=='__main__':main()
