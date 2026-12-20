import {afterEach,beforeEach,expect,test,vi} from "vitest";
import {PairBilling} from "./recallPairCloud";
import type {PairAttempt} from "./recallPairLedger";
import {postToRouterAi,routerAiMetadata} from "./routerAiTransport";
import {ROUTERAI_BASE_URL} from "./constants";
import {advicePrompt} from "./recall/pairAdvice";
vi.mock("./routerAiTransport",()=>({postToRouterAi:vi.fn(),routerAiMetadata:vi.fn()}));
const call=vi.mocked(postToRouterAi),get=vi.mocked(routerAiMetadata);
const s={provider:"routerai" as const,model:"deepseek/deepseek-v4-pro-0813",baseUrl:ROUTERAI_BASE_URL,apiKey:"SYNTHETIC",temperature:0,topK:1};
const signal=new AbortController().signal;
const material=JSON.stringify([{question:"Left port?",answers:["Three"]},{question:"Port left?",answers:["Five"]}]);
const quotes=["Left port","Three","Port left","Five"];
const vote={label:"C",targets:["property","property"],choice:"fixed",goal:"same",coexist:"no",scope:"same",answers:"exclusive",quotes};
const response=(cost:unknown,content=JSON.stringify(vote))=>new Response(JSON.stringify({id:"rai-test",model:s.model,usage:{cost,prompt_tokens:123,completion_tokens:42},
  choices:[{finish_reason:"stop",message:{content}}]}),{headers:{"X-Generation-Id":"rai-test"}});
function fixture(){
  const rows=new Map<string,PairAttempt>();
  const pending=async()=>[...rows.values()].find(x=>x.pending);
  const ledger={pending,reserve:async(row:PairAttempt)=>{
    if([...rows.values()].some(x=>x.pending))throw Error();
    rows.set(row.id,{...row});
  },finish:async(row:PairAttempt)=>{rows.set(row.id,{...row});}};
  const billing=new PairBilling(ledger);
  const prepare=()=>billing.prepare(s,material)!;
  return {billing,ledger,prepare,rows};
}
function metadata(){
  return {
    key:{limit:1,limit_remaining:1,disabled:false},credits:{credits:2},
    route:{provider_name:"Baidu",country:"cn",countries:["cn"],tag:"baidu",status:0,
      context_length:8192,max_completion_tokens:512,pricing:{prompt:0.00008275,completion:0.000249},
      pricing_units:{prompt:"token",completion:"token"},variable_pricings:[] as number[],
      supported_parameters:["reasoning","response_format","max_tokens","temperature"]},
    generation:{id:"rai-test",model:s.model,provider:"baidu",has_web_search:false,total_cost:0.03,usage:{input_tokens:123,output_tokens:42}},
  };
}
let meta=metadata();
const verify=async()=>{};
beforeEach(()=>{
  vi.stubGlobal("window",{setTimeout,clearTimeout});
  meta=metadata();
  get.mockImplementation(async path=>new Response(JSON.stringify({data:path==="/key"?meta.key:path==="/credits"?meta.credits:
    path.startsWith("/generation?")?meta.generation:{id:s.model,endpoints:[meta.route]}})));
  call.mockImplementation(async(_url,_body,_headers,_signal,onDispatch)=>{onDispatch!();return response(0.03);});
});
afterEach(()=>{vi.unstubAllGlobals();vi.resetAllMocks();});

