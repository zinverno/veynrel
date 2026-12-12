"""Offline estimate only. Prior authorizations never roll over."""
import json,csv,sys
from decimal import Decimal as D, ROUND_CEILING
from pathlib import Path
r=Path('research/r25')
limits=json.loads((r/'limits.json').read_text())
recq=json.loads((r/'assignments.json').read_text())['bounds']
rows=list(csv.DictReader(Path('research/r24/routerai.csv').open()))
writer=csv.writer(sys.stdout,lineterminator='\n')
writer.writerow(('stage','model','only','slots','max_input_sum','max_output_sum','estimate_rub','with_margin_rub','authorized_rub'))
for row in rows:
    if row['stage']!='pilot':continue
    for name,pieces in [('selection',[limits['selection'],limits['sources']]),('REC-A',[limits['audit']]),('REC-Q paired',list(recq.values()))]:
        n,a,b=[sum(p[k] for p in pieces) for k in ('assigned','input','output')]
        amount=a*D(row['RUB_input_token'])+b*D(row['RUB_output_token'])
        reserve=(amount*D('1.25')).quantize(D('.01'),rounding=ROUND_CEILING)
        assert n in (20,120,192)
        writer.writerow((name,row['model'],row['provider'],n,a,b,amount,reserve,0))
