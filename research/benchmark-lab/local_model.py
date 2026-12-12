"""Research alternative, CPU only. No plugin dependency. Encode each side independently of gold."""
import sys, os, json, hashlib
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1',TOKENIZERS_PARALLELISM='false')
import torch
from transformers import AutoModel, AutoTokenizer

model=Path(sys.argv[1])
assert model.name=='e8f8c211226b894fcb81acc59f3b34ba3efd5f42'
torch.set_num_threads(2)
torch.set_num_interop_threads(1)
tokenizer=AutoTokenizer.from_pretrained(model,local_files_only=True,trust_remote_code=False)
encoder=AutoModel.from_pretrained(model,local_files_only=True,trust_remote_code=False,use_safetensors=True).eval()
cases=[json.loads(line) for line in sys.stdin]
texts=[row[side][field] for row in cases for field in ('question','answer') for side in ('left','right')]
vectors=[]
with torch.inference_mode():
    for start in range(0,len(texts),16):
        batch=tokenizer(texts[start:start+16],padding=True,truncation=False,return_tensors='pt')
        assert batch['input_ids'].shape[1]<=128
        hidden=encoder(**batch).last_hidden_state
        mask=batch['attention_mask'].unsqueeze(-1)
        vectors.extend(torch.nn.functional.normalize((hidden*mask).sum(1)/mask.sum(1),dim=1))
for i,case in enumerate(cases):
    q,r,a,b=vectors[4*i:4*i+4]
    pq,pa=float(q@r),float(a@b)
    # Similarity is a retrieval signal. These labels are predictions for an offline assay only.
    if case['left']['question']==case['right']['question'] and case['left']['answer']!=case['right']['answer']:
        pred='conflict'
    elif pq>=.72 and pa>=.70:
        pred='duplicate'
    elif pq>=.50 or pa>=.65:
        pred='related'
    elif max(pq,pa)<.25:
        pred='unrelated'
    else:
        pred='uncertain'
    print(json.dumps(dict(case_id=case['case_id'],prediction=pred)))
