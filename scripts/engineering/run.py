"""Local Inbox pilot. No review or automatic approval is produced here."""
import argparse
import os
import shutil
import sys
import tempfile
from pathlib import Path
from checks import measure
from grade import grade, main as report, read, digest, need
from inputs import snapshot, fingerprint, write
from task import task

def next_attempt(previous, fix, revision):
    if not (previous/'after.json').exists():
        need(not fix, 'No candidate to correct')
        return []
    last = grade(previous)
    history = read(previous/'after.json')['attempts']
    need(len(history) == last['retries'], 'Invalid retry history')
    if not fix:
        need(last['revision'] == revision, 'Changed candidate requires --fix CAUSE CHANGE')
        return history
    need(last['status'] == 'NO_GO' and last['revision'] != revision, 'Fix requires a failed, changed candidate')
    need(len(history) < 2, 'Retry limit reached')
    cause, change = (s.strip() for s in fix)
    need(cause and change and not any(a['cause'] == cause for a in history), 'Stop and reassess the cause')
    return history + [dict(status=last['status'], failed=last['failed'], revision=last['revision'],
                           after_sha256=last['after_sha256'], cause=cause, change=change)]

def run():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest='mode', required=True)
    start = modes.add_parser('start')
    start.add_argument('id')
    start.add_argument('--method', choices=['manual','loop'], default='loop')
    check = modes.add_parser('check')
    check.add_argument('previous', type=Path)
    check.add_argument('--fix', nargs=2, metavar=('CAUSE','CHANGE'))
    check.add_argument('--returns', type=int)
    check.add_argument('--active-minutes', type=int)
    args = parser.parse_args()
    root = Path.home()/'.local/state/veynrel/engineering'
    root.mkdir(exist_ok=True, parents=True)
    folder = Path(tempfile.mkdtemp(dir=root, prefix=args.mode+'-'))
    print(folder, flush=True)
    if args.mode == 'start':
        need(args.id.strip(), 'Missing task ID')
        revision, files = snapshot(folder/'before-source')
        write(folder/'before-files.json', files)
        write(folder/'task.json', task(args.id,args.method,revision))
        before = measure(folder,'before',revision)
        write(folder/'before.json',before)
        states = {k:v['status'] for k,v in before['results'].items()}
        print(states)
        if 'FAIL' in states.values():
            return 1
        return 2 if 'BLOCKED' in states.values() else 0
    previous = args.previous
    spec = read(previous/'task.json')
    before = read(previous/'before.json')
    need(digest(previous/'task.json') == before['task_sha256'] and
         spec == task(spec['id'],spec['method'],before['revision']), 'Changed criteria')
    need(all(row['evidence']=='before-evidence.json' and row['sha256']==digest(previous/'before-evidence.json')
             for row in before['results'].values()), 'Changed baseline evidence')
    for name in ('task.json', 'before.json', 'before-evidence.json', 'before-files.json'):
        shutil.copyfile(previous/name, folder/name)
    shutil.copytree(previous/'before-source',folder/'before-source',symlinks=True)
    key, files = fingerprint(folder/'before-source')
    need(before['revision'].endswith(':'+key) and files == read(folder/'before-files.json'), 'Changed baseline source')
    revision, files = snapshot(folder/'after-source')
    write(folder/'after-files.json',files)
    history = next_attempt(previous,args.fix,revision)
    after = measure(folder,'after',revision, bool(args.fix))
    after.update(retries=len(history), returns=args.returns, active_minutes=args.active_minutes, attempts=history)
    write(folder/'after.json', after)
    return report(['grade',str(folder)])

if __name__ == '__main__':
    os.umask(0o077)
    try:
        sys.exit(run())
    except (ValueError, KeyError, TypeError, OSError, RuntimeError) as err:
        print('BLOCKED', err, file=sys.stderr)
        sys.exit(2)
