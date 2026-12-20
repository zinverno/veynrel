"""Miyo 0.4.5 official local service and CLI, no Obsidian UI or network."""
import hashlib, json, os, shutil, signal, subprocess, sys, tempfile, time
from pathlib import Path
digest='daec91ffb5dd0c27411bd71f29932917c49cf529a641d0168496c3a501e3062c'
def sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def launch(pool):
    base=Path(os.environ['BASE'])
    models=Path(os.environ['BGE_M3'])
    assert sha(models)==digest
    runs=base/'runs'
    meta=json.loads(Path('delivery/benchmark/controls/auxiliary/miyo.json').read_bytes())
    binary=base/'assets'/meta['asset']
    assert sha(binary)==meta['sha256']
    work=Path(tempfile.mkdtemp(dir=runs,prefix='miyo-'))
    print(work,flush=True)
    env=['bwrap','--die-with-parent','--unshare-pid','--unshare-net','--unshare-ipc',
         '--ro-bind','/usr','/usr','--ro-bind','/etc','/etc','--ro-bind','/sys','/sys','--dev','/dev','--proc','/proc',
         '--symlink','usr/bin','/bin','--symlink','usr/lib','/lib','--symlink','usr/lib','/lib64',
         '--clearenv','--setenv','HOME','/tmp/home','--setenv','LANG','en_US.UTF-8','--setenv','PATH','/usr/bin',
         '--bind',str(work),'/tmp','--chdir','/tmp']
    subprocess.run(env+['--ro-bind',str(binary),'/miyo.AppImage','/miyo.AppImage','--appimage-extract'],stdout=subprocess.DEVNULL,check=True)
    subprocess.run(env+['--ro-bind',str(work/'squashfs-root'),'/miyo','--ro-bind',str(models),'/models/bge-m3.gguf',
                        '--ro-bind',str(base/'assets/RET'),'/input','--ro-bind',str(Path(__file__).resolve()),'/score.py',
                        'python3','-I','-B','/score.py','pool' if pool else 'full'],check=True,timeout=580)

def run():
    assert len(Path('/proc/net/route').read_text().splitlines())==1
    vault=Path('/tmp/vault')
    shutil.copytree('/input/vault',vault)
    docs={p.name:sha(p) for p in vault.glob('*.md')}
    assert len(docs)==72
    home=Path('/tmp/home/.config/Miyo')
    home.mkdir(parents=True)
    cfg=dict(active_model_id='local/bge-m3',custom_models=[dict(id='local/bge-m3',name='BGE-M3 local',type='local',
        builtin=False,hf_repo='BAAI/bge-m3',filename='bge-m3.gguf',dimension=1024)],embedding_backend='cpu',ocr_enabled=False)
    (home/'embedding_config.json').write_text(json.dumps(cfg))
    env=dict(os.environ,MIYO_RESOURCES_PATH='/miyo/resources',MIYO_MODELS_DIR='/models',MIYO_APP_DATA_DIR=str(home),
             TZ='UTC',OMP_NUM_THREADS='2',MIYO_HOST='127.0.0.1')
    def cli(*args):
        return subprocess.check_output(['/miyo/resources/bin/service/miyo/miyo',*args],env=env,timeout=35)
    with open('local.log','wb') as log:
        proc=subprocess.Popen(['/miyo/miyo-desktop','/miyo/resources/bin/service/server.js'],env=dict(env,ELECTRON_RUN_AS_NODE='1'),
                              start_new_session=True,stdout=log,stderr=subprocess.STDOUT)
        try:
            for _ in range(60):
                if (home/'service.json').exists():break
                assert proc.poll() is None
                time.sleep(1)
            assert (home/'service.json').exists()
            pool=sys.argv[1]=='pool'
            cases=list(map(json.loads,Path('/input/cases.jsonl').read_text().splitlines()))
            folders={}
            for i,q in enumerate(cases if pool else cases[:1]):
                label='Pool'+str(i) if pool else 'Free'
                folder=Path('/tmp')/label if pool else vault
                if pool:
                    folder.mkdir()
                    for stem in q['pool']:
                        name=stem+'.md'
                        assert name in docs
                        shutil.copyfile(vault/name,folder/name)
                files={p.name for p in folder.iterdir()}
                assert len(files)==(12 if pool else 72)
                cli('folders','add',str(folder),'--name',label,'--types','md')
                folders[label]=files
            for _ in range(330):
                info=json.loads(cli('folders','--json'))
                rows=info.get('folders',info.get('data',[])) if isinstance(info,dict) else info
                if len(rows)==len(folders) and all(f['indexed_files']==(12 if pool else 72) for f in rows):break
                time.sleep(1)
            else:raise RuntimeError('Incomplete index')
            queries=[]
            for i,q in enumerate(cases):
                label='Pool'+str(i) if pool else 'Free'
                t=time.monotonic()
                raw=json.loads(cli('search',q['query'],'--folder',label,'--limit','10','--json'))
                assert all(r['path'].startswith(label+'/') for r in raw['results'])
                paths=list(dict.fromkeys(r['path'].removeprefix(label+'/') for r in raw['results']))
                assert set(paths)<=folders[label]
                queries.append(dict(id=q['id'],paths=paths,ms=(time.monotonic()-t)*1000))
            assert len(queries)==32 and docs=={p.name:sha(p) for p in vault.glob('*.md')}
        finally:
            if proc.poll() is None:os.killpg(proc.pid,signal.SIGTERM)
            try:proc.wait(timeout=6)
            except subprocess.TimeoutExpired:
                os.killpg(proc.pid,signal.SIGKILL)
                proc.wait()
                raise
    print(json.dumps(dict(model=digest,indexed=12 if pool else 72,queries=queries)),flush=True)
if __name__=='__main__':
    if Path(__file__).name!='score.py':launch(sys.argv[1:]==['pool'])
    else:run()
