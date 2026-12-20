import {afterEach,expect,test,vi} from "vitest";
import {PairBilling} from "./recallPairCloud";
import {postToRouterAi} from "./routerAiTransport";
import {ROUTERAI_BASE_URL} from "./constants";
vi.mock("./routerAiTransport",()=>({postToRouterAi:vi.fn()}));
const call=vi.mocked(postToRouterAi);
const s={provider:"routerai" as const,model:"deepseek/deepseek-v4-pro-0813",baseUrl:ROUTERAI_BASE_URL,apiKey:"SYNTHETIC",temperature:0,topK:1};
const controller=new AbortController();
const response=(cost:unknown)=>new Response(JSON.stringify({id:"rai-test",usage:{cost,prompt_tokens:123,completion_tokens:2},
  choices:[{finish_reason:"stop",message:{content:"D"}}]}));
afterEach(()=>{vi.unstubAllGlobals();vi.resetAllMocks();});

test("one preview, one authorization, one capped synthetic receipt and no fallback",async()=>{
  vi.stubGlobal("window",{setTimeout,clearTimeout});
  const billing=new PairBilling();
  for(const settings of [{...s,provider:"ollama" as const},{...s,baseUrl:"https://other.invalid"},{...s,apiKey:""},{...s,model:"other"}])
    expect(billing.prepare(settings,"system","pair")).toBeUndefined();
  expect(billing.prepare(s,"system","x".repeat(4000))).toBeUndefined();
  expect(billing.prepare(s,"system",s.apiKey)).toBeUndefined();
  const ticket=billing.prepare(s,"system","pair")!;
  await expect(ticket.send(controller.signal,0)).rejects.toThrow();
  expect(call).not.toHaveBeenCalled();
  call.mockImplementation(async(_url,_body,_headers,_signal,onDispatch)=>{onDispatch!();return response(0.03);});
  expect(await ticket.send(controller.signal,ticket.reserve)).toEqual({answer:"D",cost:0.03});
  await expect(ticket.send(controller.signal,ticket.reserve)).rejects.toThrow();
  expect(call).toHaveBeenCalledTimes(1);
  expect(JSON.parse(call.mock.calls[0][1])).toMatchObject({max_tokens:32,stream:false,model:s.model,
    provider:{allow_fallbacks:false,only:["baidu"]},messages:[{role:"system",content:"system"},{role:"user",content:"pair"}]});
});

test.each([undefined,-1,0.5,"0.1"])("a missing or invalid receipt locks further dispatch %s",async cost=>{
  vi.stubGlobal("window",{setTimeout,clearTimeout});
  call.mockImplementation(async(_url,_body,_headers,_signal,onDispatch)=>{onDispatch!();return response(cost);});
  const billing=new PairBilling();
  const ticket=billing.prepare(s,"system","pair")!;
  await expect(ticket.send(controller.signal,ticket.reserve)).rejects.toThrow();
  expect(billing.prepare(s,"system","other")).toBeUndefined();
});
