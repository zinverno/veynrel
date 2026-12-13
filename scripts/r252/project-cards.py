"""Re-encode the sparse graph without full vector data or provider IDs."""
import os,json
from pathlib import Path
base=Path(os.environ['BASE'])
root=Path('research/r252')
def write(name,d):
    with (root/name).open('x') as out:json.dump(d,out,separators=(',',':'),ensure_ascii=False)
graph=json.loads((base/'card-routes.json').read_bytes())['rec-cards']
for route in graph['routes'].values():
    for k in list(route):
        if route[k] is False or k=='qa8':del route[k]
assert len(graph['routes'])<=240*239//2 and len(graph['routes'])>=120
write('card-routes.json',{'rec-cards':graph})
