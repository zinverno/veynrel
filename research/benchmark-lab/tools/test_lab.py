import json, tempfile, unittest
from pathlib import Path
from lab import balance, blind, judgments, replay, verify, paired, check_rows, ROOT
from scale import summary

class Lab(unittest.TestCase):
    def test_budget(self):
        ticket=dict(assignment='A',event='reserve',amount='0.25')
        unknown=dict(assignment='A',event='unknown')
        paid=dict(assignment='A',event='receipt',amount='0.1')
        self.assertEqual(balance('1',[ticket,unknown]),dict(held='0.25',confirmed='0',unknown=1))
        self.assertEqual(balance('1',[ticket,paid])['confirmed'],'0.1')
        for limit,ledger in [('0',[ticket]),('1',[ticket,unknown,ticket]),('1',[ticket,ticket]),('1',[paid]),
                             ('1',[ticket,dict(paid,amount='0.26')]),('1',[dict(ticket,amount='NaN')])]:
            with self.assertRaises(ValueError): balance(limit,ledger)

    def test_matched(self):
        a,b={str(i):True for i in range(6)},{str(i):False for i in range(6)}
        self.assertEqual(paired(a,b)['exact_p'],.03125)
        self.assertEqual(paired(a,b)['bootstrap95'],[-1,-1])
        self.assertIsNone(paired(a,b,dict.fromkeys(a,'same'))['bootstrap95'])
        with self.assertRaises(ValueError): paired(a,{'other':True})
        with self.assertRaises(ValueError): paired(a,dict.fromkeys(a,None))
        r=dict(case_id='case',status='valid')
        for invalid in [[],[r,r],[dict(r,status='OK')],[dict(r,case_id='other')]]:
            with self.assertRaises(ValueError): check_rows([r],invalid)

    def test_blind(self):
        sample=dict(arm='participant',case_id='pine',source='public fixture',question='q',answer='a',gold='restricted')
        ballot,mapping=blind([sample],b'x'*32)
        uid=ballot[0]['case_id']
        self.assertEqual(mapping[uid],('participant','pine'))
        self.assertNotIn('participant',str(ballot))
        self.assertNotIn('restricted',str(ballot))
        votes={k:[dict(case_id=uid,useful=v)] for k,v in [('first',True),('second',False)]}
        self.assertTrue(judgments([uid],votes)[0]['disagreement'])
        self.assertEqual(judgments([uid],{'absent':[]})[0]['missing'],1)

    def test_replay(self):
        pinned=ROOT/'runs/R20/replay-v2'
        verify(pinned)
        with tempfile.TemporaryDirectory() as d:
            output=Path(d)/'replay'
            replay(pinned/'run.json',output)
            self.assertEqual((output/'SHA256SUMS').read_bytes(),(pinned/'SHA256SUMS').read_bytes())
            with self.assertRaises(FileExistsError): replay(pinned/'run.json',output)
            (output/'outcomes.jsonl').write_text('')
            with self.assertRaises(ValueError): verify(output)
            manifest=json.loads((output/'run.json').read_text())
            manifest['hashes'].clear()
            (output/'run.json').write_text(json.dumps(manifest))
            with self.assertRaises(ValueError): replay(output/'run.json',Path(d)/'altered')

    def test_missing_trials(self):
        self.assertTrue(all(not r['cold'] and not r['warm'] for r in summary([])))
