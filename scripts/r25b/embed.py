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
texts=json.load(sys.stdin)
assert all(isinstance(t,str) and t for t in texts)
vectors=[]
with torch.inference_mode():
    for start in range(0,len(texts),16):
        batch=tokenizer(texts[start:start+16],padding=True,truncation=False,return_tensors='pt')
        assert batch['input_ids'].shape[1]<=128
        hidden=encoder(**batch).last_hidden_state
        mask=batch['attention_mask'].unsqueeze(-1)
        vectors.extend(torch.nn.functional.normalize((hidden*mask).sum(1)/mask.sum(1),dim=1))
sys.stdout.buffer.write(torch.stack(vectors).numpy().astype("<f4").tobytes())
