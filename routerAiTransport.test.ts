import { afterEach, expect, it, vi } from "vitest";
import { postToRouterAi } from "./routerAiTransport";
vi.mock("obsidian", () => ({ getLanguage: () => "en" }));

const chat = "https://routerai.ru/api/v1/chat/completions";
const embeddings = "https://routerai.ru/api/v1/embeddings";
afterEach(() => vi.unstubAllGlobals());

it.each([chat, embeddings])("sends the original UTF-8 bytes with one dispatch to %s", async url => {
  const receive = vi.fn<(request: Request) => Promise<Response>>().mockResolvedValueOnce(new Response("ok"));
  const dispatch = vi.fn();
  vi.stubGlobal("fetch", receive);
  const bytes = JSON.stringify({ fixture: "Юникод" });
  await postToRouterAi(url, bytes, {"Content-Type": "application/json"}, undefined, dispatch);
  expect(dispatch).toHaveBeenCalledOnce();
  expect(receive).toHaveBeenCalledOnce();
  const request = receive.mock.calls[0][0];
  expect(request.url).toBe(url);
  expect(request.redirect).toBe("error");
  expect(request.credentials).toBe("omit");
  expect(request.body).toBeInstanceOf(ReadableStream);
  expect(await request.text()).toBe(bytes);
  await expect(request.text()).rejects.toThrow();
});

it.each([chat + "?extra", embeddings + "/redirect", "https://other.invalid/api/v1/embeddings"])("rejects an unapproved recipient before dispatch", async url => {
  const send = vi.fn(), dispatch = vi.fn();
  vi.stubGlobal("fetch", send);
  await expect(postToRouterAi(url, "{}", {}, undefined, dispatch)).rejects.toMatchObject({reason:"destination"});
  expect(dispatch).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});

it("rejects a webview that converts a stream to a string before dispatch", async () => {
  const BrowserRequest = Request;
  vi.stubGlobal("Request", class extends BrowserRequest {
    constructor(url: string, init: RequestInit) { super(url, {method:init.method, body: "[object ReadableStream]"}); }
  });
  const send = vi.fn(), dispatch = vi.fn();
  vi.stubGlobal("fetch", send);
  await expect(postToRouterAi(chat, "{}", {}, undefined, dispatch)).rejects.toMatchObject({reason:"unsupported"});
  expect(dispatch).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});

it("rejects a webview that ignores the redirect veto before dispatch", async () => {
  const BrowserRequest = Request;
  vi.stubGlobal("Request", class extends BrowserRequest {
    get redirect(): RequestRedirect { return "follow"; }
  });
  const send = vi.fn(), dispatch = vi.fn();
  vi.stubGlobal("fetch", send);
  await expect(postToRouterAi(chat, "{}", {}, undefined, dispatch)).rejects.toMatchObject({reason:"unsupported"});
  expect(dispatch).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});

it("skips a pre-aborted dispatch and never resends after a connection loss", async () => {
  const send = vi.fn().mockRejectedValueOnce(new TypeError("private diagnostic"));
  const dispatch = vi.fn();
  vi.stubGlobal("fetch", send);
  await expect(postToRouterAi(chat, "{}", {}, AbortSignal.abort(), dispatch)).rejects.toMatchObject({name:"AbortError"});
  expect(dispatch).not.toHaveBeenCalled();
  await expect(postToRouterAi(chat, "{}", {}, undefined, dispatch)).rejects.toMatchObject({reason:"connection"});
  expect(send).toHaveBeenCalledOnce();
  expect(dispatch).toHaveBeenCalledOnce();
});
