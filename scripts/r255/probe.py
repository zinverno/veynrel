"""Inject marks in a temporary vault only. Reuse the R24 isolation and measurement wrapper."""
import os,subprocess,sys,json,hashlib
from pathlib import Path
base=Path(os.environ['BASE'])
setup="""(()=>{
  const t=performance.now(), marks={}, calls={};
  window.r255mark=k=>marks[k]=performance.now()-t;
  window.r255={marks,calls};
  for (const [target,methods] of [[app.vault,['read','cachedRead','getMarkdownFiles','getFiles','process','modify','create']], [app.vault.adapter,['read','list','write']]]) {
    for(const k of methods) {
      const orig=target[k];
      const id=(target===app.vault?'vault':'adapter')+'.'+k;
      target[k]=function(...args){calls[id]=(calls[id]||0)+1;return orig.apply(this,args)};
    }
  }
  window.r255mark('trust');
})()"""
driver=Path('scripts/r24/run-native').read_text().replace('research/benchmark-lab/offline python','research/benchmark-lab/offline --ro-bind "$BASE/probe.js" /probe.js python')
patch="""replace('fs.copyFileSync((name===', "if(file==='main.js')fs.copyFileSync('/probe.js',path+'/main.js');else fs.copyFileSync((name===")
replace("  await ev('[...document.querySelectorAll", "  await ev("+SETUP+");\\n  await ev('[...document.querySelectorAll")
replace("  result.registered=", "  result.probe=await ev('window.r255');\\n  result.registered=")
""".replace('SETUP',repr(json.dumps(setup)))
driver=driver.replace("with Path('/tmp/r24-profile",patch+"with Path('/tmp/r24-profile")
if __name__=='__main__':
    rows=[]
    for suffix in sys.argv[1:]:
        name='probe-'+suffix
        if not (base/"runs"/(name+".log")).exists():subprocess.run(['bash','-c',driver,'probe',name,'candidate','1000'],check=True)
        l=(base/'runs'/(name+'.log')).read_text().splitlines()
        meta=json.loads(l[-1])
        d=json.loads((Path(l[0])/'veynrel-control/observation.json').read_bytes())
        assert meta['exitCode']==0 and meta['processGroupClean'] and meta['cdpClosed'] and d['loaded'] and d['before']==d['after']
        row=dict(**d['probe'],phases=d['phases'],init=d['perf']['initMs'],sha=d['hashes']['candidate/main.js'])
        assert row['sha']==hashlib.sha256((base/'probe.js').read_bytes()).hexdigest() and row['marks']['done']>=row['marks']['onload']
        rows.append(row)
        print(name,row,flush=True)
    with (base/'runs'/('probe-'+sys.argv[1]+'.json')).open('x') as out:json.dump(rows,out,indent=2)
