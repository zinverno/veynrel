import json
import shutil
import subprocess
import sys
from pathlib import Path
from inputs import sha, write

def desktop(conflict):
    if Path.cwd() != Path('/work') or Path.home() != Path('/tmp/home'):
        raise RuntimeError('Run inside the pilot sandbox only')
    vault = Path('/tmp/vault')
    config = vault/'.obsidian'
    plugin = config/'plugins/ai-knowledge-hub'
    observer = config/'plugins/observer'
    profile = Path('/tmp/profile')
    for folder in (plugin, observer, profile):
        folder.mkdir(parents=True)
    write(profile/'obsidian.json', dict(vaults=dict(pilot=dict(path=str(vault), ts=1, open=True))))
    write(config/'community-plugins.json', ['ai-knowledge-hub', 'observer'])
    write(config/'app.json', dict(checkForUpdates=False))
    write(observer/'manifest.json', dict(id='observer', name='Observer', author='Test', version='1.0.0', minAppVersion='1.8.7'))
    shutil.copyfile(Path(__file__).with_name('inbox.cjs'), observer/'main.js')
    write(plugin/'data.json', dict(language='en', semanticAutoSyncSuspended=True, companion=dict(enabled=False)))
    for name in ('main.js','manifest.json','styles.css'):
        shutil.copyfile(name, plugin/name)
    (vault/'Target.md').write_bytes(b'# Plan\nold\n')
    (vault/'Neighbor.md').write_bytes(b'# Keep\nuntouched\n')
    if conflict:
        Path('/tmp/conflict').touch()
    child = subprocess.Popen(['xvfb-run','-a','obsidian','--disable-gpu','--ozone-platform=x11',
                             '--remote-debugging-port=9297', '--user-data-dir='+str(profile)])
    subprocess.run(['node', Path(__file__).with_name('enable.mjs')], check=True, timeout=55)
    code = child.wait(timeout=35)
    data = json.loads(Path('/tmp/native.json').read_text())
    data['exit'] = code
    data['installed'] = {name: sha((plugin/name).read_bytes()) for name in ('main.js','manifest.json','styles.css')}
    data['disk'] = {name: sha((vault/name).read_bytes()) for name in ('Target.md','Neighbor.md')}
    write(Path('conflict.json' if conflict else 'native.json'), data)

if __name__ == '__main__':
    desktop('--conflict' in sys.argv)
