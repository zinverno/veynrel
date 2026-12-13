"""One fixed winner on three disclosed sets. No admission using pooled classes."""
from score import raw,display
from pilot import root,read
import sys,json
pilot=read('selection')['selected']
model=pilot.split('-')[0]
result={}
for panel in ['dev','stability','dense']:
    phases=([pilot] if panel=='dev' else [])+[f'{model}-{panel}-{n}' for n in range(0,96 if panel=='dev' else 120,24)]
    m=raw(panel,phases)
    assert len(m['decisions'])==len({r['id'] for r in m['decisions']})==120
    display(panel,m)
    result[panel]=m
result['admit']=result['dev']['pass'] and result['stability']['pass']
if sys.argv[1:]==['save']:
    with (root/'qualification.json').open('x') as out:json.dump(result,out,indent=2)
else:assert result==read('qualification')
