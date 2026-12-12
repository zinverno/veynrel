"""Private synthetic integration test. Neither generation nor a human rating."""
import sys,os,subprocess,json,shutil,tempfile
from pathlib import Path
src=Path(os.environ['BASE'])/'secure/recq'
with tempfile.TemporaryDirectory() as work:
    os.environ['BASE']=work
    target=Path(work)/'secure/recq'
    target.mkdir(parents=True)
    for f in ['order-1.json','order-2.json','mapping.json','queue.json']:shutil.copyfile(src/f,target/f)
    import kit
    outcome=target/'fixture.jsonl'
    with outcome.open('w') as f:
        for uid in json.loads((src/'order-1.json').read_bytes()):
            print(json.dumps(dict(id=uid,status='valid',explicit_no_card=False,cards=[dict(question='Test?',answer='A',quote='test')])),file=f)
    def run(*cmd):subprocess.run([sys.executable,'-B',*cmd],check=True)
    run('scripts/r25/ratings.py','prepare',outcome)
    votes=[]
    for n in (1,2):
        p,_=kit.packet('blind',n)
        ratings=[]
        for row in p['rows']:
            v=dict.fromkeys(kit.fields,False)
            v['atom_ids']=['0'] if row['atoms'] else []
            ratings.append(dict(id=row['id'],done=True,note='',cards=[v]))
        if n==2:ratings[0]['cards'][0]['clear']=True
        file=target/f'result-{n}.json'
        file.write_text(json.dumps(dict(form=p['form'],final=True,ratings=ratings)))
        votes.append(file)
        for other in (kit.packet('demo',n)[0]['form'],kit.packet('blind',3-n)[0]['form']):
            wrong=target/'wrong.json'
            wrong.write_text(json.dumps(dict(form=other,final=True,ratings=ratings)))
            try:kit.accept(n,wrong)
            except AssertionError:pass
            else:raise ValueError('wrong form accepted')
    run('scripts/r25b/kit.py','collect',*votes)
    assert len((target/'blind/disagreement.jsonl').read_text().splitlines())==1
    print('PASS: isolated synthetic fixture, 192 IDs, demo and swapped forms rejected, 1 intentional disagreement')
