"""One-way pair assay. Never forward gold, IDs, personal content or outputs to a provider."""
from pathlib import Path
import hashlib, json, os, subprocess, sys
from tools.score import index, load, pair_score

lab=Path(__file__).resolve().parent
def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

if __name__=='__main__':
    split,output=sys.argv[1:3]
    destination=Path(output)
    if split=='development':
        inputs,gold=(lab/'fixtures'/p for p in ['pair-inputs.jsonl','pair-gold.jsonl'])
        n=32
    elif split=='holdout':
        root=Path(sys.argv[3])
        inputs,gold=root/'inputs/pairs.jsonl',root/'reviewer/pair-gold.jsonl'
        pins=json.loads((lab/'holdout-receipt.json').read_bytes())['sha256']
        for f in [inputs,gold]:
            if sha(f)!=pins[str(f.relative_to(root))]:
                raise ValueError('holdout drift')
        n=120
    else:
        raise ValueError('unknown panel')
    destination.mkdir(mode=0o700)
    def write(name,obj):
        with (destination/name).open('x') as out:
            json.dump(obj,out,indent=2,sort_keys=True)
            out.write('\n')
    cases=load(inputs)
    assert len(index(cases))==n
    binary=destination/'adapter.mjs'
    subprocess.run(['node_modules/esbuild/bin/esbuild',lab.parents[1]/'scripts/benchmark-lab/pairs.mjs','--bundle','--platform=node','--format=esm',
                    '--outfile='+str(binary)],check=True)
    write('assignments.json',dict(split=split,assigned=[r['case_id'] for r in cases],inputs=sha(inputs),gold=sha(gold),
         tool=sha(binary),scoring=sha(lab/'tools/score.py'),budgetRUB=0))
    sanitized=b''.join((json.dumps({k:r[k] for k in ('case_id','left','right')})+'\n').encode() for r in cases)
    run=subprocess.run(['node',binary],input=sanitized,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=False)
    if run.returncode:
        raise ValueError('invalid adapter outcome')
    predictions=[json.loads(line) for line in run.stdout.splitlines()]
    assert index(predictions).keys()==index(cases).keys()
    write('predictions.json',predictions)
    # Commit both predictions before the scoring process reads labels.
    model=Path(os.environ['LOCAL_MINILM'])
    child=subprocess.run([sys.executable,lab/'local_model.py',model],input=sanitized,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=False)
    if child.returncode:
        if split=='development': print(child.stderr.decode()[-1500:])
        raise ValueError('invalid embedding adapter outcome')
    other=[json.loads(line) for line in child.stdout.splitlines()]
    assert index(other).keys()==index(cases).keys()
    write('model-predictions.json',other)
    labels=load(gold)
    assert index(labels).keys()==index(cases).keys()
    result=pair_score(labels,predictions)
    result.update(split=split,unclassified=sum(o['prediction']=='uncertain' for o in predictions),calls=0,
                  adapter=sha(binary),inputSHA256=sha(inputs),labelSHA256=sha(gold))
    write('metrics.json',result)
    print(split,n,result['by_class'])
    comparison=pair_score(labels,other)
    comparison.update(split=split,unclassified=sum(o['prediction']=='uncertain' for o in other),calls=0,
                      tool=sha(lab/'local_model.py'),model=model.name,weights=sha(model/'model.safetensors'),tokenizer=sha(model/'tokenizer.json'),
                      inputSHA256=sha(inputs),labelSHA256=sha(gold))
    print(split,n,comparison['by_class'])
    write('alternative.json',comparison)
