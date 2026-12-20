import { qualityPairs } from '../../recall/quality';
import { readFileSync } from 'node:fs';
import { createRecallCandidate } from '../../recall/domain/identity';
const signal=new AbortController().signal;
for(const line of readFileSync(0,'utf8').trim().split('\n')) {
  const {case_id,left,right}=JSON.parse(line);
  const items = [left,right].map(({question,answer},i)=>createRecallCandidate({path:'case'+i+'.md',question,answer}));
  const findings = await qualityPairs(items,signal);
  console.log(JSON.stringify({case_id,prediction:findings[0]?.kind ?? 'uncertain'}));
}
