"""One fixed series. Intent and completion are distinct, never reused."""
from pathlib import Path
import fcntl, hashlib, json, os, platform, runpy, subprocess, sys, tempfile, time
from datetime import datetime, timezone
assert __debug__
design=Path('research/r255/design.json')
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def load(p):return json.loads(Path(p).read_bytes())
assert sha(design)=='9ad6aaeeed8d797b59903091ce3aa0be117365c1f94e3f3566a8a096fcd5e05b'
cases=load(design)['cold']['cases']
assert len(cases)==len({tuple(case) for case in cases})==90
arms=('empty','candidate','redesign')
for k in range(0,90,3):
    triple=cases[k:k+3]
    assert len({tuple(x[:2]) for x in triple})==1 and {r[2] for r in triple}==set(arms)
resources=runpy.run_path('scripts/r257/aa.py')['resources']
def save(p,data):
    with p.open('x') as out:
        json.dump(data,out,indent=2);out.write('\n');out.flush();os.fsync(out.fileno())
    fd=os.open(p.parent,os.O_DIRECTORY)
    try:os.fsync(fd)
    finally:os.close(fd)
def first(folder):
    slots=sorted(folder.glob('intent-*.json'))
    assert [p.name for p in slots]==['intent-%02d.json'%i for i in range(len(slots))]
    return len(slots)
def now():return datetime.now(timezone.utc).isoformat()
def interrupt():
    with tempfile.TemporaryDirectory() as tmp:
        folder=Path(tmp)
        # A separate process exits abruptly after saving the early timestamp.
        child=os.fork()
        if not child:
            save(folder/'intent-00.json',dict(slot=0))
            save(folder/'ready.json',dict(readyMs=123))
            os._exit(79)
        assert os.waitpid(child,0)[1]==79<<8
        assert first(folder)==1 and not (folder/'finish-00.json').exists()
        assert load(folder/'ready.json')['readyMs']==123
        save(folder/'intent-01.json',dict(slot=1))
        assert first(folder)==2
        print('Interrupted 0 remains incomplete, ready=123 retained, resumed 1. No Obsidian launches.')
def run(limit):
    base=Path(os.environ['BASE']).resolve()
    folder=base/'runs/trials'
    folder.mkdir(exist_ok=True)
    names=['main.js','manifest.json','styles.css']
    paths=['research/r255/design.json','research/final-tech/PROTOCOL.md','scripts/final-tech/trials.py',
        'scripts/final-tech/profile.py','scripts/final-tech/performance.py','research/benchmark-lab/offline',
        'scripts/r24/run-native','scripts/native/run.py','scripts/native/session.mjs','scripts/r257/aa.py',
        'scripts/benchmark-lab/native.mjs','scripts/benchmark-lab/measure.mjs','scripts/r23/profile.mjs','scripts/r24/profile.mjs']
    assets={arm:{f:sha((Path.cwd() if arm=='candidate' else base/'assets'/arm)/f) for f in names} for arm in arms[1:]}
    assert all(sha(base/'source'/n)==assets['candidate'][n] for n in names)
    manifest=dict(runtime=assets,cases=cases,files={f:sha(f) for f in paths},cpuCount=os.cpu_count(),
        cpu=next(l.split(':',1)[1].strip() for l in Path('/proc/cpuinfo').read_text().splitlines() if l.startswith('model name')),
        versions=subprocess.check_output(['pacman','-Q','electron43','obsidian','xorg-server-xvfb','openbox'],text=True).splitlines(),
        kernel=platform.release(),node=subprocess.check_output(['node','--version'],text=True).strip(),
        cdp='private X11, 1600x1000, isolated network',head=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip())
    with (folder/'session.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        target=folder/'design.json'
        if not target.exists():save(target,manifest)
        assert load(target)==manifest
        start=first(folder)
        for i in range(start,min(90,start+limit)):
            n,k,arm=cases[i]
            gate=folder/('gate-%02d.json'%(i//3))
            if not gate.exists():
                assert i%3==0
                checks=[]
                for t in range(7):
                    checks.append(resources())
                    if not checks[-1]['high'] or t==6:break
                    time.sleep(10)
                save(gate,checks)
            intent=dict(slot=i,arm=arm,count=n,trial=k,before=resources(),start=now())
            log=folder/('slot-%02d.log'%i)
            save(folder/('intent-%02d.json'%i),intent)
            with log.open('xb') as out:
                p=subprocess.run(['research/benchmark-lab/offline','python3','-B','scripts/final-tech/profile.py','timed',arm,str(n)],
                                stdout=out,stderr=subprocess.STDOUT)
            row=dict(exit=p.returncode,status='incomplete',end=now(),after=resources())
            try:
                lines=log.read_text().splitlines()
                ctl=Path(lines[0])/'veynrel-control'
                ready=load(ctl/'ready.json')
                assert ready['readyMs']==sum(ready['phases'].values())
                row.update(ready)
                meta=json.loads(lines[-1])
                assert p.returncode==meta['exitCode']==0 and meta['processGroupClean'] and meta['cdpClosed']
                obs=load(ctl/'observation.json')
                stats=obs['perf']
                assert obs['readyMs']==ready['readyMs'] and obs['phases']==ready['phases']
                assert obs['loaded'] and obs['arm']==arm and obs['before']==obs['after'] and stats['count']==n
                if arm=='empty':assert not obs['plugins']
                else:
                    assert all(obs['hashes'][arm+'/'+f]==h for f,h in assets[arm].items())
                    assert stats['attempts']==1 and stats['initMs']>=0 and stats['reviewed']==11
                    assert stats['view'] and len(stats['daily'])==len(stats['warm'])==10
                row.update(status='complete',stats=stats,sha256=sha(ctl/'observation.json'),seconds=meta['seconds'])
            except (ValueError,KeyError,OSError,AssertionError,IndexError,TypeError) as e:
                row['error']=type(e).__name__
            save(folder/('finish-%02d.json'%i),row)
            print(i,arm,n,row['status'],flush=True)
if __name__=='__main__':
    if sys.argv[1:]==['selftest']:interrupt()
    else:run(int(sys.argv[1]))
