"""Scope of the standalone plugin checks, excluding archival data and other checkouts."""
import hashlib
import json
import shutil
import subprocess
from pathlib import Path

def sha(data):
    return hashlib.sha256(data).hexdigest()

def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf8')

def fingerprint(root):
    files = {}
    for path in sorted(root.rglob('*')):
        if path.is_symlink():
            raise ValueError('Unsafe source path')
        if path.is_file():
            files[path.relative_to(root).as_posix()] = sha(path.read_bytes())
    return sha(json.dumps(files, sort_keys=True).encode()), files

def snapshot(dest):
    head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
    paths = ['.github/workflows/ci.yml', 'LICENSE', 'AGENTS.md', 'README.md', 'manifest.json',
             'package.json','package-lock.json','versions.json','tsconfig.json','styles.css', 'scripts/engineering',
             'scripts/lint-obsidian.mjs', 'scripts/proposal-mutation-audit.mjs', 'scripts/*.ts',
             'scripts/consolidation-evaluation*', 'chunking', 'companionSync', 'connect', 'consolidation',
             'decisions', 'deep', 'embeddings', 'health', 'indexing', 'proposals', 'rag', 'recall',
             'rerank', 'semantic', 'tests', 'utils', 'vectorStore', 'atomization', 'batch', 'classification',
             'floating', 'inbox', 'instructions', 'organizationApply', 'studio', 'docs/studio-fixtures',
             'scripts/native/fixtures', 'scripts/studio-first-open-legacy/intent.json',
             'scripts/r25/api.mjs', 'scripts/r254/named.mjs', 'scripts/r255/decision*.mjs',
             'scripts/r256/classify*.mjs', 'scripts/r257/evidence*.mjs',
             'research/benchmark-lab/*.test.ts', 'research/benchmark-lab/fixtures']
    # Avoid traversing unrelated worktrees and research archives for untracked files.
    paths.extend(p.name for p in Path.cwd().iterdir() if p.suffix in {'.ts','.mts','.mjs'} and p.is_file())
    # tsconfig includes TypeScript fixtures even when no Vitest file imports them.
    tracked = subprocess.check_output(['git','ls-files','-z','--','*.ts',*paths]).decode().split('\0')
    extra = subprocess.check_output(['git','ls-files','-zo','--exclude-standard','--',*paths]).decode().split('\0')
    new = {n for n in extra if Path(n).suffix in {'.ts','.mts','.mjs','.cjs','.py'} or
           n in {'AGENTS.md','scripts/engineering/REVIEW.md'} or
           ('fixtures' in Path(n).parts or n.startswith('docs/studio-fixtures/'))
           and Path(n).suffix in {'.json','.jsonl','.md','.bin'}}
    for name in (set(tracked) | new) - {''}:
        src = Path(name)
        if src.is_symlink() or src.resolve() != Path.cwd()/src:
            raise ValueError('Unsafe source path')
        if src.exists():
            (dest/src).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, dest/src)
    digest, files = fingerprint(dest)
    return head + ':' + digest, files
