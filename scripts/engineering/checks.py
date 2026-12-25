"""Run only fixed, offline checks in disposable copies. Keep raw logs private."""
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from inputs import sha, write
from proposal_audit import audit_passed, collect_audit

TOOLS = Path(__file__).resolve().parent
ASSETS = ('main.js', 'manifest.json', 'styles.css')

def sandbox(work, folder, name, *command):
    node = shutil.which('node')
    if not (work/'node_modules/.bin/vitest').is_file():
        return dict(exit=None, reason='installed dependencies unavailable'), ''
    if not node or not shutil.which('bwrap'):
        return dict(exit=None, reason='node or bwrap unavailable'), ''
    args = ['bwrap', '--unshare-all', '--die-with-parent', '--new-session', '--clearenv',
            '--ro-bind','/usr','/usr','--ro-bind','/etc','/etc','--symlink','usr/bin','/bin',
            '--symlink','usr/lib','/lib','--symlink','usr/lib','/lib64','--dev','/dev','--proc','/proc',
            '--tmpfs','/tmp','--dir','/tmp/home','--dir','/run','--ro-bind',str(Path(node).resolve().parents[1]),'/node',
            '--bind',str(work),'/work','--ro-bind',str(work.parent/'probe'),'/probe','--chdir','/work',
            '--setenv','PATH','/node/bin:/usr/bin','--setenv','HOME','/tmp/home','--setenv','LANG','C.UTF-8',
            '--setenv','npm_config_offline','true','--setenv','NO_COLOR','1',*command]
    log = folder / (name + '.log')
    print(' '.join(command), flush=True)
    with log.open('wb') as out:
        try:
            code = subprocess.run(args, stdout=out, stderr=subprocess.STDOUT, timeout=600).returncode
        except subprocess.TimeoutExpired:
            return dict(exit=None, reason='timeout'), ''
    text = log.read_text(errors='replace')
    info = dict(command=' '.join(command), exit=code)
    if code and (text.startswith('bwrap:') or code in (126,127,137,143) or code < 0):
        info['reason'] = 'sandbox, missing executable or interrupted command'
    return info, text

def native_results(data):
    steps = data['steps']
    before = sha(b'# Plan\nold\n')
    after = sha(b'# Plan\nnew\n')
    neighbor = sha(b'# Keep\nuntouched\n')
    diff = ['  # Plan', '− old', '+ new', '  ']
    untouched = ('start','preview','cancel','reopen')
    v1 = all(k in steps and steps[k]['target'] == before and not steps[k]['calls']
             and not steps[k]['writes'] and steps[k]['status'] == 'PENDING'
             and (k not in ('preview','reopen') or steps[k].get('visible') == 'PENDING')
             and steps[k]['diff'] == (diff if k in ('preview','reopen') else [])
             for k in untouched)
    approved = steps.get('approved', {})
    v2 = (data.get('outcome') == approved.get('status') == 'APPLIED' and data['approveClicks'] == 1
          and approved.get('target') == data['disk']['Target.md'] == after
          and approved.get('calls') == ['claim','APPLIED']
          and approved.get('writes') == [dict(path='Target.md', method='process', completed=True)])
    v3 = (data['disk']['Neighbor.md'] == neighbor and all(k in steps for k in (*untouched,'approved'))
          and all(s['neighbor'] == neighbor and not any(w['path']=='Neighbor.md' for w in s['writes'])
                  for s in steps.values()))
    return dict(V1=v1, V2=v2, V3=v3)

def conflict_passed(data):
    steps = data['steps']
    external = sha(b'# Plan\nexternal edit\n')
    neighbor = sha(b'# Keep\nuntouched\n')
    return (data.get('outcome') == 'CONFLICT' and data['approveClicks'] == 2
            and all(k in steps and not steps[k]['calls'] and not steps[k]['writes']
                    and steps[k]['status'] == 'PENDING' for k in ('start','preview','external'))
            and steps['preview']['diff'] == ['  # Plan', '− old', '+ new', '  ']
            and steps['preview']['target'] == sha(b'# Plan\nold\n')
            and steps['external']['target'] == steps['approved']['target'] == data['disk']['Target.md'] == external
            and steps['approved']['calls'] == ['claim','CONFLICT']
            and steps['approved']['writes'] == [dict(path='Target.md',method='process',completed=False)]
            and all(step['neighbor']==neighbor for step in steps.values()) and data['disk']['Neighbor.md']==neighbor)

