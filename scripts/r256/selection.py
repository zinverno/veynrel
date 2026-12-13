"""Rank pilot routes without merging any predictions or substituting missing outputs."""
import json,sys,statistics
from decimal import Decimal as D
from pilot import screen,read,root
def select(ledger):
    options=[]
    for arm in ['glm','kimi']:
        info=screen(arm)
        name=info['name']
        if info['reasons'].get('length'):
            alt=screen(arm,'limit')
            if alt['reasons'].get('length',0)<info['reasons']['length'] and all(a>=b for a,b in zip(alt['tp'],info['tp'])) and all(a<=b for a,b in zip(alt['fp'],info['fp'])):
                info=alt
                name=info['name']
        rows=[r for r in ledger if r['phase']==name]
        assert len(rows)==24
        info.update(price=str(sum(D(r['exposure']) for r in rows)),medianMs=statistics.median(r['ms'] for r in rows))
        options.append(info)
    options.sort(key=lambda x:(x['rank'],D(x['price']),x['medianMs']))
    best=options[0]
    return dict(pilots=options,selected=best['name'] if best['feasible'] or (best['rejected']<=6 and min(best['tp'])>0) else None)
if __name__=='__main__':
    data=select(read('ledger')['rows'])
    print(data)
    if sys.argv[1:]==['save']:
        with (root/'selection.json').open('x') as out:json.dump(data,out,indent=2)
    else:assert read('selection')==data