test("one preview, one authorization, one capped verified receipt and no fallback",async()=>{
  const {billing,prepare,rows}=fixture();
  for(const settings of [{...s,provider:"ollama" as const},{...s,baseUrl:"https://other.invalid"},{...s,apiKey:""},{...s,model:"other"}])
    expect(billing.prepare(settings,material)).toBeUndefined();
  expect(billing.prepare(s,"x".repeat(4000))).toBeUndefined();
  expect(billing.prepare(s,s.apiKey)).toBeUndefined();
  const ticket=prepare();
  await expect(ticket.send(signal,0,verify)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
  expect(call).not.toHaveBeenCalled();
  expect(await ticket.send(signal,ticket.reserve,verify)).toEqual({advice:{kind:"conflict",quotes},cost:0.03});
  await expect(ticket.send(signal,ticket.reserve,verify)).rejects.toThrow();
  expect(call).toHaveBeenCalledTimes(1);
  expect(JSON.parse(call.mock.calls[0][1])).toMatchObject({max_tokens:256,stream:false,model:s.model,
    provider:{allow_fallbacks:false,only:["baidu"]},messages:[{role:"system",content:advicePrompt},{role:"user",content:material}]});
  const data=JSON.stringify([...rows.values()]);
  expect(data).toContain("conflict");
  for(const x of [s.apiKey,...quotes])expect(data).not.toContain(x);
});

test.each([undefined,-1,0.5,"0.1"])("a missing or invalid receipt locks further dispatch %s",async cost=>{
  call.mockImplementation(async(_url,_body,_headers,_signal,onDispatch)=>{onDispatch!();return response(cost);});
  const {prepare,ledger}=fixture();
  await expect(prepare().send(signal,45,verify)).rejects.toThrow();
  expect(prepare()).toBeUndefined();
  const next=new PairBilling(ledger);
  await expect(next.prepare(s,material)!.send(signal,45,verify)).rejects.toThrow();
  expect(call).toHaveBeenCalledTimes(1);
  meta.generation.provider="other";
  await expect(next.reconcile(s,signal)).rejects.toThrow();
  meta.generation.provider="baidu";
  expect(await next.reconcile(s,signal)).toBe(0.03);
  expect(await ledger.pending()).toBeUndefined();
  expect(call).toHaveBeenCalledTimes(1);
});
test("preflight and source failures never dispatch",async()=>{
  for (const change of [()=>meta.key.disabled=true,()=>meta.key.limit=0,()=>meta.key.limit_remaining=.44,
    ()=>meta.credits.credits=.449,()=>meta.route.pricing.completion=.001,()=>meta.route.variable_pricings.push(1),
    ()=>meta.route.context_length=3500,()=>meta.route.country="other",()=>meta.route.supported_parameters.pop()]){
    meta=metadata();change();
    const {prepare,ledger}=fixture();
    await expect(prepare().send(signal,45,verify)).rejects.toThrow();
    expect(await ledger.pending()).toBeUndefined();
  }
  meta=metadata();
  const f=fixture();
  await expect(f.prepare().send(signal,45,async()=>{throw Error();})).rejects.toThrow();
  f.ledger.reserve=async()=>{throw Error();};
  await expect(f.prepare().send(signal,45,verify)).rejects.toThrow();
  expect(call).not.toHaveBeenCalled();
});
test("concurrent previews share the lock and transport loss survives restart without any replay",async()=>{
  call.mockImplementation(async(_url,_body,_headers,_signal,onDispatch)=>{onDispatch!();throw Error();});
  const {prepare,ledger}=fixture();
  await Promise.allSettled([prepare(),new PairBilling(ledger).prepare(s,material)!].map(t=>t.send(signal,45,verify)));
  expect((await ledger.pending())?.status).toBe("unknown");
  const next=new PairBilling(ledger);
  await expect(next.reconcile(s,signal)).rejects.toThrow();
  await expect(next.prepare(s,material)!.send(signal,45,verify)).rejects.toThrow();
  expect(call).toHaveBeenCalledTimes(1);
});
test("invalid grounds are rejected independently of a settled bill",async()=>{
  call.mockImplementation(async(_u,_b,_h,_s,onDispatch)=>{onDispatch!();return response(.03,"D");});
  const {prepare,rows}=fixture();
  expect(await prepare().send(signal,45,verify)).toEqual({cost:.03,advice:undefined});
  expect([...rows.values()][0]).toMatchObject({status:"settled",cost:.03,result:"rejected"});
});

test.each([0,72,123])("receipt counts %i cached tokens within the original total",async cached=>{
  Object.assign(meta.generation.usage,{input_tokens:123-cached,input_cached_tokens:cached});
  const {prepare,ledger}=fixture();
  expect((await prepare().send(signal,45,verify)).advice?.kind).toBe("conflict");
  expect(await ledger.pending()).toBeUndefined();
  expect(call).toHaveBeenCalledTimes(1);
});

test.each([-1,null,0.5,"1",1,3500])("cache mismatch stays pending without a second request (%s)",async cached=>{
  Object.assign(meta.generation.usage,{input_cached_tokens:cached});
  const {prepare,ledger}=fixture();
  await expect(prepare().send(signal,45,verify)).rejects.toThrow();
  expect((await ledger.pending())?.status).toBe("unknown");
  if(cached!==1)await expect(new PairBilling(ledger).reconcile(s,signal)).rejects.toThrow();
  expect(call).toHaveBeenCalledTimes(1);
});

test("distinguishes a proven rate refusal from a lost receipt and keeps the ledger locked", async () => {
  const {prepare,ledger}=fixture();
  meta.route.pricing.completion=.001;
  await expect(prepare().send(signal,45,verify)).rejects.toThrow("pair-rate-limit");
  expect(call).not.toHaveBeenCalled();
  expect(await ledger.pending()).toBeUndefined();
  meta=metadata();
  call.mockImplementation(async(_url,_body,_headers,_signal,onDispatch)=>{onDispatch!();throw Error();});
  await expect(prepare().send(signal,45,verify)).rejects.toThrow("pair-unknown");
  expect((await ledger.pending())?.status).toBe("unknown");
  expect(call).toHaveBeenCalledTimes(1);
});
