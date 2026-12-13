"""One fixed screening rule, no API access."""
from pathlib import Path
import json,subprocess,sys
from collections import Counter
root=Path('research/r256')
def read(p):return json.loads((root/(p+'.json')).read_bytes())
def decisions(name):
    return json.loads(subprocess.check_output(['node','scripts/r256/results.mjs','score',name]))
def screen(model,arm='pilot'):
    name=model+'-'+arm+'-0'
    votes=decisions(name)
    labels={x['id']:x['label'] for x in read('../r253/panel/rec-gold')}
    tp,fp=[],[]
    assert len(votes)==24
    for c in ('duplicate','conflict'):
        assert sum(labels[x['id']]==c for x in votes)==6
        tp.append(sum(x['vote']==c==labels[x['id']] for x in votes))
        fp.append(sum(x['vote']==c!=labels[x['id']] for x in votes))
    rejected=sum(x['vote']=='invalid' for x in votes)
    feasible=max(fp)<=1 and min(tp)>=2
    return dict(name=name,tp=tp,fp=fp,rejected=rejected,feasible=feasible,
        reasons=dict(Counter(x['reason'] for x in votes)),rank=[int(not feasible),sum(fp),-min(tp),-sum(tp),rejected])
if __name__=='__main__':
    for model in sys.argv[1:]:print(screen(model))
