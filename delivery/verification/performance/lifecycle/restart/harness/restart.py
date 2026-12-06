from pathlib import Path
import sys,subprocess,time,json,hashlib
r=Path(__file__).resolve().parent
# This supplementary cohort starts only once the serial measured lifecycle cohort has finished.
last=r/'measurement/10-r11/integrity.json'
for i in range(500):
 if last.is_file():break
 time.sleep(2)
if not last.exists():raise RuntimeError('primary cohort did not finish')
for arm in ('r11','r10'):
 dest=r/'restart'/arm;dest.mkdir(parents=True,exist_ok=True);args=['bwrap','--unshare-all','--die-with-parent','--new-session','--clearenv','--setenv','HOME','/tmp/home','--setenv','PATH','/usr/bin','--setenv','TZ','UTC','--setenv','LANG','C.UTF-8','--setenv','TMPDIR','/tmp','--setenv','XDG_RUNTIME_DIR','/tmp/xdg','--ro-bind','/usr','/usr','--symlink','usr/bin','/bin','--symlink','usr/lib','/lib','--symlink','usr/lib','/lib64','--proc','/proc','--dev','/dev','--tmpfs','/tmp','--dir','/tmp/home','--dir','/tmp/xdg','--ro-bind','/etc/fonts','/etc/fonts','--ro-bind','/etc/passwd','/etc/passwd','--ro-bind','/etc/group','/etc/group','--ro-bind',str(r/'code'),'/bench','--bind',str(dest),'/out','--ro-bind',str(r/arm),'/plugin','--ro-bind',str(r/'fixture'),'/data','--ro-bind',str(r/'restart-fixture.py'),'/restart-fixture.py','--ro-bind',str(r/'restart-probe.mjs'),'/restart-probe.mjs','--chdir','/tmp','python3','/restart-fixture.py'];
 with (dest/'runner.log').open('w')as f:res=subprocess.run(args,stdout=f,stderr=subprocess.STDOUT,timeout=420)
 if res.returncode:raise RuntimeError('inspect restart '+arm)
