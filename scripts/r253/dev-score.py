import os,json,sys
from pathlib import Path
sys.path.insert(0,'scripts/r252')
from metrics import evaluate
base=Path(os.environ['BASE'])
lab=Path('research/r253')
gold={r['id']:r['grades'] for r in json.load(open('research/r252/panel/ret-gold.json'))}
paths=sorted(x['path'] for x in json.load(open('research/r252/panel/ret-docs.json')))
scores={}
compact={}
for model in ['bge','mini','qwen','cohere']:
    for arm,rows in json.load(open(base/('dev-'+model+'-ranks.json'))).items():
        name=model+'-'+arm
        score=evaluate(rows,gold)[0]
        if arm in ('dense','rerank'):
            for field in ('top','margin'):
                if field not in rows[0]:continue
                allowed=[r[field] for r in rows if gold[r['id']]]
                threshold=sorted(allowed)[1]
                denied=[r for r in rows if r[field]<threshold]
                score[field+'Gate']=dict(threshold=threshold,missing=sum(bool(gold[r['id']]) for r in denied),empty=sum(not gold[r['id']] for r in denied))
            print(name,score['ndcg'],score.get('topGate'),score.get('marginGate'))
        scores[name]=score
        compact[name]=[dict(r,paths=[paths.index(p) for p in r['paths']]) for r in rows]
with (lab/'retrieval-dev.json').open('x') as out:json.dump(dict(scores=scores,paths=paths,ranks=compact),out,ensure_ascii=False,separators=(',',':'))
