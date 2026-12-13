"""Public, offline validation of the sanitized journal against the signed synthetic batches."""
from decimal import Decimal as D
from pathlib import Path
import json,sys
assert __debug__
root=Path('research/r256')
def read(p):return json.loads((root/(p+'.json')).read_bytes())
prior=read('../r255/ledger')
ledger=read(sys.argv[1] if len(sys.argv)>1 else 'ledger')
assert ledger['prior']==prior['source'] and ledger['priorWithin250']==prior['aggregate']
assert ledger['includedHolds']==prior['includedHolds'] and ledger['heldBefore']==prior['heldBefore']
assert D(ledger['heldBefore'])==D('37.35791214077125')+sum(map(D,ledger['includedHolds']))
rows=ledger['rows']
assert len(rows)==len({x['sha'] for x in rows})==ledger['verified']+ledger['unresolvedNew']==ledger['singleWrites']
assert not ledger['retries']
assert sum(bool(r.get('unresolved')) for r in rows)==ledger['unresolvedNew']
assert set(ledger['phases'])=={r['phase'] for r in rows}
total=D(0)
for phase,config in ledger['phases'].items():
    plan=read(phase+'-plan')
    catalog,=read('catalog')[plan['model']]
    assert catalog['provider_name']==plan['provider'] and catalog['country']==plan['country']
    p,q,c=[D(catalog['pricing'][k]) for k in ('prompt','completion','input_cache_read')]
    assert (p,q)==(D(plan['promptRate']),D(plan['completionRate']))
    rr=[r for r in rows if r['phase']==phase]
    assert [r['slot'] for r in rr]==list(range(1,plan['n']+1))
    assert config['n']==len(rr) and config['sha']==plan['sha']
    assert total+D(plan['upper'])<=75
    used=upper=D(0)
    for r in rr:
        assert r['model']==plan['model'] and r['inputLimit']<=plan['maxInput'] and r['outputLimit']==plan['maxOutput']
        assert D(r['reserve'])==(r['inputLimit']*p+r['outputLimit']*q)*D('1.25')
        upper+=D(r['reserve'])
        if r.get('unresolved'):
            assert r['provider'] is None and r['requestedProvider']==plan['provider']
            assert r['checks']>=2 and D(r['billed'])==D(r['debit'])==0
            assert D(r['reserve'])==D(r['exposure'])=={('glm-dev-72',6):D('0.509905699875'),('glm-stability-24',21):D('0.488594601495')}[phase,r['slot']]
            used+=D(r['exposure'])
            continue
        assert r['provider']==plan['provider']
        assert 0<=r['cached']<=r['input']<=r['inputLimit']<=plan['maxInput']
        assert 0<r['output']<=r['outputLimit']==plan['maxOutput']
        theoretical=(r['input']-r['cached'])*p+c*r['cached']+q*r['output']
        amounts=[D(r[k]) for k in ('debit','cost','billed')]
        assert all(abs(n-theoretical)<=D('.00000002') for n in amounts)
        assert max(amounts)==D(r['exposure'])<=D(r['reserve'])
        used+=max(amounts)
    assert used==D(config['spent'])<=upper==D(plan['upper'])==D(config['estimate'])
    total+=used
assert total==D(ledger['newExposure'])<=75
assert total+D(ledger['priorWithin250'])==D(ledger['aggregate'])<=250
print(len(rows),total,ledger['aggregate'])
