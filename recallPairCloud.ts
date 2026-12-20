import { isRouterAiGenerationId } from "./apiOptions";
import { routerAiClassificationFields, usesRouterAiClassificationProfile } from "./classification/routerAiProfile";
import { ROUTERAI_BASE_URL } from "./constants";
import type { LanguageModelSettingsSnapshot } from "./deep/product/languageModelSettingsPort";
import { isRecord } from "./health/domain/validation";
import { advicePrompt, readAdvice } from "./recall/pairAdvice";
import { pairLedger, type PairAttempt } from "./recallPairLedger";
import { postToRouterAi, routerAiMetadata } from "./routerAiTransport";

const MAX_OUTPUT = 256;
const MAX_INPUT = 3500;
const RESERVE = 45; // kopecks, including 25% margin. No provider-enforced per-request cap.
export function cloudConnection(s:LanguageModelSettingsSnapshot) {
  return usesRouterAiClassificationProfile(s) && s.baseUrl===ROUTERAI_BASE_URL && !!s.apiKey && !/\s/u.test(s.apiKey);
}

async function json(response:Response,limit:number) {
  if (!response.ok || !response.body) throw Error();
  const stream=response.body.getReader(), decoder=new TextDecoder("utf-8",{fatal:true});
  let text="", size=0;
  try {
    for (;;) {
      const chunk=await stream.read();
      if (chunk.done)break;
      size+=chunk.value.byteLength;
      if (size>limit) throw Error();
      text+=decoder.decode(chunk.value,{stream:true});
    }
  } finally {await stream.cancel().catch(()=>undefined);}
  const data:unknown=JSON.parse(text+decoder.decode());
  if (!isRecord(data) || data.error)throw Error();
  return data;
}

async function metadata(path:Parameters<typeof routerAiMetadata>[0],s:LanguageModelSettingsSnapshot,signal:AbortSignal) {
  const {data}=await json(await routerAiMetadata(path,s.apiKey,signal),262144);
  if(!isRecord(data))throw Error();
  return data;
}

function amount(v:unknown):v is number {
  return typeof v==="number" && Number.isFinite(v) && v>=0;
}
async function preflight(s:LanguageModelSettingsSnapshot,signal:AbortSignal) {
  const data=await metadata("/models/deepseek/deepseek-v4-pro-0813/endpoints",s,signal);
  if(data.id!==s.model || !Array.isArray(data.endpoints))throw Error();
  const routes=data.endpoints.filter((e:unknown)=>isRecord(e) && e.tag==="baidu");
  const e:unknown=routes[0];
  if(routes.length!==1 || !isRecord(e) || e.status!==0 || e.country!=="cn" || e.provider_name!=="Baidu" ||
    !Array.isArray(e.countries) || e.countries.length!==1 || e.countries[0]!=="cn" ||
    !amount(e.context_length) || e.context_length<MAX_INPUT+MAX_OUTPUT ||
    !amount(e.max_completion_tokens) || e.max_completion_tokens<MAX_OUTPUT ||
    (e.max_prompt_tokens!==undefined && (!amount(e.max_prompt_tokens) || e.max_prompt_tokens<MAX_INPUT)) ||
    !Array.isArray(e.variable_pricings) || e.variable_pricings.length ||
    !isRecord(e.pricing) || !isRecord(e.pricing_units))throw Error();
  const params=e.supported_parameters, rates=e.pricing, units=e.pricing_units;
  if(!Array.isArray(params) || !["reasoning","response_format","max_tokens","temperature"].every(k=>params.includes(k)) ||
    !Object.keys(rates).every(k=>["prompt","completion","input_cache_read"].includes(k) && units[k]==="token") ||
    !amount(rates.prompt) || !amount(rates.completion) || !rates.prompt || !rates.completion ||
    (rates.input_cache_read!==undefined && (!amount(rates.input_cache_read) || rates.input_cache_read>rates.prompt)))throw Error();
  if(Math.ceil((rates.prompt*MAX_INPUT+rates.completion*MAX_OUTPUT)*125)>RESERVE)throw Error("pair-rate-limit");
  const key=await metadata("/key",s,signal);
  if(key.disabled!==false || !amount(key.limit) || !amount(key.limit_remaining) ||
    key.limit_remaining<RESERVE/100 || key.limit_remaining>key.limit)throw Error();
  const account=await metadata("/credits",s,signal);
  if(!amount(account.credits) || account.credits<RESERVE/100)throw Error();
}

async function confirmReceipt(s:LanguageModelSettingsSnapshot,signal:AbortSignal,id:string) {
  if(!isRouterAiGenerationId(id) || id.includes(s.apiKey))throw Error();
  const gen=await metadata(`/generation?id=${id}`,s,signal);
  const u=gen.usage;
  if(gen.id!==id || gen.model!==s.model || gen.provider!=="baidu" || gen.has_web_search!==false ||
    !amount(gen.total_cost) || gen.total_cost>RESERVE/100 || !isRecord(u) ||
    !amount(u.input_tokens) || !Number.isSafeInteger(u.input_tokens) ||
    !amount(u.output_tokens) || !Number.isSafeInteger(u.output_tokens) || !u.output_tokens || u.output_tokens>MAX_OUTPUT)throw Error();
  // Baidu receipts split cache hits out of the total reported as prompt_tokens.
  const cached=u.input_cached_tokens===undefined ? 0 : u.input_cached_tokens;
  if(!amount(cached) || !Number.isSafeInteger(cached))throw Error();
  const input=u.input_tokens+cached;
  if(!input || input>MAX_INPUT)throw Error();
  return {cost:gen.total_cost,input,output:u.output_tokens};
}

