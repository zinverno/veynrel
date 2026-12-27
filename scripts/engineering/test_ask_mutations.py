"""R26-AV-IO-01. Run from the plugin root, offline, after installing lockfile dependencies."""
import copy
import json
import os
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path.cwd()
TOOLS = ROOT / 'scripts/engineering'
PROBE = TOOLS / 'ask-vault-probe.cjs'
audit = runpy.run_path(str(TOOLS / 'ask_mutations.py'))
cases = {row[0]: row for row in audit['cases']}

# Only intercept the local fixture. Record each injected failure out of band so
# a missing hook, a build failure or an unrelated nonzero exit cannot pass.
HOOK = r"""
const fs = require('node:fs');
if (process.argv[1]?.endsWith('ask-vault-probe.cjs')) {
  const mode = process.env.AV_FAULT;
  const source = fs.readFileSync('rag/research.ts', 'utf8');
  const consent = source.includes('if (false) throw abort();');
  const fallback = source.includes('allow_fallbacks: true');
  const send = Response.json.bind(Response);
  const receive = Response.prototype.json;
  const io = () => {
    fs.appendFileSync(process.env.AV_LOG, mode + '\n');
    return Object.assign(Error('synthetic read failure'), {code: 'EIO'});
  };
  Response.prototype.json = async function (...args) {
    const body = await receive.apply(this, args);
    if (consent && mode === 'read-price' && body?.data?.endpoints &&
        body.data.endpoints[0].pricing.prompt === undefined) throw io();
    if (consent && mode === 'read-provider' && body?.provider === 'Other') throw io();
    return body;
  };
  let quotes = 0;
  Response.json = (value, ...args) => {
    if (value?.data?.endpoints) quotes++;
    if (mode === 'stream' && fallback && value?.provider === 'Other')
      return new Response(new ReadableStream({pull(controller) {controller.error(io());}}));
    if (mode === 'factory' && fallback && value?.provider === 'Other') return Promise.reject(io());
    if (mode === 'ok' && fallback && args[0]?.status === 503) {
      const reply = send(value, ...args);
      return Object.defineProperty(reply, 'ok', {get() {throw io();}});
    }
    if (mode === 'malformed' && fallback && value?.provider === 'Other') {
      fs.appendFileSync(process.env.AV_LOG, mode + '\n');
      return new Response('{broken');
    }
    if ((mode === 'early' && consent && value?.data?.endpoints && quotes === 5) ||
        (mode === 'mixed' && consent && value?.data?.endpoints && quotes === 1) ||
        (mode === 'word' && value?.data?.endpoints && quotes === 1) ||
        (mode === 'provider' && value?.choices) ||
        (mode === 'provider-mixed' && fallback && value?.choices)) {
      fs.appendFileSync(process.env.AV_LOG, mode + '\n');
      throw Object.assign(Error(mode === 'word' ? 'synthetic EIO unrelated to decline' :
        'synthetic EIO'), {code: 'EIO'});
    }
    return send(value, ...args);
  };
}
"""


class FixtureFailures(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        hook = Path(tmp.name) / 'fixture.cjs'
        hook.write_text(HOOK)
        self.trace = Path(tmp.name) / 'events'
        self.env = {'NODE_OPTIONS': '--require=' + json.dumps(str(hook)),
                    'AV_LOG': str(self.trace), 'npm_config_offline': 'true'}

    def command(self, mode, count, key='consent'):
        proc = subprocess.run(['npm', 'run', 'audit:ask-vault'], cwd=ROOT, timeout=180,
                              env={**os.environ, **self.env, 'AV_FAULT': mode},
                              capture_output=True, text=True)
        self.assertEqual(self.trace.read_text().splitlines(), [mode] * count)
        self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
        self.assertIn('unexpected probe result', proc.stderr)
        if mode == 'malformed':
            self.assertIn('different provider without retry (mismatch', proc.stderr)
        else:
            self.assertIn('EIO', proc.stderr)
        self.assertNotIn('6/6 Ask Vault', proc.stdout)
        self.assertNotIn(key + ' KILLED', proc.stdout)

    def test_before_consent(self):
        self.command('early', 1)

    def test_real_violation_plus_unrelated_error(self):
        self.command('mixed', 1)

    def test_provider_violation_plus_mock_errors(self):
        self.command('provider-mixed', 8, 'provider')

    def test_read_error_hidden_as_price_rejection(self):
        self.command('read-price', 1)

    def test_read_error_hidden_as_uncertain_provider(self):
        self.command('read-provider', 1)

    def test_broken_reply_stream_alongside_fallback(self):
        self.command('stream', 1, 'provider')

    def test_async_response_factory_failure(self):
        self.command('factory', 1, 'provider')

    def test_http_status_read_error(self):
        self.command('ok', 1, 'provider')

    def test_malformed_provider_reply(self):
        self.command('malformed', 1, 'provider')

    def unmodified(self, mode, case, count):
        probe = audit['probe']
        clean = probe(ROOT, PROBE)
        with patch.dict(os.environ, self.env, AV_FAULT=mode):
            with self.assertRaisesRegex(ValueError, r'unexpected probe result.*EIO'):
                probe(ROOT, PROBE, clean, cases[case])
        self.assertEqual(self.trace.read_text().splitlines(), [mode] * count)

    def test_word_in_unrelated_exception(self):
        self.unmodified('word', 'consent', 1)

    def test_identical_provider_case_names_and_errors_instead_of_fault(self):
        self.unmodified('provider', 'provider', 8)


class Protocol(unittest.TestCase):
    def test_only_exact_observations_count(self):
        check = audit['check_probe']
        for key in ('consent', 'tariff', 'provider', 'headers'):
            report = audit['expected_probe'](key)
            check(json.dumps(report), '', 1, key)
            row = next(r for r in report['cases'] if r['outcome'] != 'pass')
            for field, value in [('id', 'prefix ' + row['id']), ('outcome', 'error'),
                                 ('outcome', 'pass'), ('events', ['GET']), ('extra', 0)]:
                bad = copy.deepcopy(report)
                bad['cases'][report['cases'].index(row)][field] = value
                with self.subTest(key=key, field=field, value=value), self.assertRaises(ValueError):
                    check(json.dumps(bad), '', 1, key)
            for rows in [report['cases'][:-1], report['cases'] + [row],
                         [report['cases'][1]] + report['cases'][1:]]:
                with self.assertRaises(ValueError):
                    check(json.dumps({**report, 'cases': rows}), '', 1, key)
            text = json.dumps(report)
            for data, err, rc in [(text, '', 0), (text, '', 2), (text, 'EIO', 1),
                                  (text + '\nFAIL', '', 1), ('{"cases":[],' + text[1:], '', 1),
                                  ('{}', '', 1), ('null', '', 1), (text[:-1], '', 1)]:
                with self.assertRaises(ValueError):
                    check(data, err, rc, key)
        for key in (None, 'privacy', 'cache'):
            data = json.dumps(audit['expected_probe'](key))
            check(data, '', 0, key)
            with self.assertRaises(ValueError):
                check(data, '', 1, key)

    def test_missing_direct_layer_cannot_pass(self):
        for key in ('privacy', 'cache'):
            with self.assertRaisesRegex(ValueError, 'mandatory'):
                audit['validate'](audit['cases'], {k: v for k, v in audit['direct'].items() if k != key})


if __name__ == '__main__':
    unittest.main()
