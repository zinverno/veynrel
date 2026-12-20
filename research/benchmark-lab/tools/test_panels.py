import unittest, tempfile
from pathlib import Path
from make_vault import ROOT, create, rows
from score import check, generation, pair_score

class Panels(unittest.TestCase):
    def test_development(self):
        def panel(name):
            return check(*(rows(ROOT/'fixtures'/f'{name}-{part}.jsonl') for part in ('gold','inputs')))
        gold, inputs = panel('development')
        self.assertEqual(inputs.keys(), gold.keys())
        self.assertEqual(len(inputs), 48)
        self.assertEqual(sum(len(x['atoms']) for x in gold.values()),108)
        for key,row in gold.items():
            raw=inputs[key]['text'].encode('utf-16le')
            self.assertEqual(bool(row['atoms']), row['sufficient'])
            for a in row['atoms']:
                self.assertEqual(raw[a['start_utf16']*2:a['end_utf16']*2].decode('utf-16le'),a['evidence'])
        pairs, cases = panel('pair')
        self.assertEqual(cases.keys(), pairs.keys())
        self.assertEqual(len(pairs),32)
        with tempfile.TemporaryDirectory() as d:
            vault=Path(d)/'fixture'
            self.assertEqual(create(vault,0)['markdown_files'],113)
            with self.assertRaises(ValueError):
                create(vault,0)
            self.assertFalse(list(vault.rglob('*.jsonl')))
            observations=[dict(case_id=k,status='not_run') for k in inputs]
            self.assertEqual(generation(gold.values(),observations)['statuses'],{'not_run':48})
            self.assertEqual(pair_score(pairs.values(),[])['correct'],0)
