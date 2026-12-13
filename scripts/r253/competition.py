from export import control,write,src,base,root
import hashlib,json
from pathlib import Path
out={}
for arm in ['candidate','true-recall','decks','obsidian-spaced-repetition','flashcard-studio','pdl-flashcard','ai-flashcard-generator','spaced-repetition-ai']:
    r=control('schedule-'+arm,'before','after','question','answer','history','restart','csv','search','postGrade','gradeControlGoneMs')
    assert r['restart']['sameNote'] and r['restart']['loaded']
    r['restart'].pop('sameFiles')
    out[arm]=r
    if arm in ['candidate','decks','obsidian-spaced-repetition','flashcard-studio']:
        r['scale']=control('scale-'+arm,'view','startMs','unchanged')
        assert r['scale']['unchanged']
    if arm in ['true-recall','flashcard-studio','pdl-flashcard']:
        r['extra']=control('stock-'+arm,'first','second','undo','again','suspended','afterUndo','afterSuspend')
out['anki']=json.loads(src('anki')[-1])
out['ux']=control('ux2-driver','actionsToGrade','unchanged')
out['local']=control('local-ui','before','preview','approved','revert')
out['moc']=control('moc-driver','checks')
assert out['ux']['unchanged'] and out['local']['preview']==out['local']['before']<out['local']['approved']==out['local']['revert']
assert out['candidate']['csv']==[{'can':True,'count':4},{'can':False,'count':4}]
assert out['candidate']['restart']['undo']['reviewed']==2
assert not any(k in json.dumps(out) for k in ('/home/','127.0.0.1:','Bearer '))
org={k:control(k,'records') for k in ('links-candidate','referenced-candidate','standalone5-candidate','links-clip-tidy')}
for prefix,fail in [('links','collision'),('referenced','links')]:
    rows=org[prefix+'-candidate']['records']
    assert len(rows)==15 and all(r['error']==fail for r in rows)
plain=org['standalone5-candidate']['records']
assert len(plain)==15 and all(r['byteEqual'] and r['moved'] and r['exactRestore'] and r['undo']==True for r in plain)
assert len(org['links-clip-tidy']['records'])==20
for k in ['standalone2-candidate','standalone3-candidate','standalone4-candidate']:
    org[k]=control(k,'records')
write('operations',org)
write('scheduling',out)
