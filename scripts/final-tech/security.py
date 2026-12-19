"""Audit replay against the lock and esbuild input graph, no provider access."""
from collections import Counter
import hashlib,json,subprocess,re,sys
from pathlib import Path
assert __debug__
def sha(file):return hashlib.sha256(Path(file).read_bytes()).hexdigest()
def load(path):return json.loads(Path(path).read_bytes())
files=['main.js','manifest.json','styles.css']
def scan():
    checks={
        'personal path':rb'/(?:home|Users)/[a-zA-Z0-9._-]+/|[A-Za-z]:\\+Users\\+[^\\]+\\',
        'private material':rb'-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----|github_pat_[A-Za-z0-9_]{40,}|gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{20,}|Bearer [A-Za-z0-9_.-]{32,}',
        'research content':rb'research/(?:r2|benchmark-lab|final-tech)|rec-(?:cards|pairs|gold)\.json|scripts/final-tech|keyfortest\.txt',
        'source map':rb'sourceMappingURL=data:'
    }
    for k in files:
        for reason,p in checks.items():
            assert not re.search(p,Path(k).read_bytes()),(k,reason)
    return list(checks)
def audit(path):
    data=load(path)
    totals=data['metadata']['vulnerabilities']
    assert totals['total']==len(data['vulnerabilities'])
    return dict(vulnerabilities=totals,findings={name:dict(severity=v['severity'],nodes=v['nodes'],
        via=[x['url'] if isinstance(x,dict) else x for x in v['via']]) for name,v in data['vulnerabilities'].items()})
def verify(base):
    lock=load('package-lock.json')['packages']
    assert all(v.get('license') and (not k or v.get('dev') and v.get('resolved','').startswith('https://registry.npmjs.org/') and
               v.get('integrity','').startswith('sha512-')) for k,v in lock.items())
    prod=audit(base/'audit-prod.json')
    dev=audit(base/'audit-all.json')
    assert prod['vulnerabilities']['total']==0 and dev['vulnerabilities']['moderate']==dev['vulnerabilities']['total']
    for v in dev['findings'].values():
        v['versions']={k:lock[k]['version'] for k in v['nodes']}
    out=load('.esbuild/meta.json')['outputs']['main.js']
    inputs=sorted(out['inputs'])
    tracked=set(subprocess.check_output(['git','ls-files','-z']).decode().split(chr(0)))
    assert all(p in tracked and not p.startswith(('scripts/','research/','node_modules/','tests/','../','delivery/','review/')) and
        (p.endswith('.ts') and '.test.' not in p or p=='manifest.json') for p in inputs)
    externals=sorted({x['path'] for x in out['imports'] if x.get('external')})
    assert externals==['@codemirror/commands','obsidian']
    assert 'MIT License' in Path('LICENSE').read_text() and load('manifest.json')['version']=='2.5.0'
    return dict(lock=sha('package-lock.json'),assets={k:sha(k) for k in files},license=sha('LICENSE'),
        lockLicenses=Counter(v['license'] for k,v in lock.items() if k),checkedInputs=len(inputs),
        sourceHashes={k:sha(k) for k in inputs},externals=externals,negativeScans=scan(),production=prod,development=dev)
if __name__=='__main__':
    data=verify(Path(sys.argv[1]))
    report=Path('research/final-tech/security.json')
    if report.exists():assert data==load(report)
    else:
        with report.open('x') as out:json.dump(data,out,indent=2);out.write('\n')
    print(data['checkedInputs'],data['negativeScans'])
