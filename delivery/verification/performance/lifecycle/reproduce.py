#!/usr/bin/env python3
"""Verify a Veynrel installation offline and optionally repeat the matched native lifecycle trial."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import statistics
import subprocess
import sys
import zipfile

ASSETS = ('main.js', 'manifest.json', 'styles.css')
HERE = Path(__file__).resolve().parent


def digest(value):
    return hashlib.sha256(value).hexdigest()


def check(message, valid):
    if not valid:
        raise ValueError(message)


def match_files(actual, expected):
    check('The set of measured files differs from the declared manifest', set(actual) == set(expected))
    for key, wanted in expected.items():
        check(f'SHA-256 mismatch for {key}', digest(actual[key]) == wanted.lower())


def runtime(source):
    if source.is_dir():
        return {name: (source / name).read_bytes() for name in ASSETS}
    with zipfile.ZipFile(source) as bundle:
        check('Expected the three regular installation files in the ZIP root', sorted(bundle.namelist()) == sorted(ASSETS))
        return {name: bundle.read(name) for name in ASSETS}


def read_manifest(file):
    rows = {}
    for entry in file.read_text().splitlines():
        if not entry.strip():
            continue
        checksum, name = entry.split(maxsplit=1)
        name = name.lstrip('*')
        check(f'Duplicate checksum for {name}', name not in rows)
        rows[name] = checksum
    return rows


def verify_run(folder, expected_sha):
    report = json.loads((folder / 'result.json').read_text())
    integrity = json.loads((folder / 'integrity.json').read_text())
    check('Native process did not finish on the supplied artifact', report.get('complete') and report['sha256'] == expected_sha)
    check('Vault changed or an external route was present', integrity['all_fixture_bytes_and_paths_unchanged'] and integrity['external_routes'] == 0)
    check('Unexpected HTTP activity', not report['httpRequests'])
    cycles = [report['cold']['firstOperations'], *report['warm']]
    check('The native process did not complete six cycles', len(cycles) == 6)
    for index, row in enumerate(cycles):
        check('Unexpected Inbox result', row['inboxSize'] == 64 and row['visible'] == 32 and row['inboxReadCalls'] == 0)
        check('Incomplete Health scan', row['health']['last']['status'] == 'completed' and row['health']['reconciled'])
        check('Recall inventory or rating changed unexpectedly', row['active'] == 32 and row['dueBefore'] == 32 - index and row['dueAfter'] == 31 - index)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--candidate', type=Path, required=True, help='Flat installation ZIP or directory containing the three runtime files')
    parser.add_argument('--expect-sha256', help='Expected SHA-256 of candidate main.js')
    parser.add_argument('--runtime-manifest', type=Path, help='Expected SHA-256 for all three runtime files, e.g. RUNTIME-SHA256SUMS')
    parser.add_argument('--run', action='store_true', help='Repeat all 10 measured native processes after verifying the inputs')
    parser.add_argument('--baseline', type=Path, help='Pinned R10 e9a4d12 ZIP or directory, required with --run')
    parser.add_argument('--out', type=Path, help='New directory for an independent measured run')
    args = parser.parse_args()
    if not args.expect_sha256 and not args.runtime_manifest:
        parser.error('Supply --expect-sha256, --runtime-manifest, or both')
    freeze = json.loads((HERE / 'freeze.json').read_text())
    candidate = runtime(args.candidate)
    if args.runtime_manifest:
        match_files(candidate, read_manifest(args.runtime_manifest))
    if args.expect_sha256:
        check('Candidate main.js SHA-256 differs from --expect-sha256', digest(candidate['main.js']) == args.expect_sha256.lower())
    check('Unexpected plugin identity', json.loads(candidate['manifest.json'])['id'] == 'ai-knowledge-hub')
    candidate_sha = {name: digest(raw) for name, raw in candidate.items()}
    recorded = candidate_sha == freeze['asset_hashes']['r11']
    with zipfile.ZipFile(HERE / 'neutral-vault.zip') as archive:
        unique = set(archive.namelist())
        check('Duplicate vault fixture entry', len(unique) == len(archive.namelist()))
        fixture = {name: archive.read(name) for name in unique}
    match_files(fixture, freeze['fixture_paths'])
    for name in ('run.py', 'code/probe.mjs', 'code/session.py'):
        check(f'Native harness checksum mismatch for {name}', digest((HERE / 'harness' / name).read_bytes()) == freeze['harness'][name])
    print(json.dumps({'candidate_assets_sha256': candidate_sha, 'matches_recorded_r11': recorded, 'fixture_files_verified': len(fixture), 'harness_verified': True}, indent=2))
    if not args.run:
        print('Verified artifact and fixture. This invocation did not start Obsidian.')
        return
    if not args.baseline or not args.out:
        parser.error('--run requires --baseline and --out')
    baseline = runtime(args.baseline)
    match_files(baseline, freeze['asset_hashes']['r10'])
    for executable in ('bwrap', 'electron43', 'xvfb-run', 'node'):
        check(f'Missing executable {executable}', shutil.which(executable) is not None)
    check('Missing native Obsidian host', Path('/usr/lib/obsidian/app.asar').is_file())
    root = args.out.resolve()
    root.mkdir(parents=True, exist_ok=False)
    for name in ('run.py', 'code/probe.mjs', 'code/session.py'):
        target = root / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(HERE / 'harness' / name, target)
    for folder, entries in [('fixture', fixture), ('r10', baseline), ('r11', candidate)]:
        for name, raw in entries.items():
            target = root / folder / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw)
    subprocess.run([sys.executable, str(root / 'run.py'), 'measurement'], check=True)
    grouped = {'r10': [], 'r11': []}
    for index, arm in enumerate(freeze['order'], 1):
        expected = freeze['asset_hashes']['r10']['main.js'] if arm == 'r10' else candidate_sha['main.js']
        grouped[arm].append(verify_run(root / 'measurement' / f'{index:02d}-{arm}', expected))
    results = []
    for metric in ('pluginReadyMs', 'inboxFirstPageMs', 'healthScanMs', 'recallInventoryMs', 'recallReviewMs'):
        for phase in (['process'] if metric == 'pluginReadyMs' else ['first', 'warm']):
            medians = {}
            for version, reports in grouped.items():
                values = []
                for report in reports:
                    if phase == 'process':
                        values.append(report['cold'][metric])
                    elif phase == 'first':
                        values.append(report['cold']['firstOperations'][metric])
                    else:
                        values.append(statistics.median(row[metric] for row in report['warm']))
                medians[version] = statistics.median(values)
            results.append({'metric': metric, 'phase': phase, **medians, 'change_percent': (medians['r11'] / medians['r10'] - 1) * 100})
    (root / 'summary.json').write_text(json.dumps({'candidate_assets_sha256':candidate_sha, 'results': results}, indent=2) + '\n')
    print(f'Verified 10 isolated native processes and 60 cycles. Results in {root}.')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, KeyError, OSError, zipfile.BadZipFile, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
