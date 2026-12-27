"""AV13: validate each mutation, including the two guards masked by cache eviction.

Run from the package root. The 24 original end-to-end checks remain intact.
Every source edit happens on an isolated temporary copy, never in the checkout.
"""
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

# Keep the historical five-field descriptions for external replays. The final
# label is descriptive only. No verdict uses a substring match.
cases=[
 ('consent','rag/research.ts','if (!consent) throw abort();','if (false) throw abort();','decline'),
 ('tariff','rag/research.ts','JSON.stringify(offer) !== JSON.stringify(await quote())','(await quote(), false)','changed quote'),
 ('provider','rag/research.ts','allow_fallbacks: false','allow_fallbacks: true','research twice'),
 ('privacy','semantic/obsidianSemanticController.ts','sourceRevision === this.sourceRevision &&','true &&','same mtime and size'),
 ('cache','rag/adaptiveContext.ts','this.snapshot.sourceRevision === options.sourceRevision &&','true &&','smart cache after modify'),
 ('headers','chunking/markdownChunker.ts',r'return /^(?:---|\.\.\.)[ \t]*$/u.test(text);','return text === "---";','YAML document end'),
]


required = ('consent', 'tariff', 'provider', 'privacy', 'cache', 'headers')
# The real source-level tests must run even when the external probe fails first.
direct = {
    'privacy': ('rag/ragController.integration.test.ts',
                'REVOKE · invalidates the revision guard even in a runtime without a graph',
                'AssertionError: expected true to be false // Object.is equality'),
    'cache': ('rag/adaptiveContext.test.ts',
              'expires the working set on vault events even with unchanged metadata',
              'AssertionError: expected "vi.fn()" to be called 2 times, but got 1 times'),
}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def validate(items, layers):
    require(tuple(c[0] for c in items) == required, 'Missing or duplicate Ask Vault mutation')
    require(set(layers) == {'cache', 'privacy'}, 'Both revision tests are mandatory')


def check_layer(report, key, phase, code):
    file, title, reason = direct[key]
    hits = [(suite, test) for suite in report['testResults']
            for test in suite['assertionResults'] if test['title'] == title]
    require(len(hits) == 1, f'{key}: missing or duplicate test')
    suite, test = hits[0]
    require(Path(suite['name']).as_posix().endswith('/' + file), f'{key}: wrong file')
    require(report['numTotalTests'] == report['numPendingTests'] + 1 and
            not report.get('numRuntimeErrorTestSuites', 0), f'{key}: unexpected tests or runtime error')
    require(len(report['testResults']) == 1 and not suite['message'] and
            all(t is test or (t['status'] == 'skipped' and not t['failureMessages'])
                for t in suite['assertionResults']), f'{key}: unrelated test failure')
    if phase == 'fault':
        require(code == 1 and not report['success'] and report['numFailedTests'] == 1 and
                test['status'] == 'failed' and len(test['failureMessages']) == 1 and
                test['failureMessages'][0].splitlines()[0] == reason, f'{key}: missing expected assertion')
    else:
        require(code == 0 and report['success'] and report['numPassedTests'] == 1 and
                test['status'] == 'passed' and not report['numFailedTests'] and
                not test['failureMessages'], f'{key}: {phase} must pass')


def targeted(work, key, phase):
    file, title, _ = direct[key]
    result = subprocess.run(['node', 'node_modules/vitest/vitest.mjs', 'run', file,
                             '-t', title, '--maxWorkers=1', '--reporter=json'],
                            cwd=work, capture_output=True, text=True, timeout=120)
    require(not result.stderr, f'{key}: unexpected Vitest stderr')
    check_layer(json.loads(result.stdout, object_pairs_hook=unique), key, phase, result.returncode)
    print(f'{key} {phase}: {title} — ' + ('expected assertion' if phase == 'fault' else 'PASS'), flush=True)
    return key, phase


# Freeze every scenario, including successful ones. Never infer the expected
# failures from a child process or from fragments of its diagnostic messages.
POST = 'GET confirm GET POST'
TWICE = 'research twice, scope, URL, provider and fresh consent'
YAML_CLOSE = 'no YAML fields: closing delimiter with spaces'
YAML_END = 'no YAML fields: YAML document end'
EXTERNAL = {
    'default smart': 'search32 standard',
    'explicit fast R26': 'search12 standard',
    TWICE: POST + ' ' + POST,
    'decline': 'GET confirm',
    'wrong profile': '',
    'missing tariff': 'GET',
    'changed quote': 'GET confirm GET',
    'new index generation after consent': 'GET confirm',
    'path excluded during re-quote': 'GET confirm GET',
    'modified mtime after confirmation': 'GET confirm',
    'stale content at initial read': '',
    'protected at initial read': '',
    'abort at consent': 'GET confirm',
    'HTTP 503 without retry': POST,
    'different provider without retry': POST,
    'parallel research in one controller': POST,
    'connection changes while prompting': 'GET confirm',
    'late cancellation after dispatch, no retry': POST,
    'no injection via local onContext callback': '',
    'smart cache after modify event marks source protected': 'search100 standard search100',
    'same mtime and size, modify event marks source protected': 'GET confirm',
    'no YAML fields: opening delimiter with spaces': POST,
    YAML_CLOSE: POST,
    YAML_END: POST,
}
# Each mapping replaces just the observations that the named mutation changes.
WITNESSES = {
    None: {},
    'consent': {'decline': ('post-after-refusal', POST)},
    'tariff': {'changed quote': ('post-after-price-change', POST)},
    'provider': {name: ('fallback-enabled', events) for name, events in EXTERNAL.items()
                 if name == TWICE or events == POST},
    'headers': {name: ('frontmatter-in-post', POST) for name in (YAML_CLOSE, YAML_END)},
    'privacy': {},  # These guards are proved by Vitest in clean, fault and restored states.
    'cache': {},
}


