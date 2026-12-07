from pathlib import Path
import subprocess,sys,json,hashlib,os,platform,time
R=Path(__file__).resolve().parent;name=sys.argv[1];order=['r10','r11','r11','r10','r10','r11','r11','r10','r10','r11'] if name!='calibration' else ['r10'];base=R/name;base.mkdir(exist_ok=True)
for i,t in enumerate(order,1):
 dest=base/(f'{i:02d}-'+t);dest.mkdir(exist_ok=True);summary=dest/'result.json';print('run',dest.name,flush=True)
 if summary.exists() and json.loads(summary.read_text()).get('complete'):continue
 if summary.exists():raise RuntimeError('preserve failed attempts, use new stage')
 args=['bwrap','--unshare-all','--die-with-parent','--new-session','--clearenv','--setenv','HOME','/tmp/home','--setenv','PATH','/usr/bin','--setenv','TZ','UTC','--setenv','LANG','C.UTF-8','--setenv','TMPDIR','/tmp','--setenv','XDG_RUNTIME_DIR','/tmp/xdg','--ro-bind','/usr','/usr','--symlink','usr/bin','/bin','--symlink','usr/lib','/lib','--symlink','usr/lib','/lib64','--proc','/proc','--dev','/dev','--tmpfs','/tmp','--dir','/tmp/home','--dir','/tmp/xdg','--ro-bind','/etc/fonts','/etc/fonts','--ro-bind','/etc/passwd','/etc/passwd','--ro-bind','/etc/group','/etc/group','--ro-bind',str(R/'code'),'/bench','--bind',str(dest),'/out','--ro-bind',str(R/t),'/plugin','--ro-bind',str(R/'fixture'),'/data','--chdir','/tmp','python3','/bench/session.py']
 with (dest/'runner.log').open('w')as f:res=subprocess.run(args,stdout=f,stderr=subprocess.STDOUT,timeout=900)
 if res.returncode or not summary.exists() or not json.loads(summary.read_text()).get('complete'):raise RuntimeError('inspect '+dest.name)
