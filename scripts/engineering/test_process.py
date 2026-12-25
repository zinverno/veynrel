"""Offline controls. These deliberately contain no reviewer decision."""
import tempfile
import unittest
from pathlib import Path
from checks import conflict_passed, native_results
from grade import digest, grade, summarize
from inputs import sha, write
from run import next_attempt
from task import task


class Pilot(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        spec = task('control', 'loop', 'base')
        write(self.root/'task.json', spec)
        write(self.root/'observations.json', {'fixture': True, 'audit': {
            'command': 'npm run audit:proposals', 'exit': 0,
            'killed': ['B','D','E','F','H','CLOSE'],
            'restored': ['6/6 Stage 11 mutations killed; every restored test passed.']}})
        rows = {k: dict(status='PASS', evidence='observations.json', sha256=digest(self.root/'observations.json'))
                for k in spec['checks']}
        self.record = dict(task_sha256=digest(self.root/'task.json'), revision='base', results=rows)
        write(self.root/'before.json', self.record)
        self.record.update(revision='candidate', retries=0, returns=0, active_minutes=None, attempts=[])
        write(self.root/'after.json', self.record)

    def test_review_is_required_and_observations_cannot_be_counted_twice(self):
        self.assertEqual(grade(self.root)['status'], 'REVIEW')
        row, = summarize([self.root])
        self.assertIsNone(row['active_minutes']['median'])
        self.assertEqual(row['passed_without_retry_rate'], 0)
        with self.assertRaises(ValueError):
            summarize([self.root, self.root])
        (self.root/'observations.json').unlink()
        with self.assertRaises(ValueError):
            grade(self.root)

    def test_repair_budget_and_repeated_cause(self):
        self.record['results']['V2']['status'] = 'FAIL'
        write(self.root/'after.json', self.record)
        self.assertEqual(grade(self.root)['regressions'], ['V2'])
        for index in (1, 2):
            revision = 'fix' + str(index)
            fix = ('cause' + str(index), 'repair')
            attempts = next_attempt(self.root, fix, revision)
            self.record.update(revision=revision, retries=index, attempts=attempts)
            write(self.root/'after.json', self.record)
            with self.assertRaises(ValueError):
                next_attempt(self.root, fix, 'next')
        with self.assertRaises(ValueError):
            next_attempt(self.root, ('new cause','repair'), 'next')
        self.assertEqual(next_attempt(self.root, None, 'fix2'), attempts)

    def test_duplicate_write_even_with_identical_disk_hash(self):
        target = sha(b'# Plan\nnew\n')
        write_event = dict(method='process', path='Target.md', completed=True)
        step = dict(target=target, neighbor='wrong', status='APPLIED', calls=['claim','APPLIED'], writes=[write_event])
        data = dict(steps=dict(approved=step), outcome='APPLIED', approveClicks=1, disk={'Target.md':target,'Neighbor.md':'wrong'})
        self.assertTrue(native_results(data)['V2'])
        step['writes'].append(write_event)
        self.assertEqual(native_results(data), dict(V1=False, V2=False, V3=False))

    def test_conflict_requires_one_failed_process_and_keeps_external_bytes(self):
        neighbor = sha(b'# Keep\nuntouched\n')
        target = sha(b'# Plan\nexternal edit\n')
        pending = dict(status='PENDING', calls=[], writes=[], neighbor=neighbor, target=sha(b'# Plan\nold\n'))
        attempt = dict(path='Target.md', method='process', completed=False)
        steps = dict(start=pending, preview=dict(pending, diff=['  # Plan','− old','+ new','  ']),
                     external=dict(pending, target=target),
                     approved=dict(neighbor=neighbor, target=target, calls=['claim','CONFLICT'], writes=[attempt]))
        data = dict(steps=steps, outcome='CONFLICT', approveClicks=2, disk={'Target.md':target,'Neighbor.md':neighbor})
        self.assertTrue(conflict_passed(data))
        for writes in ([], [attempt, attempt], [dict(attempt, completed=True)]):
            steps['approved']['writes'] = writes
            self.assertFalse(conflict_passed(data))
        steps['approved']['writes'] = [attempt]
        data['disk']['Target.md'] = pending['target']
        self.assertFalse(conflict_passed(data))


if __name__ == '__main__':
    unittest.main()
