"""Use the documented repeatable path filter on a copy of the complete index, without re-ranking results."""
import subprocess,json,os,shutil,tempfile,hashlib
from pathlib import Path
base=Path(os.environ['BASE'])
runs=base/'runs'
prev=Path((runs/'control-miyo.log').read_text().splitlines()[0])
assert len(json.loads((runs/'control-miyo.log').read_text().splitlines()[-1])['queries'])==32
assert not (prev/'home/.config/Miyo/service.json').exists()
dest=Path(tempfile.mkdtemp(dir=runs,prefix='filtered-'))
print(dest,flush=True)
for name in ['vault','home']:shutil.copytree(prev/name,dest/name)
source=Path('scripts/r25c/miyo.py').read_text().replace('==72','==48').replace('else 72','else 48')
source=source.replace("shutil.copytree('/input/vault',vault)","assert vault.exists()").replace('home.mkdir(parents=True)','assert home.is_dir()')
start=source.index('            folders={}')
end=source.index('            assert len(queries)',start)
source=source[:start]+'''            assert pool and all(sha(Path('/input/vault')/p)==h for p,h in docs.items())
            for _ in range(600):
                if 'llama-server is healthy and ready' in Path('local.log').read_text():break
                assert proc.poll() is None
                time.sleep(.2)
            else:raise RuntimeError('Model never ready')
            info=json.loads(cli('folders','--json'))
            rows=info.get('folders',info.get('data',[])) if isinstance(info,dict) else info
            assert len(rows)==1 and rows[0]['indexed_files']==48
            queries=[]
            for q in cases:
                names={stem+'.md' for stem in q['pool']}
                assert len(names)==12 and {p for p in docs if any(k.lower() in p.lower() for k in names)}==names
                args=[v for p in sorted(names) for v in ['--path',p]]
                t=time.monotonic()
                raw=json.loads(cli('search',q['query'],'--folder','Free',*args,'--limit','10','--json'))
                paths=list(dict.fromkeys(r['path'].removeprefix('Free/') for r in raw['results']))
                assert set(paths)<=names
                queries.append(dict(id=q['id'],paths=paths,ms=(time.monotonic()-t)*1000))
'''+source[end:]
path=dest/'filter.py'
path.write_text(source)
model=Path(os.environ['BGE_M3'])
assert hashlib.file_digest(model.open('rb'),'sha256').hexdigest()==source.split("digest='")[1].split("'")[0]
subprocess.run(['bwrap','--die-with-parent','--unshare-pid','--unshare-net','--unshare-ipc',
 '--ro-bind','/usr','/usr','--ro-bind','/etc','/etc','--ro-bind','/sys','/sys','--dev','/dev','--proc','/proc',
 '--symlink','usr/bin','/bin','--symlink','usr/lib','/lib','--symlink','usr/lib','/lib64',
 '--clearenv','--setenv','HOME','/tmp/home','--setenv','LANG','en_US.UTF-8','--setenv','PATH','/usr/bin',
 '--bind',str(dest),'/tmp','--chdir','/tmp','--ro-bind',str(prev/'squashfs-root'),'/miyo','--ro-bind',str(model),'/models/bge-m3.gguf',
 '--ro-bind',str(base/'assets/RET'),'/input','--ro-bind',str(path),'/score.py','python3','-I','-B','/score.py','pool'],check=True,timeout=420)
