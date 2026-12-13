"""One fixed A/A sequence. Run the existing native driver unchanged for both labels."""
import hashlib, itertools, json, os, platform, random, subprocess, sys, time, zipfile
from pathlib import Path
assert __debug__
root=Path('research/r257')
def read(p):return json.loads(Path(p).read_bytes())
def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def save(p,data):
    with p.open('x') as out:json.dump(data,out,indent=2);out.write('\n')
def design():
    rng=random.Random(257)
    groups=[]
    for n,count in [(1000,18),(5000,6),(10000,6)]:
        for i in range(0,count,6):
            order=list(itertools.permutations(('A','B','empty')))
            rng.shuffle(order)
            groups.extend([n,i+j,list(arms)] for j,arms in enumerate(order))
    rng.shuffle(groups)
    return groups
def resources():
    info={l.split(':')[0]:int(l.split()[1]) for l in Path('/proc/meminfo').read_text().splitlines()
          if l.split(':')[0] in ('MemAvailable','Cached','SwapFree','Dirty','MemTotal')}
    pressure={k:float(Path('/proc/pressure',k).read_text().split()[1].split('=')[1]) for k in ('cpu','io','memory')}
    faults={k:int(v) for k,v in (l.split() for l in Path('/proc/vmstat').read_text().splitlines())
            if k in ('pgmajfault','pswpin','pswpout','workingset_refault_file','pgpgin')}
    load=os.getloadavg()[0]
    return dict(**info,load=load,high=load>os.cpu_count() or info['MemAvailable']<1572864,
        pressure=pressure,vm=faults)
def confirm(paths):
    runtime=read('research/r256/native/installer.json')
    assert len(paths)==2 and Path(paths[0]).resolve()!=Path(paths[1]).resolve()
    for i,p in enumerate(paths):
        source=read('research/r25'+str(i+5)+'/native/installer.json')
        assert digest(p)==source['sha256']==runtime['sha256'] and source['assets']==runtime['assets']
        with zipfile.ZipFile(p) as z:
            for name,h in runtime['assets'].items():
                assert digest(name)==h and z.read('ai-knowledge-hub/'+name)==Path(name).read_bytes()
    return runtime
def run(block,paths):
    folder=Path(os.environ['BASE'])/'runs'
    plan=read(root/'order.json')
    assert plan==design() and 0<=block<30
    runtime=confirm(paths)
    files=['scripts/r257/aa.py','research/r257/order.json','research/r257/PROTOCOL.md',
        'scripts/r24/run-native','scripts/native/run.py','scripts/native/session.mjs','research/benchmark-lab/offline',
        'scripts/benchmark-lab/native.mjs','scripts/benchmark-lab/measure.mjs','scripts/r23/profile.mjs','scripts/r24/profile.mjs']
    assert not subprocess.check_output(['git','diff','HEAD','--',*files])
    pin=dict(zip=runtime['sha256'],assets=runtime['assets'],scripts={p:digest(p) for p in files},
        head=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),cpu=os.cpu_count(),
        versions=subprocess.check_output(['pacman','-Q','electron43','obsidian'],text=True).splitlines(),
        node=subprocess.check_output(['node','--version'],text=True).strip(),kernel=platform.release(),budget=0)
    if not block:save(folder/'manifest.json',pin)
    assert read(folder/'manifest.json')==pin
    assert sorted(p.name for p in folder.glob('obs-*.json'))==[f'obs-{j:02}.json' for j in range(3*block)]
    checks=[]
    for j in range(7):
        checks.append(resources())
        if not checks[-1]['high'] or j==6:break
        time.sleep(10)
    n,trial,arms=plan[block]
    for pos,label in enumerate(arms):
        k=3*block+pos
        case=f'aa257-{k:02}'
        arm='empty' if label=='empty' else 'candidate'
        log=folder/(case+'.log')
        assert not log.exists()
        row=dict(index=k,block=block,trial=trial,count=n,label=label,gate=checks,before=resources(),status='invalid')
        rc=subprocess.run(['scripts/r24/run-native',case,arm,str(n)]).returncode
        row.update(exit=rc,after=resources())
        try:
            lines=log.read_text().splitlines()
            src=Path(lines[0])/'veynrel-control'/'observation.json'
            if src.is_file():row['sha256']=digest(src)
            assert rc==0
            meta=json.loads(lines[-1])
            data=read(src)
            assert meta['exitCode']==0 and meta['processGroupClean'] and meta['cdpClosed']
            assert data['loaded'] and data['before']==data['after'] and data['arm']==arm
            perf=data['perf']
            assert perf['count']==n and sum(data['phases'].values())==data['readyMs']
            if arm=='empty':assert not data['plugins']
            else:
                assert data['hashes']=={arm+'/'+p:h for p,h in pin['assets'].items()}
                assert perf['attempts']==1 and perf['initMs']>=0 and perf['reviewed']==11 and perf['view']
                assert len(perf['daily'])==len(perf['warm'])==10
            row.update(status='complete',started=meta['startedAt'],readyMs=data['readyMs'],phases=data['phases'],perf=perf,
                       fixture=data['before'],hashes=data['hashes'])
        except (ValueError,KeyError,OSError,AssertionError,IndexError) as error:
            row['error']=type(error).__name__
        save(folder/f'obs-{k:02}.json',row)
        print(k,n,label,row['status'],flush=True)
if __name__=='__main__':
    if sys.argv[1:]==['plan']:save(root/'order.json',design())
    else:run(int(sys.argv[1]),sys.argv[2:])
