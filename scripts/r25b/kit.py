"""Private offline REC-Q reviewer packets. No transport or generated ratings."""
import base64,hashlib,json,os,sys,zipfile
from pathlib import Path
base=Path(os.environ['BASE'])
root=base/'secure/recq'
template=Path(__file__).with_name('reviewer.html').read_text()
fields={'grounded','atomic','clear','conditions','useful','nonduplicate'}
def sha(data):return hashlib.sha256(data).hexdigest()
def encode(x):return json.dumps(x,ensure_ascii=False,separators=(',',':')).encode()
def packet(mode,n):
    if mode=='demo':
        sources=json.loads(Path('research/r25/selection-sources.json').read_bytes())
        outputs=json.loads(Path('research/r25b/selection.json').read_bytes())['results'][16:]
        rows=[]
        for i,(s,r) in enumerate(zip(sources,outputs,strict=True)):
            cards=[dict(question=c['line'].split('::')[0],answer=c['line'].split('::')[1],quote=c['quote']) for c in r.get('cards',[])]
            rows.append(dict(id=sha(encode(['practice',n,i])),source=s['text'],cards=cards,explicit_no_card=r['actual']=='abstain',
                atoms=[dict(atom_id=str(j),evidence=x) for j,x in enumerate(s['units'])]))
        rows.sort(key=lambda x:x['id'])
    else:
        folder=root/mode
        rows=[json.loads(line) for line in (folder/f'form-{n}.jsonl').read_bytes().splitlines()]
        assert len(rows)==192 and sum(len(r['atoms']) for r in rows)==432
        assert [r['id'] for r in rows]==json.loads((root/f'order-{n}.json').read_bytes())
        assert all((mode=='blank')==(r['status']=='not_run') for r in rows)
    # Opaque worksheet IDs and unit ordinals only. Keep the case-to-arm key private.
    sanitized=[]
    for row in rows:
        clean={k:row[k] for k in ('id','source','cards','explicit_no_card')}
        assert all(set(c)=={'question','answer','quote'} for c in row['cards'])
        clean['atoms']=[dict(atom_id=str(i),evidence=a['evidence']) for i,a in enumerate(row['atoms'])]
        sanitized.append(clean)
    return dict(form=sha(encode([mode,n,sanitized])),mode=mode,rows=sanitized),rows
def html(p):
    assert template.count('__PANEL__')==1
    return template.replace('__PANEL__',base64.b64encode(encode(p)).decode())
def accept(n,file):
    p,rows=packet('blind',n)
    data=json.loads(Path(file).read_bytes())
    assert data['form']==p['form'] and data['final'] is True
    result=[]
    for vote,row in zip(data['ratings'],rows,strict=True):
        assert vote['id']==row['id'] and vote['done'] is True and type(vote['note']) is str and len(vote['note'])<=3000
        assert len(vote['cards'])==len(row['cards'])
        for c in vote['cards']:
            assert set(c)==fields|{'atom_ids'} and all(type(c[k]) is bool for k in fields)
            ids=c['atom_ids']
            assert type(ids) is list and len(set(ids))==len(ids) and set(ids)<={str(i) for i in range(len(row['atoms']))}
            c['atom_ids']=[row['atoms'][int(i)]['atom_id'] for i in ids]
        result.append(dict(id=vote['id'],cards=vote['cards']))
    return result
def main():
    os.umask(0o077)
    for name,h in json.loads(Path('research/r25/assignments.json').read_bytes())['sha256'].items():assert sha((root/name).read_bytes())==h
    mode=sys.argv[1]
    if mode=='collect':
        import subprocess
        assert len(sys.argv)==4
        votes=[accept(i,sys.argv[i+1]) for i in [1,2]]
        out=root/'blind'
        assert not (out/'disagreement.jsonl').exists()
        for i in [1,2]:
            assert all(all(c[k] is None for c in card['cards'] for k in fields) for card in map(json.loads,(out/f'rater-{i}.jsonl').read_bytes().splitlines()))
            assert not (out/f'original-{i}.json').exists()
        for i,items in enumerate(votes,1):
            with (out/f'original-{i}.json').open('xb') as f:f.write(Path(sys.argv[i+1]).read_bytes())
            with (out/f'scored-{i}.jsonl').open('xb') as f:
                for v in items:f.write(encode(v)+b'\n')
            (out/f'rater-{i}.jsonl').rename(out/f'empty-{i}.jsonl')
            (out/f'scored-{i}.jsonl').rename(out/f'rater-{i}.jsonl')
        subprocess.run([sys.executable,'-B','scripts/r25/ratings.py','compare'],check=True)
        return
    assert mode in ('blank','blind')
    dest=base/'delivery'/('Evaluation-Kit' if mode=='blank' else 'Evaluation-Kit-ready')
    dest.mkdir()
    for i in [1,2]:
        panel,_=packet(mode,i)
        demo,_=packet('demo',i)
        assert demo['form']!=panel['form'] and not {x['id'] for x in demo['rows']}&{x['id'] for x in panel['rows']}
        with zipfile.ZipFile(dest/f'Reviewer-{i}.zip','x',compression=zipfile.ZIP_DEFLATED) as z:
            z.writestr('1-Practice.html',html(demo))
            z.writestr('2-Review.html',html(panel))
            z.writestr('README.txt','Откройте первый HTML для тренировки, второй для рабочей очереди. Нужен только браузер без сети. Справка внутри формы. Не передавайте свой комплект другому оценщику.\n'+
                ('Оценивание закрыто до получения ответов. Ждите подготовленный комплект.\n' if mode=='blank' else 'Завершите все задания и верните итоговый JSON.\n'))
        print(i,mode,len(panel['rows']),sha((dest/f'Reviewer-{i}.zip').read_bytes()))
if __name__=='__main__':main()
