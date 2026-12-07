from pathlib import Path
import subprocess,sys,os,json,shutil,hashlib
v=Path('/tmp/vault');p=Path('/tmp/profile');out=Path('/out');cfg=v/'.obsidian';name='ai-knowledge-hub'
assert not Path('/home/zinvernix').exists() and len(Path('/proc/net/route').read_text().splitlines())==1
shutil.copytree('/data',v);p.mkdir();cfg.mkdir();shutil.copytree('/plugin',cfg/'plugins'/name)
def js(f,value):f.write_text(json.dumps(value,ensure_ascii=False))
js(cfg/'community-plugins.json',[name]);js(cfg/'app.json',{'checkForUpdates':False});js(p/'obsidian.json',{'updateDisabled':True,'vaults':{'479a77358bb2999e':{'path':str(v),'open':True,'ts':1}}});js(cfg/'plugins'/name/'data.json',{'language':'en','provider':'ollama','baseUrl':'http://127.0.0.1:1/v1','model':'unused','semanticAutoSyncSuspended':True,'semantic':{'enabled':False},'organizationAudit':{'version':2,'registryPath':'Служебное/Правила.md','decisions':[],'dismissed':[]},'companion':{'enabled':False},'health':{'profileChosen':True,'onboardingCompleted':True}})
def snapshot():return {str(f.relative_to(v)):hashlib.sha256(f.read_bytes()).hexdigest() for f in v.rglob('*') if f.is_file() and '.obsidian' not in f.parts}
start=snapshot();rc=subprocess.call(['xvfb-run','-a','-s','-screen 0 1280x800x24','node','/bench/probe.mjs']);end=snapshot();js(out/'integrity.json',{'all_fixture_bytes_and_paths_unchanged':start==end,'fixture_count':len(start),'external_routes':len(Path('/proc/net/route').read_text().splitlines())-1,'temporary_home':True,'app_asar_sha256':hashlib.sha256(Path('/usr/lib/obsidian/obsidian.asar').read_bytes()).hexdigest(),'plugin_state_bytes':sum(f.stat().st_size for f in (cfg/'plugins'/name).rglob('*') if f.is_file() and f.name not in ('main.js','manifest.json','styles.css'))});sys.exit(rc if start==end else 2)
