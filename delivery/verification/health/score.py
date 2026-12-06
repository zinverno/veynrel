"""Structural fixture oracle: explicit physical note edges and documented definitions."""
from pathlib import Path
import collections,json,re,sys
e=Path(__file__).resolve().parent
v=e/'vault'
paths={p.relative_to(v).as_posix() for p in v.rglob('*.md')}
edges={'Projects/Atlas/Ref.md':{'Projects/Atlas/Twin.md','Projects/Beacon/Twin.md','Knowledge/Cache.md'},'Knowledge/Reader.md':{'Knowledge/Block.md','Knowledge/Cache.md'}}
expected=collections.defaultdict(set)
expected['broken-link'].add(('Projects/Atlas/Ref.md','Absent-unique-42'))
expected['exact-duplicate-group'].add(('Knowledge/Cache copy.md','Knowledge/Cache.md'))
expected['duplicate-title-group'].add(('Projects/Atlas/Twin.md','Projects/Beacon/Twin.md'))
for p in paths:
 s=(v/p).read_text('utf-8-sig')
 s=re.sub(r'^---[ \t]*\n.*?\n---[ \t]*(?:\n|$)','',s,flags=re.S)
 n=sum(c.isalpha() or c.isnumeric() for c in s)
 if n<32:expected['near-empty-note' if n else 'empty-note'].add((p,))
 incoming=any(p in destinations for destinations in edges.values())
 outgoing=bool(edges.get(p))
 if not incoming and not outgoing:expected['orphan-note'].add((p,))
 if incoming and not outgoing:expected['no-outgoing-links'].add((p,))
 if outgoing and not incoming:expected['no-incoming-links'].add((p,))
def score(r):
 found=collections.defaultdict(set)
 for f in r['health']['findings']:
  key=tuple(sorted(f['notePaths']))
  if f['type']=='broken-link':key+=(next(e['value'] for e in f['evidence'] if e['kind']=='target'),)
  found[f['type']].add(key)
 out={}
 for name in sorted(set(expected)|set(found)):
  gold,seen=expected[name],found[name];tp=len(gold&seen);fp=len(seen-gold);fn=len(gold-seen)
  out[name]={'tp':tp,'fp':fp,'fn':fn,'precision':tp/(tp+fp) if tp+fp else None,'recall':tp/(tp+fn) if tp+fn else None,'f1':2*tp/(2*tp+fn+fp) if tp+fn+fp else None,'missing':sorted(gold-seen),'extra':sorted(seen-gold)}
 return {'host':r['host']['title'],'buildSha256':r['buildSha256'],'coverage':r['health']['state']['outcome']['coverage'],'classes':out}
d={p:score(json.loads((e/(p+'.json')).read_bytes())) for p in sys.argv[1:]}
print(json.dumps(d,ensure_ascii=False,indent=2))
