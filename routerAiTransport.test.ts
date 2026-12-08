import { afterEach, expect, it, vi } from "vitest";
import { postToRouterAi } from "./routerAiTransport";
import { t } from "./i18n";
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

it.each([
  ["ru", "Текущему способу отправки запросов Veynrel требуется поддержка потоковой передачи тела запроса. Обновите Obsidian или используйте другое устройство. Запрос не отправлен.", "Не удалось получить ответ RouterAI. Проверьте соединение и совместимость транспорта Veynrel с вашей средой. Для этого транспорта нужны HTTP/2 или выше и соответствующие разрешения CORS. Перед повторной отправкой проверьте историю попытки."],
  ["en", "Veynrel's current request transport requires streamed upload support. Update Obsidian or use another device. No request was sent.", "Could not receive a RouterAI response. Check your connection and whether your environment supports Veynrel's transport. This transport requires HTTP/2 or later and appropriate CORS permissions. Check the attempt history before sending again."],
] as const)("distinguishes unsupported uploads from an unknown connection outcome in %s", (language, unsupported, connection) => {
  expect(t("@routerai.transport.unsupported", undefined, language)).toBe(unsupported);
  expect(t("@routerai.transport.connection", undefined, language)).toBe(connection);
});