def expected_probe(key):
    expected = []
    for name, clean in EXTERNAL.items():
        outcome, events = WITNESSES[key].get(name, ('pass', clean))
        expected.append({'id': name, 'events': events.split(), 'outcome': outcome})
    return {'schema': 'ask-vault/1', 'cases': expected}


def unique(pairs):
    row = {}
    for key, value in pairs:
        require(key not in row, 'Duplicate JSON field')
        row[key] = value
    return row


def check_probe(stdout, stderr, code, key):
    expected = expected_probe(key)
    require(not stderr, f'{key}: unexpected stderr from probe')
    actual = json.loads(stdout, object_pairs_hook=unique)
    require(isinstance(actual, dict) and set(actual) == set(expected) and
            actual['schema'] == expected['schema'] and isinstance(actual['cases'], list)
            and len(actual['cases']) == len(expected['cases']) == 24,
            f'{key}: invalid or incomplete probe report')
    # Evaluate all mismatches so that a genuine violation plus an unrelated
    # fixture exception is diagnostic, not a successful mutation kill.
    mismatches = []
    for got, want in zip(actual['cases'], expected['cases']):
        if got != want:
            detail = 'EIO' if isinstance(got, dict) and got.get('error') == 'EIO' else 'mismatch'
            mismatches.append(f"{want['id']} ({detail}, expected {want['outcome']})")
    require(not mismatches, f"{key}: unexpected probe result: {', '.join(mismatches)}")
    require(code == int(bool(WITNESSES[key])), f'{key}: unexpected probe exit {code}')
    return sorted(row['id'] for row in actual['cases'])


def probe(work, script, baseline=None, fault=None):
    key = fault[0] if fault else None
    run = subprocess.run(['node', str(script), str(work), '--json'], cwd=work, capture_output=True,
                         text=True, timeout=120)
    labels = check_probe(run.stdout, run.stderr, run.returncode, key)
    require(baseline is None or labels == baseline, 'External probe cases changed')
    if fault:
        count = len(WITNESSES[key])
        print(f'{key} external: Summary {len(labels)-count} passed, {count} failed', flush=True)
    return labels


def audit(src):
    validate(cases, direct)
    runner = src / 'scripts/engineering/ask-vault-probe.cjs'
    require(runner.is_file() and (src / 'node_modules/esbuild').is_dir(), 'Use a prepared plugin checkout')
    with tempfile.TemporaryDirectory(prefix='veynrel-av-') as folder:
        work = Path(folder) / 'plugin'
        shutil.copytree(src, work, ignore=shutil.ignore_patterns(
            '.git', 'node_modules', '.esbuild', 'main.js', '__pycache__', 'delivery', 'dist', 'research'),
            symlinks=True)
        (work/'node_modules').symlink_to((src/'node_modules').resolve(strict=True), target_is_directory=True)
        clean = probe(work, runner)
        checked = []
        layers = set()
        for case in cases:
            key, rel, old, new, _ = case
            path = work / rel
            require(path.resolve().is_relative_to(work), 'Mutation must stay in the temporary tree')
            original = path.read_bytes()
            require(original.count(old.encode()) == 1, f'{key}: ambiguous source')
            if key in direct:
                layers.add(targeted(work, key, 'clean'))
            try:
                path.write_bytes(original.replace(old.encode(), new.encode()))
                probe(work, runner, clean, case)
                if key in direct:
                    layers.add(targeted(work, key, 'fault'))
            finally:
                path.write_bytes(original)
            require(path.read_bytes() == (src/rel).read_bytes(), f'{key}: restoration mismatch')
            probe(work, runner, clean)
            if key in direct:
                layers.add(targeted(work, key, 'restored'))
            checked.append(key)
            print(f'{key} KILLED; restored 24/24', flush=True)
        require(tuple(checked) == required, 'Incomplete mutation audit')
        require(layers == {(k, stage) for k in direct for stage in ('clean', 'fault', 'restored')},
                'Incomplete directed test coverage')
        print('6/6 Ask Vault mutations detected, both guard tests enforced, restored 24/24')


if __name__ == '__main__':
    audit(Path.cwd())
