"""Cross-check the pinned native suites plus the focused desktop reproductions."""
import hashlib, json, os, shutil, struct, subprocess, sys
from pathlib import Path
assert __debug__
sys.path.insert(0,'scripts/r24')
from delivery import package
base=Path(os.environ['BASE'])
root=Path('research/final-tech')
out=base/'delivery'
def read(p):return json.loads(Path(p).read_bytes())
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,b):
    if p.exists():assert p.read_bytes()==b,p
    else:
        with p.open('xb') as f:f.write(b)
def save(p,obj):
    data=(json.dumps(obj,indent=2,ensure_ascii=False)+'\n').encode()
    assert b'/home/' not in data and b'127.0.0.1:' not in data
    write(p,data)
assets=read(root/'security.json')['assets']
assert all(sha(f)==sha(base/'source'/f)==h for f,h in assets.items())
old=read('research/r258/installer.json')['assets']
def capture(name,src,ok=True):
    lines=(base/'runs'/(name+'.log')).read_text().splitlines()
    meta=json.loads(lines[-1])
    folder=Path(lines[0])/Path(meta['root']).name
    assert (meta['exitCode']==0)==ok and meta['processGroupClean'] and meta['cdpClosed']
    raw=folder/src
    data=read(raw)
    trace={k:meta[k] for k in ('exitCode','processGroupClean','cdpClosed','seconds','startedAt')}
    trace['rawSHA256']=sha(raw)
    if src=='report.json':
        assert not data['exceptions'] and (data.get('passed') is True or data.get('status')=='PASS')==ok
        match=old if name.startswith('diag-baseline') or name=='overlap-before' else assets
        assert data.get('artifacts',data.get('assets'))==match
        assert not data.get('externalRequests')
        trace.update(checks=data['checks'],versions=data['versions'],assets=match)
    return data,trace,folder
pairs={'proof25-fresh':'fresh2','proof25-minimal':'minimal','proof25-stable':'upgrade-stable','proof25-redesign':'upgrade-redesign',
       'feature-video':'r24-workshop','cloud-pre':'r25c-cloud','cloud-video':'r25c-cloud-video','radial-final':'semantic-floating-radial',
       'batch-final':'resume-batch-full','localpair-final':'semantic-floating-recall-pair','safety-final':'semantic-floating-recall-safety',
       **{'history-'+n:'r24-'+n for n in ('10000','50000','100000')}}
screens=out/'screens'
screens.mkdir(exist_ok=True)
media={}
def copy(p,name):
    f=out/name
    if f.exists():assert sha(p)==sha(f)
    else:shutil.copyfile(p,f)
    if f.suffix=='.mp4':
        info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=codec_name,width,height,nb_frames,duration','-of','json',f]))['streams']
        assert len(info)==1 and float(info[0]['duration'])>5
        row=info[0]
    else:
        with f.open('rb') as stream:
            assert stream.read(8)==b'\x89PNG\r\n\x1a\n'
            stream.seek(16)
            w,h=struct.unpack('>II',stream.read(8))
            assert min(w,h)>=320
        row=dict(width=w,height=h)
    media[name]=dict(**row,sha256=sha(f))
scenarios={}
for log,key in pairs.items():
    d,r,folder=capture(log,'report.json')
    expected=read('research/r256/native/'+key+'.json')
    assert d['checks']==expected['checks'],key
    r.update({k:d[k] for k in ['restart','upgrade','initialization','fullLog','previewSHA256','recovered'] if k in d})
    requests=d.get('providerRequests',0)
    r['fixtureRequests']=requests if type(requests)==int else len(requests)
    if key.startswith(('r24-','r25c-')):assert not requests
    if key.startswith('r24-') and key[4:].isdigit():assert 0<d['initialization']['n']<=19
    if 'markdown' in d:assert all(x['before']==x['after'] for x in d['markdown'].values())
    scenarios[key]=r
    if log in ('cloud-video','feature-video'):
        copy(folder/'recall.mp4','Cloud-stub.mp4' if log=='cloud-video' else 'Recall.mp4')
    for img in sorted(folder.glob('*.png')):
        if log in ('feature-video','cloud-video','localpair-final','safety-final') or img.name in ('progress.png','ru-generated.png'):
            copy(img,'screens/'+log+'-'+img.name)
assert len(scenarios)==14 and sum(len(r['checks']) for r in scenarios.values())==301
probes={}
for name in ['diag-baseline-0','diag-baseline-450','diag-final-0','diag-final-450','overlap-before','overlap-final','keys-final']:
    d,r,folder=capture(name,'report.json',name!='overlap-before')
    r.update({k:d[k] for k in ('delayMs','atOriginalCheck','converged','imports','keyboard') if k in d})
    if name=='keys-final':
        for img in sorted(folder.glob('keyboard-*.png')):copy(img,'screens/'+img.name)
    probes[name]=r
assert probes['diag-baseline-450']['atOriginalCheck']['active']==2
assert not probes['overlap-before']['imports'][0]['confirmed']
for name in ('diag-final-0','diag-final-450','overlap-final'):
    r=probes[name]
    assert all(r['atOriginalCheck'][f] for f in ('disk','editor')) and r['atOriginalCheck']['active']==0
    assert [x['active'] for x in r['imports']]==[2,3,1] and all(x['confirmed'] and x['onDisk'] for x in r['imports'])
links,r,folder=capture('links-candidate','observation.json')
assert all(links['hashes']['candidate/'+f]==h for f,h in assets.items())
assert links['stopped']=='interrupted' and links['stale']=='stale' and links['restored']
assert links['fullPreview'] and links['pathsChecked'] and links['after']['physical']
r.update({k:links[k] for k in ('stale','writes','stopped','after','restore','fullPreview','pathsChecked','restored')})
probes['linked']=r
copy(folder.parent/'undo.png','screens/linked-undo.png')
diag,r,_=capture('diagnostic2','observation.json')
assert all(diag['hashes']['candidate/'+f]==h for f,h in old.items())
r.update({k:diag[k] for k in ('phases','readyMs','pageMs','connectedMs','layoutMs','promptMs','loadTrace','perf')})
probes['startup-before']=r
save(root/'native.json',dict(core=scenarios,focused=probes,media=media))
archive=out/'Veynrel-2.6.0-final-tech-TEST.zip'
write(archive,package())
save(root/'installer.json',dict(archive=archive.name,sha256=sha(archive),assets=assets,bytes=archive.stat().st_size,
    sizes={f:Path(f).stat().st_size for f in assets},version='2.5.0',release=False,receipt=sha(root/'native.json')))
print('14/301',len(media),sha(archive))