def desktop(work, folder, phase, conflict=False):
    name = 'conflict' if conflict else 'native'
    command = ['python3','-B','/probe/desktop.py']
    if conflict:
        command.append('--conflict')
    info, _ = sandbox(work, folder, phase+'-'+name, *command)
    path = work/(name+'.json')
    if info['exit'] != 0 or not path.is_file():
        info['reason'] = 'no successful isolated desktop execution'
        return info, {}
    data = json.loads(path.read_text())
    if data['exit'] or data.get('error') == 'isolation':
        info['reason'] = 'desktop exit or isolation error'
    return info, data

def measure(folder, phase, revision, retry=False):
    source = folder / (phase + '-source')
    evidence = {}
    states = {}
    def result(key, command, passed):
        if 'reason' in command:
            states[key] = 'BLOCKED'
        else:
            states[key] = 'PASS' if command['exit']==0 and passed else 'FAIL'

    with tempfile.TemporaryDirectory() as temp:
        work = Path(temp)/'plugin'
        shutil.copytree(source, work)
        probe = source/'scripts/engineering' if phase == 'after' else TOOLS
        shutil.copytree(probe, work.parent/'probe')
        if Path('node_modules/.bin/vitest').is_file():
            shutil.copytree('node_modules', work/'node_modules', symlinks=True, ignore=shutil.ignore_patterns('.vite'))
        if retry:
            focus, _ = sandbox(work, folder, phase+'-focus', 'npm','test','--','proposals')
            evidence['focus'] = focus
        case, text = sandbox(work, folder, phase+'-inbox', 'npm','test','--','proposals/reviewModal.test.ts','-t','INBOX-001')
        case['totals'] = re.findall(r'^\s*Tests +([^\n]+)', text, re.M)
        result('INBOX-001', case, len(case['totals']) == 1 and case['totals'][0].startswith('1 passed'))
        evidence['inbox'] = case
        test, text = sandbox(work, folder, phase+'-test', 'npm','test','--','--maxWorkers=1','--pool=threads')
        test['totals'] = re.findall(r'^\s*(?:Test Files|Tests) +([^\n]+)', text, re.M)
        test['proposal_suites'] = re.findall(r'✓ (proposals/\w+\.test\.ts) \(\d+ tests?\)', text)
        required = {'proposals/'+name+'.test.ts' for name in ('application','obsidianVault','reviewModal')}
        expected = sum(1 for path in source.rglob('*.test.*') if path.suffix in ('.ts','.mjs'))
        result('TEST', test, len(test['totals']) == 2 and test['totals'][0].strip() == f'{expected} passed ({expected})'
               and required <= set(test['proposal_suites'])
               and (not retry or focus['exit']==0))
        lint, text = sandbox(work, folder, phase+'-lint', 'npm','run','lint')
        lint['diagnostics'] = re.findall(r'\d+ errors?, \d+ warnings?', text)
        built = {k: sha((work/k).read_bytes()) for k in ASSETS if (work/k).is_file()}
        audit, text = sandbox(work, folder, phase+'-audit', 'npm','run','audit:proposals')
        audit = collect_audit(audit, text)
        result('AUDIT', audit, audit_passed(audit))
        native = dict(exit=None, reason='missing production build')
        conflict = native
        data, other = {}, {}
        if len(built)==3:
            runtime = folder / (phase+'-runtime')
            runtime.mkdir()
            for name in ASSETS:
                shutil.copyfile(work/name, runtime/name)
            native, data = desktop(work, folder, phase)
            conflict, other = desktop(work, folder, phase, True)
        result('CONFLICT', conflict, bool(other) and conflict_passed(other))
        evidence.update(conflict=conflict, conflict_observations=other)
        checks = native_results(data) if data else dict.fromkeys(('V1','V2','V3'), False)
        for key, passed in checks.items():
            result(key, native, passed)
        result('LINT', lint, len(built)==3 and built == data.get('installed') == other.get('installed'))
        if lint['exit'] == 0 and ('reason' in native or 'reason' in conflict):
            states['LINT'] = 'BLOCKED'
        evidence.update(test=test, lint=lint, audit=audit, build=built, desktop=native, observations=data)
    filename = phase+'-evidence.json'
    write(folder/filename, evidence)
    rows = {k: dict(status=v, evidence=filename, sha256=sha((folder/filename).read_bytes())) for k,v in states.items()}
    return dict(task_sha256=sha((folder/'task.json').read_bytes()),revision=revision,results=rows)
