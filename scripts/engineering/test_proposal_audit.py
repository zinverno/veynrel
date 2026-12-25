"""Regression AUDIT-CLOSE. All inputs are synthetic. No npm, Vault or network."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from checks import measure
from grade import digest, grade, read
from inputs import write
from proposal_audit import audit_passed, collect_audit
from task import task


IDS = ('B', 'D', 'E', 'F', 'H', 'CLOSE')
OK = {'command': 'npm run audit:proposals', 'exit': 0}


def log(ids=IDS):
    return '\n'.join([*(f'{k}: KILLED — demo' for k in ids),
                       f'{len(ids)}/{len(ids)} Stage 11 mutations killed; every restored test passed.'])


class AuditClose(unittest.TestCase):
    def test_explicit_task_and_order_independent_success(self):
        self.assertIn('B,D,E,F,H,CLOSE', task('test', 'loop', 'base')['checks']['AUDIT'])
        self.assertTrue(audit_passed(collect_audit(OK, log(IDS[::-1]))))

    def test_no_missing_or_duplicate_ids_even_with_matching_totals(self):
        for k in IDS:
            with self.subTest(k=k):
                self.assertFalse(audit_passed(collect_audit(OK, log([i for i in IDS if i != k]))))
                self.assertFalse(audit_passed(collect_audit(OK, log((*IDS, k)))))
        self.assertFalse(audit_passed(collect_audit(OK, log().replace('CLOSE:', 'CLOSED:'))))

    def test_no_invalid_summary_or_partial_success(self):
        for raw in (log().replace('6/6', '5/6'), log().replace('6/6', '7/7'),
                    log().replace('Stage 11', 'Recall'), log().replace('Stage 11', 'organization'),
                    log().split('6/6')[0], log()+'\n'+log().splitlines()[-1],
                    log().replace('CLOSE: KILLED', 'CLOSE: KILLEDISH'),
                    log()+'\nSURVIVED CLOSE', ''):
            with self.subTest(raw=raw):
                self.assertFalse(audit_passed(collect_audit(OK, raw)))
        for bad in (dict(exit=1), dict(exit=143), dict(exit=False), dict(exit=None),
                    dict(reason='timeout'), dict(command='npm run audit:proposals -- --recall')):
            self.assertFalse(audit_passed(collect_audit({**OK, **bad}, log())))

    def test_summary_is_final_and_ids_belong_to_this_suite(self):
        order = log().splitlines()
        early = '\n'.join(order[:-2] + [order[-1], order[-2]])
        for raw in (early, log()+'\nmore output', log((*IDS, 'AP21')), log((*IDS, 'R17-03'))):
            with self.subTest(raw=raw):
                self.assertFalse(audit_passed(collect_audit(OK, raw)))

    def test_measure_reports_actual_status(self):
        for output, info, expected in ((log(), OK, 'PASS'), (log(IDS[:-1]), OK, 'FAIL'),
                                        (log(), dict(exit=None, reason='timeout'), 'BLOCKED')):
            with self.subTest(expected=expected), tempfile.TemporaryDirectory() as d:
                root = Path(d)
                (root/'after-source/scripts/engineering').mkdir(parents=True)
                write(root/'task.json', task('test', 'loop', 'base'))
                with patch('checks.sandbox', return_value=(info.copy(), output)), \
                     patch('checks.Path.is_file', return_value=False):
                    row = measure(root, 'after', 'candidate')['results']['AUDIT']
                self.assertEqual(row['status'], expected)

    def test_grader_rechecks_both_hash_matched_reports(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            write(root/'task.json', task('test', 'loop', 'base'))

            def record(phase, ids, status):
                proof = root/(phase+'-evidence.json')
                write(proof, dict(audit=collect_audit(OK, log(ids))))
                rows = {k:dict(status='PASS', evidence=proof.name, sha256=digest(proof))
                        for k in read(root/'task.json')['checks']}
                rows['AUDIT']['status'] = status
                write(root/(phase+'.json'), dict(task_sha256=digest(root/'task.json'),
                      revision='base' if phase == 'before' else 'candidate', retries=0, results=rows))

            record('before', IDS, 'PASS')
            record('after', IDS, 'PASS')
            self.assertEqual(grade(root)['status'], 'REVIEW')
            for phase in ('before', 'after'):
                record(phase, IDS[:-1], 'PASS')
                with self.assertRaisesRegex(ValueError, 'invalid AUDIT'):
                    grade(root)
                record(phase, IDS, 'PASS')
            record('after', IDS[:-1], 'FAIL')
            self.assertEqual(grade(root)['status'], 'NO_GO')
            record('before', IDS[:-1], 'FAIL')
            record('after', IDS, 'PASS')
            self.assertEqual(grade(root)['fixed'], ['AUDIT'])
            spec = read(root/'task.json')
            spec['checks']['AUDIT'] = 'any mutation'
            write(root/'task.json', spec)
            with self.assertRaisesRegex(ValueError, 'current AUDIT'):
                grade(root)


if __name__ == '__main__':
    unittest.main()
