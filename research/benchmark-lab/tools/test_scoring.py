import unittest, math
from score import generation,pair_score,prediction_score,CRITERIA
class Test(unittest.TestCase):
 def test_generation(self):
  g=[{'case_id':'a','sufficient':True,'atoms':[{'atom_id':'1'}]},{'case_id':'b','sufficient':False,'atoms':[]},{'case_id':'c','sufficient':True,'atoms':[{'atom_id':'2'}]}]
  c=dict.fromkeys(CRITERIA,True);c['atom_ids']=['1']
  s=generation(g,[{'case_id':'a','status':'valid','cards':[c,c|{'nonduplicate':False}]},{'case_id':'b','status':'valid','cards':[],'explicit_no_card':True}]);self.assertEqual((s['useful_cards'],s['cards'],s['covered_atoms'],s['gold_atoms'],s['covered_sources'],s['correct_abstentions']),(1,2,1,2,1,1));self.assertEqual(s['statuses']['not_run'],1)
 def test_negative_missing(self):
  self.assertEqual(generation([{'case_id':'a','sufficient':False,'atoms':[]}],[])['correct_abstentions'],0)
 def test_pairs(self):
  s=pair_score([{'case_id':'a','label':'duplicate'},{'case_id':'b','label':'conflict'}],[{'case_id':'a','prediction':'duplicate'}]);self.assertEqual(s['accuracy'],.5);self.assertEqual(s['by_class']['conflict']['recall'],0)
 def test_predict(self):
  s=prediction_score([{'case_id':'x','user_id':'u','probability':.5,'target':1}]);self.assertAlmostEqual(s['log_loss'],math.log(2));self.assertEqual(s['brier'],.25)
 def test_duplicate(self):
  with self.assertRaises(ValueError):prediction_score([{'case_id':'x','user_id':'u','probability':.5,'target':1}]*2)
if __name__=='__main__':unittest.main()
