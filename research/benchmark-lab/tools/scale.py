"""One recorded attempt per case. X startup failures are retained and can be replaced only before host launch."""
import hashlib, json, os, re, statistics, subprocess, sys
from pathlib import Path
from math import ceil

LAB = Path(__file__).resolve().parents[1]
def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def write(path, data):
    with path.open('x') as out:
        json.dump(data, out, sort_keys=True, indent=2)
        out.write('\n')

def run(name):
    if not re.fullmatch('[a-z0-9-]+', name):
        raise ValueError('run id')
    root = Path(os.environ['BASE'])/'runs'
    output = root/name
    output.mkdir()
    arms = ['redesign','candidate']
    cases = [(n,k,a) for k in range(5) for i in range(3)
             for n in [[1000,5000,10000][(i+k)%3]] for a in arms[::1 if (i+k)%2 else -1]]
    runtime = {a:{f:sha((Path.cwd() if a=='candidate' else root.parent/'assets'/a)/f)
                  for f in ('main.js','manifest.json','styles.css')} for a in arms}
    write(output/'run.json',dict(runId=name, assignments=cases, runtime=runtime, budgetRUB=0,
          head=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),
          adapters={f:sha(LAB/f) for f in ('offline','../../scripts/benchmark-lab/native.mjs','../../scripts/benchmark-lab/measure.mjs','tools/scale.py','run-native')},
          critical=['readyMs','scanMs','filterMs','queueMs','startMs','gradeMs'],maxMedianRatio=1.20))
    for n,k,arm in cases:
        for attempt in range(3):
            case = f'{name}-{n}-{k}-{arm}-{attempt}'
            result = subprocess.run([LAB/'run-native',case,arm,str(n)])
            log = (root/(case+'.log')).read_text().splitlines()
            folder = Path(log[0])/'veynrel-control'
            status = dict(case=case, arm=arm, count=n, trial=k, exit=result.returncode, status='invalid')
            if result.returncode:
                error = folder/'isolation'/'openbox.log'
                if error.exists() and 'Failed to open the display' in error.read_text() and not (folder/'native-sessions.jsonl').exists():
                    status['status']='display_unavailable'
            else:
                control = json.loads(log[-1])
                row = json.loads((folder/'observation.json').read_text())
                if (control['processGroupClean'] and control['cdpClosed'] and control['exitCode']==0 and row['loaded']
                    and row['before']==row['after'] and row['arm']==arm and row['perf']['count']==n
                    and all(row['hashes'][arm+'/'+f]==h for f,h in runtime[arm].items())):
                    status.update(status='complete', readyMs=row['readyMs'], started=control['startedAt'],
                                  seconds=control['seconds'],sha256=sha(folder/'observation.json'),**row['perf'])
            write(output/(case+'.json'),status)
            print(case,status['status'],flush=True)
            if status['status']!='display_unavailable':
                break

def summary(rows):
    results=[]
    for n in [1000,5000,10000]:
        for arm in ['redesign','candidate']:
            cases=[r for r in rows if r['count']==n and r['arm']==arm and r['status']=='complete']
            if len({r['trial'] for r in cases})!=len(cases):
                raise ValueError('duplicate complete trial')
            item=dict(arm=arm,count=n,cold=len(cases),warm=sum(len(c['warm']) for c in cases))
            for metric in ['readyMs','scanMs','filterMs','queueMs','startMs','gradeMs','heapBytes','dom']:
                data=sorted(v[metric] for c in cases for v in (c['warm'] if metric in ('queueMs','filterMs') else [c]))
                if data:
                    item[metric]=[round(statistics.median(data),3),round(data[ceil(.95*len(data))-1],3)]
            results.append(item)
    return results

if __name__=='__main__':
    run(sys.argv[1])
