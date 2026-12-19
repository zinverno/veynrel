"""Inject read delays after import in a synthetic profile. Never retry a write."""
from pathlib import Path
src=Path('scripts/r256/delay.py').read_text()
a=src.index('    await stall(10);')
b=src.index('      row.elapsedMs',a)
src=src[:a]+"""
    await ev(`(()=>{
      const v=app.vault,read=v.read,events=window.trace=[];
      let n=0;
      v.read=async function(file,...args){
        if(file.path!==${JSON.stringify(path)})return read.call(this,file,...args);
        const t=++n;events.push(['read',t,performance.now()]);
        const bytes=await read.call(this,file,...args);
        if(t===3||t===4)await new Promise(r=>setTimeout(r,t===3?520:400));
        events.push(['return',t,performance.now()]);return bytes;
      };
      window.resetTrace=()=>v.read=read;
    })()`);
    await ev("(()=>{const b=port24.action('apply');b.click();b.click()})()");
    const row={path,clicks:2};report.imports.push(row);
    try{
      await wait("!!port24.action('undo') || /refresh cards|Проверьте файл/.test(port24.action('close').parentElement.innerText)");
      row.confirmed=await ev("!!port24.action('undo')");
      row.focus=await ev("document.activeElement?.getAttribute('data-health-action')");
      row.trace=await ev('trace');await ev('resetTrace();void 0');
    } finally {
"""+src[b:]
src=src.replace('  assert.deepEqual(report.imports.map','  assert.deepEqual(report.imports.map').replace('    }\n  };\n  const {portability}', '    }\n    assert(row.confirmed);\n  };\n  const {portability}')
exec(src)
