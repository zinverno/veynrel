from math import log2
def score(ranks, graded, k=10):
    notes=list(dict.fromkeys(ranks))[:k]
    def dcg(vals):return sum((2**v-1)/log2(i+2) for i,v in enumerate(vals))
    if not graded:return {'returned_on_unanswerable':bool(notes)}
    denom=dcg(sorted(graded.values(),reverse=True)[:k])
    return {'precision5':len(set(notes[:5]) & graded.keys())/5,'recall5':len(set(notes[:5]) & graded.keys())/len(graded),'recall10':len(set(notes[:10]) & graded.keys())/len(graded),'rr10':next((1/(i+1) for i,p in enumerate(notes) if p in graded),0),'ndcg10':dcg(graded.get(n,0) for n in notes)/denom}
if __name__=='__main__':
    assert score(['b','b','a'],{'a':2,'b':1})['ndcg10']<1 and score(['a','b'],{'a':2,'b':1})['ndcg10']==1
