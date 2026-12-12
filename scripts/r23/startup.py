"""Diagnostic only. Recover the host launch interval from the unmodified Linux native run files."""
import hashlib, json, os, statistics, subprocess, sys
from pathlib import Path
from datetime import datetime

def birth(path):
    stamp=subprocess.check_output(['stat','-c','%w',path],text=True).strip()
    return datetime.fromisoformat(stamp).timestamp()

def inspect(path):
    series=json.loads(path.read_bytes())
    rows=[]
    for case in series['attempts']:
        if case['status']!='complete': continue
        log=Path(os.environ['BASE'])/'runs'/(case['case']+'.log')
        directory=Path(log.read_text().splitlines()[0])/'veynrel-control'
        assert hashlib.sha256((directory/'observation.json').read_bytes()).hexdigest()==case['sha256']
        assert len((directory/'native-sessions.jsonl').read_text().splitlines())==1
        launch=birth(directory/'electron.log')
        endpoint=birth(directory/'native-sessions.jsonl')
        elapsed=round((endpoint-launch)*1000,1)
        assert case['started']-.1<=launch<=endpoint<=case['started']+case['seconds']+.1
        assert 0<elapsed<=case['readyMs']+10
        rows.append(dict(case=case['case'],size=case['count'],arm=case['arm'],total=case['readyMs'],
                         launchToPort=elapsed,remainder=round(case['readyMs']-elapsed,1)))
    summary=[]
    for size in (1000,5000,10000):
        for arm in ['redesign','candidate']:
            subset=[r for r in rows if r['size']==size and r['arm']==arm]
            summary.append(dict(size=size,arm=arm,n=len(subset),**{m:statistics.median(r[m] for r in subset)
                for m in ['total','launchToPort','remainder']}))
    return dict(series=path.name,summary=summary,rows=rows)

data=inspect(Path(sys.argv[1]))
with Path(sys.argv[2]).open('x') as out:
    json.dump(data,out,indent=2);out.write('\n')
print(data['summary'])
