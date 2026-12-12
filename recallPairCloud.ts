import { isRouterAiGenerationId } from "./apiOptions";
import { routerAiClassificationFields, usesRouterAiClassificationProfile } from "./classification/routerAiProfile";
import { ROUTERAI_BASE_URL } from "./constants";
import type { LanguageModelSettingsSnapshot } from "./deep/product/languageModelSettingsPort";
import { isRecord } from "./health/domain/validation";
import { postToRouterAi } from "./routerAiTransport";

const MAX_OUTPUT = 32;
const MAX_INPUT = 4096;
const RESERVE = 45; // kopecks, including 25% margin on the dated endpoint quote
export function cloudConnection(s:LanguageModelSettingsSnapshot) {
  return usesRouterAiClassificationProfile(s) && s.baseUrl===ROUTERAI_BASE_URL && !!s.apiKey && !/\s/u.test(s.apiKey);
}

async function receipt(response:Response) {
  if (!response.ok || !response.body) throw Error();
  const stream=response.body.getReader(), decoder=new TextDecoder("utf-8",{fatal:true});
  let text="", size=0;
  try {
    for (;;) {
      const chunk=await stream.read();
      if (chunk.done)break;
      size+=chunk.value.byteLength;
      if (size>16384) throw Error();
      text+=decoder.decode(chunk.value,{stream:true});
    }
  } finally {await stream.cancel().catch(()=>undefined);}
  const data:unknown=JSON.parse(text+decoder.decode());
  if (!isRecord(data) || !isRouterAiGenerationId(data.id) || !isRecord(data.usage) ||
    !Array.isArray(data.choices) || data.choices.length!==1 || data.error)throw Error();
  const {cost,prompt_tokens:input,completion_tokens:output}=data.usage;
  const choice:unknown=data.choices[0];
  if(typeof input!=="number"||typeof output!=="number"||!Number.isSafeInteger(input)||!Number.isSafeInteger(output)||
    input<=0||input>MAX_INPUT||output<=0||output>MAX_OUTPUT||typeof cost!=="number"||!Number.isFinite(cost)||cost<0||cost>RESERVE/100||
    !isRecord(choice)||choice.finish_reason!=="stop"||!isRecord(choice.message)||typeof choice.message.content!=="string")throw Error();
  return {cost,answer:choice.message.content};
}

/** No balance is persisted. Each individual request requires new consent and an external limit.
 * A timeout or an unverified charge blocks further submissions for this owner. */
export class PairBilling {
  private reserved=false;
  prepare(s:LanguageModelSettingsSnapshot, instruction:string,material:string) {
    if (!cloudConnection(s) || this.reserved || material.includes(s.apiKey) || instruction.includes(s.apiKey))return;
    const {provider,reasoning}=routerAiClassificationFields;
    const body=JSON.stringify({model:s.model,messages:[{role:"system",content:instruction},{role:"user",content:material}],
      stream:false,temperature:0,max_tokens:MAX_OUTPUT,provider,reasoning});
    if (new TextEncoder().encode(body).length+512>MAX_INPUT) return;
    let used=false;
    const deadline=Date.now()+120000;
    return {reserve:RESERVE,send:async(signal:AbortSignal,approved:number)=>{
      if (this.reserved||used||approved!==RESERVE||signal.aborted||Date.now()>deadline)throw Error();
      used=true;
      const abort=new AbortController(), stop=()=>abort.abort();
      signal.addEventListener("abort",stop,{once:true});
      const limit=window.setTimeout(stop,45000);
      try {
        const response=await postToRouterAi(ROUTERAI_BASE_URL+"/chat/completions",body,
          {"Content-Type":"application/json","Authorization":"Bearer "+s.apiKey},abort.signal,()=>{this.reserved=true;});
        const r=await receipt(response);
        this.reserved=false;
        return r;
      } finally {window.clearTimeout(limit);signal.removeEventListener("abort",stop);}
    }};
  }
}
