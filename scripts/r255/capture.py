from pathlib import Path
import os,json,sys
b=Path(os.environ['BASE'])/'runs'
lines=(b/(sys.argv[1]+'-clip-tidy.log')).read_text().splitlines()
meta=json.loads(lines[-1])
assert meta['exitCode']==0 and meta['processGroupClean'] and meta['cdpClosed']
d=json.loads((Path(lines[0])/'veynrel-control/observation.json').read_bytes())
assert not d.get('failure') and len(d['records'])==24
with (b/'clip.json').open('x') as out:json.dump(dict(records=d['records']),out)
