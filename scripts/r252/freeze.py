import os,json,hashlib,subprocess
from pathlib import Path
base=Path(os.environ['BASE'])
root=Path('research/r252')
def sha(f):return hashlib.sha256(Path(f).read_bytes()).hexdigest()
seal='e1b39b8bdad7eb7df3f948316e1c2fa482b3d43f0b4e27700405407066b677f7'
assert sha(base/'independent/seal.json')==seal
paths=['recall/pairAdvice.ts','recall/quality.ts','recall/pairs.ts','recall/transient.ts','semantic/hybrid.ts','semantic/semanticSearchService.ts','chunking/markdownChunker.ts']
paths+=['scripts/r252/'+s for s in ['prepare.py','cards.mjs','recall.mjs','chunks.mjs','ranking.mjs','metrics.py','local.py']]
assert not subprocess.check_output(['git','status','--porcelain'])
data=dict(seal=seal,build=sha('main.js'),head=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),
    files={p:sha(p) for p in paths},ret=dict(primary='BGE-M3 local GGUF CLS product markdown + BM25(1.2,.75) on leading preview + RRF(10,0.5). No remote reranking. 10 documents.',secondary='MiniLM L12 max 128, dense and hybrid both models, lexical. No learned threshold.',pools='all 48 and 12 incl judgments, seed 252',external='Miyo 0.4.5 default BGE-M3',margin=-.02),
    rec=dict(primary='Transient QA MiniLM L12 CPU 128 tokens top 8 per card either direction + single R25.1c advice, no retry',secondary='quick / adaptive / grouped-note MiniLM deep / QA and Q ablations',model='deepseek/deepseek-v4-pro-0813',route='baidu',prompt=json.loads((root/'dev-plan.json').read_bytes())['baseline'],temperature=0,reasoning=False,limit=256,n=120,precision=.95,recall=.85))
with (root/'freeze.json').open('x') as out:json.dump(data,out,indent=2)
