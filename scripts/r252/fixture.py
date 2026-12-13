"""Reopen the development panel only. Artificial long notes and semantic names are separate controls."""
from pathlib import Path
import json,os,ast
base=Path(os.environ['BASE'])
dev=base/'dev-ret'
gold={r['id']:r['grades'] for r in map(json.loads,(Path(os.environ['PREV'])/'secure/campaign/review/RET.jsonl').read_text().splitlines())}
topics=ast.literal_eval(next(n.value for n in ast.parse(Path('scripts/r25/campaign.py').read_text()).body if isinstance(n,ast.Assign) and getattr(n.targets[0],'id',None)=='topics'))
docs=[]
for p in sorted((dev/'vault').glob('*.md')):
    s=p.read_text()
    i=next(i for i,t in enumerate(topics) if t[2] in s or t[3] in s or ' · '+t[0]+' · ' in s or ' · '+t[1]+' · ' in s)
    title=topics[i][0]+' · '+s.split(' · ')[0]+' '+next(y for y in ['2029','2030','2031'] if y in s)
    docs.append(dict(path=p.name,text=s,title=title))
qs=[dict(id=q['id'],query=q['query'],grades={k+'.md':v for k,v in gold[q['id']].items()}) for q in map(json.loads,(dev/'cases.jsonl').read_text().splitlines())]
assert len(docs)==72 and len(qs)==32
long=[]
for i,t in enumerate(topics):
    text='# '+t[0]+'\n\n'+('The committee records each decision in the notebook and assigns a reviewer. Changes have to be confirmed on the following Tuesday.\n\n'*9)
    text+='## '+topics[i-1][0]+'\n\n'+topics[i-1][2]+'.\n\n## Экспедиция\n\n'+('Вечером группа сверяет опись и готовит материалы к утренней встрече.\n\n'*5)+t[3]+'.'
    long.append(dict(path=t[0]+' log.md',text=text))
with (base/'dev.json').open('x') as out:json.dump(dict(docs=docs,qs=qs,long=long,extra=[dict(id='L'+str(i),query=t[4],grades={long[i]['path']:3,long[(i+1)%8]['path']:1}) for i,t in enumerate(topics)]),out)
