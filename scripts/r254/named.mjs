// Research adapter. Require both named properties, then the unchanged production evidence check.
import {api} from '../r25/api.mjs';
export function readNamed(raw,material) {
  const vote=JSON.parse(raw);
  if(!vote.targets || Object.keys(vote.targets).sort().join()!=='left,right' ||
    Object.keys(vote.targets).length!==2)throw Error('targets');
  const {left,right}=vote.targets;
  if(['D','C'].includes(vote.label)&&left!==right)throw Error('target mismatch');
  return api.readAdvice(JSON.stringify({...vote,targets:[left,right]}),material);
}