export class PairBilling {
  private reserved=false;
  constructor(private readonly ledger=pairLedger) {}

  async reconcile(s:LanguageModelSettingsSnapshot,signal:AbortSignal) {
    if(!cloudConnection(s))throw Error();
    const row=await this.ledger.pending();
    if(!row || row.model!==s.model || row.provider!=="baidu" || !row.generation ||
       (row.status!=="unknown" && !(row.status==="intent" && Date.now()-row.consentAt>180000)))throw Error();
    const {cost}=await confirmReceipt(s,signal,row.generation);
    await this.ledger.finish({...row,pending:undefined,status:"settled",cost,result:"unavailable",endedAt:Date.now()});
    this.reserved=false;
    return cost;
  }

  prepare(s:LanguageModelSettingsSnapshot,material:string) {
    if (!cloudConnection(s) || this.reserved || material.includes(s.apiKey) || advicePrompt.includes(s.apiKey))return;
    const {provider,reasoning}=routerAiClassificationFields;
    const body=JSON.stringify({model:s.model,messages:[{role:"system",content:advicePrompt},{role:"user",content:material}],
      stream:false,temperature:0,max_tokens:MAX_OUTPUT,provider,reasoning,response_format:{type:"json_object"}});
    const bytes=new TextEncoder().encode(body);
    if(bytes.length+512>MAX_INPUT)return;
    const deadline=Date.now()+120000;
    let used=false;
    return {reserve:RESERVE,send:async(signal:AbortSignal,approved:number,verify:()=>Promise<void>)=>{
      if(this.reserved || used || approved!==RESERVE || signal.aborted || Date.now()>deadline)throw Error();
      used=true;
      this.reserved=true;
      const abort=new AbortController(), stop=()=>abort.abort();
      signal.addEventListener("abort",stop,{once:true});
      const limit=window.setTimeout(stop,45000);
      let row:PairAttempt|undefined, sent=false;
      try {
        if(await this.ledger.pending())throw Error();
        const digest=await crypto.subtle.digest("SHA-256",bytes);
        const consent:PairAttempt={id:crypto.randomUUID(),digest:Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join(""),
          consentAt:Date.now(),model:s.model,provider:"baidu",kopecks:approved,status:"intent",pending:"one"};
        await this.ledger.reserve(consent);
        row=consent;
        await preflight(s,abort.signal);
        await verify();
        if(abort.signal.aborted || Date.now()>deadline)throw Error();
        const response=await postToRouterAi(ROUTERAI_BASE_URL+"/chat/completions",body,
          {"Content-Type":"application/json","Authorization":"Bearer "+s.apiKey},abort.signal,()=>{sent=true;});
        const header=response.headers.get("X-Generation-Id");
        if(isRouterAiGenerationId(header) && !header.includes(s.apiKey)){
          row.generation=header;
          await this.ledger.finish(row);
        }
        const data=await json(response,16384);
        if(header!==null && data.id!==header) {
          delete row.generation;
          throw Error();
        }
        if(!isRouterAiGenerationId(data.id) || data.id.includes(s.apiKey))throw Error();
        row.generation=data.id;
        await this.ledger.finish(row);
        const bill=await confirmReceipt(s,abort.signal,data.id);
        if(!isRecord(data.usage) || data.usage.cost!==bill.cost || data.usage.prompt_tokens!==bill.input ||
          data.usage.completion_tokens!==bill.output || data.model!==s.model)throw Error();
        const choice:unknown=Array.isArray(data.choices) && data.choices.length===1 && data.choices[0];
        let advice:ReturnType<typeof readAdvice>|undefined;
        try {
          if(isRecord(choice) && choice.finish_reason==="stop" && isRecord(choice.message) && typeof choice.message.content==="string")
            advice=readAdvice(choice.message.content,material);
        } catch {
          // A malformed answer still has a verified charge. Report it to the caller.
        }
        await this.ledger.finish({...row,status:"settled",pending:undefined,cost:bill.cost,result:advice?.kind ?? "rejected",endedAt:Date.now()});
        row=undefined;
        return {cost:bill.cost,advice};
      } catch (error) {
        if(row)await this.ledger.finish({...row,status:sent?"unknown":"cancelled",pending:sent?"one":undefined,endedAt:Date.now()});
        if(sent)throw Error("pair-unknown");
        if(error instanceof Error && error.message==="pair-rate-limit")throw error;
        throw Error();
      } finally {
        this.reserved=!!row && sent;
        window.clearTimeout(limit);
        signal.removeEventListener("abort",stop);
      }
    }};
  }
}
