"""External baseline via the official desktop backend, not a GUI measurement."""
from importlib.metadata import version
from pathlib import Path
import sys,json,time
sys.path.insert(0,'/assets/anki-lib')
from anki.collection import Collection, ImportCsvRequest
from anki.scheduler.v3 import CardAnswer
assert version('anki')=='26.11'
root=Path('/tmp')
p=str(root/'collection.anki2')
assert not Path(p).exists()
r={'release':version('anki'),'surface':'Python backend'}
def ms(start):return round((time.perf_counter()-start)*1000,3)
start=time.perf_counter()
c=Collection(p)
r['openMs']=ms(start)
n=c.new_note(c.models.current())
n.fields[0:2]=['Which signal marks station Oriel?','Copper fern']
c.add_note(n,1)
ids=c.find_cards('Oriel')
assert len(ids)==1
card=c.get_card(ids[0])
assert 'Oriel' in card.question() and 'Copper fern' in card.answer()
r['search']=len(ids)
card.start_timer()
item,=c.sched.get_queued_cards().cards
assert item.card.id==card.id
start=time.perf_counter()
c.sched.answer_card(c.sched.build_answer(card=card,states=item.states,rating=CardAnswer.GOOD))
r['goodMs']=ms(start)
def snap():return [c.get_card(card.id).reps,c.get_card(card.id).due,c.db.scalar('select count(*) from revlog where cid=?',card.id)]
r['graded']=snap()
c.close()
c=Collection(p)
r['restart']=snap()
assert r['restart']==r['graded'] and r['graded'][::2]==[1,1]
r['undoAfterRestart']=bool(c.undo_status().undo)
c.sched.suspend_cards(ids)
assert len(c.find_cards('is:suspended'))==1
c.sched.unsuspend_cards(ids)
assert not c.find_cards('is:suspended')
n=c.get_note(card.nid)
n.fields[1]='Copper fern at dusk'
c.update_note(n)
assert snap()==r['graded'] and c.find_cards('dusk')==ids
r['schedulePreservedAfterSuspendAndEdit']=True
f=root/'three.csv'
f.write_text('Where is Cove?,North\nWhere is Rill?,East\nWhere is Vale?,West\n')
meta=c.get_csv_metadata(str(f),None)
request=ImportCsvRequest(path=str(f),metadata=meta)
c.import_csv(request)
r['csvAdded']=c.card_count()-1
c.import_csv(request)
r['csvRepeated']=c.card_count()-1-r['csvAdded']
assert r['csvAdded']==3 and not r['csvRepeated']
c.close()
print(json.dumps(r))
