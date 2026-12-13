"""Public runtime inventory without account, machine ID or local paths."""
import json,os,platform,hashlib,subprocess
from pathlib import Path
base=Path(os.environ['BASE'])
def sha(p):return hashlib.file_digest(p.open('rb'),'sha256').hexdigest()
def get(*args):return subprocess.check_output(args,text=True).strip()
plugins={}
for f in sorted((base/'assets').glob('*/manifest.json')):
    j=json.loads(f.read_bytes())
    plugins[f.parent.name]=dict(id=j.get('id',f.parent.name),version=j['version'],files={p.name:sha(p) for p in (f,f.parent/'main.js',f.parent/'styles.css') if p.exists()})
obj=dict(head=get('git','rev-parse','HEAD'),os=platform.system(),kernel=platform.release(),arch=platform.machine(),
    threads=os.cpu_count(),cpu=next(s.split(':')[1].strip() for s in Path('/proc/cpuinfo').read_text().splitlines() if s.startswith('model name')),
    ramKiB=int(Path('/proc/meminfo').read_text().split()[1]),python=platform.python_version(),node=get('node','-v'),npm=get('npm','-v'),
    lock=sha(Path('package-lock.json')),plugins=plugins,images={p.name:sha(p) for p in (base/'assets').glob('*.AppImage')})
with open('research/r253/environment.json','x') as out:json.dump(obj,out,indent=2)
print(obj['cpu'],obj['node'],len(plugins))
