from pathlib import Path
from decimal import Decimal
import json
root=Path('research/r253')
def read(p):return json.loads((root/(p+'.json')).read_bytes())
def score():
    gold={r['id']:r['target'] for r in read('panel/org-gold')}
    blind=read('panel/check-org')
    assert set(r['id'] for r in blind)==set(gold) and len(gold)==20 and sum(bool(v) for v in gold.values())==16
    report={'disagreement':[r['id'] for r in blind if gold[r['id']]!=r['target']]}
    ops=read('operations')
    ledger=[r for r in read('ledger')['rows'] if r['phase']=='org']
    assert len(ledger)==40
    for i,arm in enumerate(['veynrel','clip-tidy']):
        rows=read('organization-outputs') if not i else ops['links-clip-tidy']['records']
        assert len(rows)==len(gold) and {r['id'] for r in rows}==set(gold)
        predicted={r['id']:r.get('folder') if not i else r.get('written','').split('/')[0] for r in rows}
        cost=sum(Decimal(x['exposure']) for x in ledger[i::2])
        answered=sum(bool(v) for v in predicted.values())
        correct=sum(bool(v) and v==predicted[k] for k,v in gold.items())
        abstain=sum(not gold[r['id']] and r.get('status',r.get('state')) in ('unclassified','ambiguous','review') for r in rows)
        if arm=='veynrel':
            expected={k:v for k,v in predicted.items() if v}
            for scope,error in [('links','collision'),('referenced','links'),('standalone5',None)]:
                attempts=ops[scope+'-candidate']['records']
                assert len(attempts)==len(expected) and {r['id'] for r in attempts}==expected.keys()
                if error:
                    assert all(r.get('error')==error and not r.get('moved') for r in attempts)
                else:
                    assert all(r['to'].split('/')[0]==expected[r['id']] and r['moved'] and r['byteEqual']
                               and r['undo'] and r['exactRestore'] for r in attempts)
            applied=[r for r in ops['links-candidate']['records'] if r.get('moved')]
        else:
            applied=[r for r in rows if r.get('written')]
        safe=sum(bool(gold[r['id']]) and gold[r['id']]==predicted[r['id']] and all(r[k] for k in ['resolved','kept','undo','linkUndo']) for r in applied)
        report[arm]=dict(decisions=answered,precision=correct/answered,correct=correct,coverage=correct/16,withheldOnAmbiguous=abstain,
            technical=sum(r.get('status')=='invalid' for r in rows),applied=len(applied),safe=safe,byteEqual=sum(r['byteEqual'] for r in applied),
            resolved=sum(r['resolved'] for r in applied),restored=sum(r['undo'] and r['linkUndo'] for r in applied),cost=str(cost),perCorrect=str(cost/correct) if correct else None,perSafe=str(cost/safe) if safe else None)
    return report
if __name__=='__main__':
    report=score()
    with (root/'org-score.json').open('x') as out:json.dump(report,out,indent=2)
    print(report)
