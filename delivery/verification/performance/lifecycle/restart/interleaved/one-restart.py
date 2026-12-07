from pathlib import Path
import json,shutil,hashlib,subprocess,sys,os
v=Path('/tmp/vault');p=Path('/tmp/profile');out=Path('/out');cfg=v/'.obsidian';name='ai-knowledge-hub';assert len(Path('/proc/net/route').read_text().splitlines())==1 and not Path('/home/zinvernix').exists();rep=int(sys.argv[1])
if rep==0:
 assert not v.exists();s=Path('/bench/session.py').read_text();prefix=s[s.index("shutil.copytree('/data',v)"):s.index('def snapshot()')];exec(prefix)
assert hashlib.sha256((cfg/'plugins'/name/'main.js').read_bytes()).digest()==hashlib.sha256(Path('/plugin/main.js').read_bytes()).digest()
rc=subprocess.run(['xvfb-run','-a','-s','-screen 0 1280x800x24','node','/restart-probe.mjs',str(rep)]).returncode
sys.exit(rc)
