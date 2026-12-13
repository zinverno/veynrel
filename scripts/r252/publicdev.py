"""Pack only synthetic development inputs and rankings. No credentials, models or private run directories."""
import json,os,shutil
from pathlib import Path
base=Path(os.environ['BASE'])
root=Path('research/r252')
def read(name):return json.loads((base/(name+'.json')).read_bytes())
data=read('dev-chunks')
paths=sorted({d['p'] for group in data.values() for d in group['fragments']})
ids={p:i for i,p in enumerate(paths)}
ranks={}
for model in ['bge','mini','qwen','cohere']:
    ranks[model]={}
    for arm,methods in read('dev-'+model+'-ranks').items():
        ranks[model][arm]={}
        expected=[q['id'] for q in data[arm]['queries']]
        for name,rows in methods.items():
            assert [r['id'] for r in rows]==expected
            ranks[model][arm][name]=[[ids[p] for p in r['paths'][:30]] for r in rows]
with (root/'development-search.json').open('x') as out:
    json.dump(dict(inputs=data,paths=paths,ranks=ranks),out,separators=(',',':'),ensure_ascii=False)
for f in ['assets/HLT/cases.jsonl','secure/campaign/review/HLT.jsonl']:
    with (root/Path(f).name).open('xb') as out:out.write((base/f).read_bytes())
