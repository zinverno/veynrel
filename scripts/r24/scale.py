"""Blocked, paired Obsidian measurements, reusing the R21 harness and fixture."""
import json, os, re, statistics, subprocess, sys
from pathlib import Path
from math import ceil
sys.path.insert(0,'research/benchmark-lab/tools')
from scale import sha, write, summary

sizes=[1000,5000,10000]
arms=['redesign','candidate']
critical=['readyMs','scanMs','filterMs','queueMs','startMs','gradeMs','ordinaryMs','openMs']
cases=[]
for k in range(5):
    for i in range(3):
        a=arms[::1 if (i+k)%2 else -1]
        a.insert((i+k)%3,'empty')
        cases.extend((sizes[(i+k)%3],k,arm) for arm in a)

def load():
    with open('/proc/meminfo') as f:
        mem={x.split(':')[0]:int(x.split()[1]) for x in f if x.split(':')[0] in ('MemAvailable','SwapFree')}
    return dict(load=os.getloadavg(),**mem)

def measure(root,name):
    folder=root/name
    folder.mkdir()
    runtime={a:{f:sha((Path.cwd() if a=='candidate' else root.parent/'assets'/a)/f)
                 for f in ('main.js','manifest.json','styles.css')} for a in arms}
    sources=['research/benchmark-lab/offline','scripts/benchmark-lab/native.mjs',
             'scripts/benchmark-lab/measure.mjs','scripts/r24/run-native','scripts/r23/profile.mjs',
             'scripts/r24/scale.py','scripts/r24/profile.mjs','scripts/native/run.py','research/benchmark-lab/tools/scale.py']
    write(folder/'run.json',dict(runId=name, assignments=cases, runtime=runtime, budgetRUB=0,
          head=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),
          adapters={f:sha(Path(f)) for f in sources},critical=critical,maxMedianRatio=1.20))
    for n,k,arm in cases:
        for attempt in range(3):
            case=f'{name}-{n}-{k}-{arm}-{attempt}'
            resources=load()
            result=subprocess.run(['scripts/r24/run-native',case,arm,str(n)])
            log=(root/(case+'.log')).read_text().splitlines()
            control=Path(log[0])/'veynrel-control'
            status=dict(case=case,arm=arm,count=n,trial=k,exit=result.returncode,resources=resources,status='invalid')
            if result.returncode:
                error=control/'isolation'/'openbox.log'
                if error.exists() and 'Failed to open the display' in error.read_text() and not (control/'native-sessions.jsonl').exists():
                    status['status']='display_unavailable'
            else:
                meta=json.loads(log[-1])
                row=json.loads((control/'observation.json').read_text())
                p=row['perf']
                if (meta['processGroupClean'] and meta['cdpClosed'] and meta['exitCode']==0 and row['loaded']
                    and row['before']==row['after'] and row['arm']==arm and p['count']==n and (arm=='empty' and not row['plugins'] or arm!='empty' and p['attempts']==1 and p['initMs']>=0
                    and p['reviewed']==11 and p['view'] and len(p['daily'])==len(p['warm'])==10
                    and all(row['hashes'][arm+'/'+f]==h for f,h in runtime[arm].items()))):
                    status.update(phases=row['phases'],status='complete',readyMs=row['readyMs'],started=meta['startedAt'],
                                  seconds=meta['seconds'],sha256=sha(control/'observation.json'),**p)
            write(folder/(case+'.json'),status)
            print(case,status['status'],flush=True)
            if status['status']!='display_unavailable': break

def collect(folder,dest):
    record=json.loads((folder/'run.json').read_text())
    rows=[json.loads(f.read_text()) for f in sorted(folder.glob(record['runId']+'-*.json'))]
    valid=[r for r in rows if r['status']=='complete']
    complete=sorted((r['count'],r['trial'],r['arm']) for r in valid)==sorted(cases)
    values=summary(rows)
    medians={}
    for v in values:
        samples=[r for r in valid if r['arm']==v['arm'] and r['count']==v['count']]
        medians[v['count'],v['arm']]={}
        for m in critical:
            vals=sorted(x['gradeMs' if m=='ordinaryMs' else m] for r in samples for x in
                        (r['daily'] if m=='ordinaryMs' else r['warm'] if m in ('filterMs','queueMs') else [r]))
            if vals:
                medians[v['count'],v['arm']][m]=statistics.median(vals)
                v[m]=[round(statistics.median(vals),3),round(vals[ceil(len(vals)*.95)-1],3)]
    gate=[]
    for n in sizes:
        for m in critical:
            ref=medians[n,'redesign'].get(m)
            value=medians[n,'candidate'].get(m)
            ratio=value/ref if ref and value is not None else None
            gate.append(dict(n=n,metric=m,ratio=ratio,passed=ratio is not None and ratio<=1.20))
    phases=[]
    for arm in [*arms,'empty']:
        for n in sizes:
            group=[r for r in valid if r['count']==n and r['arm']==arm]
            data={}
            for key in ['electron','obsidian','trustAndPlugin','readyMs']+(['initMs'] if arm!='empty' else []):
                samples=sorted(r[key] if key in r else r['phases'][key] for r in group)
                if samples:data[key]=[statistics.median(samples),max(samples)]
            phases.append(dict(arm=arm,n=n,**data))
    write(dest,dict(**record,summary=values,phases=phases,complete=complete,gate=gate,attempts=rows,
                    passed=complete and all(x['passed'] for x in gate)))
    print('complete',complete,'above limit or missing',[x for x in gate if not x['passed']])

if __name__=='__main__':
    name=sys.argv[1]
    if not re.fullmatch('[a-z0-9-]+',name): raise ValueError('run id')
    root=Path(os.environ['BASE'])/'runs'
    if len(sys.argv)==3: collect(root/name,Path(sys.argv[2]))
    else: measure(root,name)
