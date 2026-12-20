"""Drive the existing offline fixture through Chromium keyboard events."""
import sys
from pathlib import Path
assert Path.cwd()==Path('/work')
sys.path.insert(0,'scripts/native')
import run
src=Path('scripts/recall-topics-native.mjs').read_text()
a=src.index("  await ev(\"editor.setCursor",src.index('Native Ctrl+Shift+Z restores'))
b=src.index('  report.providerRequests = requests.length; report.passed = true;',a)
src=src[:a]+Path('scripts/final-tech/steps.mjs').read_text()+'\n  }\n'+src[b:]
src=src.replace("  await ev(\"document.querySelectorAll('[data-recall-include]", """  await ev("document.querySelector('.veynrel-recall-draft textarea').focus()");
  for (const [key,code] of [['Tab',9],['Tab',9]]) {
    for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,key,code:key,windowsVirtualKeyCode:code,modifiers:0});
  }
  await pass('Draft editor keyboard traversal stays in the dialog', "!!document.activeElement.closest('.modal-content') && !recall.getSnapshot().session");
  await ev("document.querySelectorAll('[data-recall-include]""")
src=src.replace("from './native/session.mjs'","from '/work/scripts/native/session.mjs'").replace("const ROOT = fileURLToPath(new URL('../', import.meta.url));","const ROOT='/work/';")
with Path('/tmp/keyboard.mjs').open('x') as out:out.write(src)
root='/tmp/veynrel-recall-native-keys'
sys.exit(run.run(['node','/tmp/keyboard.mjs',root,'/work'],root,240))
