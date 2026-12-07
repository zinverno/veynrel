import { createServer, type RequestListener, type Server } from "node:http";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { privateRequest, PrivateTransportUnavailable } from "./privateRequest";

vi.unmock("./privateRequest");
const platform = vi.hoisted(() => ({ isDesktopApp: true }));
vi.mock("obsidian", () => ({ Platform: platform, getLanguage: () => "en" }));
const servers: Server[] = [];
async function listen(handler: RequestListener): Promise<string> {
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing test port");
  return `http://127.0.0.1:${address.port}`;
}
afterEach(async () => {
  platform.isDesktopApp = true;
  vi.unstubAllGlobals();
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => {
    server.closeAllConnections(); server.close(() => resolve());
  })));
});

describe("private buffered transport", () => {
  it.each([301, 302, 303, 307, 308])("returns HTTP %i with zero dispatches to Location", async status => {
    let targetRequests = 0;
    const target = await listen((_req, res) => { targetRequests++; res.end(); });
    let initialRequests = 0;
    const url = await listen((_req, res) => { initialRequests++; res.writeHead(status, { Location: target }).end(); });
    const dispatch = vi.fn();
    await expect(privateRequest({ url, method: "POST", body: "fixture", headers: { authorization: "synthetic" } }, undefined, dispatch))
      .resolves.toEqual({ status, text: "", headers: {} });
    expect([initialRequests, targetRequests, dispatch.mock.calls.length]).toEqual([1, 0, 1]);
  });
  it.each([200, 401, 429, 503])("preserves HTTP %i, headers and compressed UTF-8", async status => {
    const url = await listen((_req, res) => res.writeHead(status, { "content-encoding": "gzip", "x-test": "yes" }).end(gzipSync("Тест")));
    await expect(privateRequest({ url })).resolves.toMatchObject({ status, text: "Тест", headers: { "x-test": "yes" } });
  });
  it.each([false, true])("rejects a disconnected response without resending (partial=%s)", async partial => {
    let requests = 0;
    const url = await listen((req, res) => { requests++; req.resume(); req.on("end", () => {
      if (!partial) { res.destroy(); return; }
      res.writeHead(200, { "Content-Length": "20" }); res.write("cut", () => res.destroy());
    }); });
    await expect(privateRequest({ url, method: "POST", body: "fixture" })).rejects.toThrow();
    expect(requests).toBe(1);
  });
  it("refuses an unsafe address or an already aborted upload before dispatch", async () => {
    const dispatch = vi.fn();
    await expect(privateRequest({ url: "file:///unused" }, undefined, dispatch)).rejects.toBeInstanceOf(PrivateTransportUnavailable);
    await expect(privateRequest({ url: "http://127.0.0.1" }, AbortSignal.abort(), dispatch)).rejects.toMatchObject({ name: "AbortError" });
    expect(dispatch).not.toHaveBeenCalled();
  });
  it("sends one browser request with a single-use body and redirect rejection", async () => {
    platform.isDesktopApp = false;
    const send = vi.fn<(request: Request) => Promise<Response>>().mockResolvedValue(new Response("ok"));
    vi.stubGlobal("fetch", send);
    const dispatch = vi.fn();
    await privateRequest({ url: "https://example.test/", method: "POST", contentType: "application/json", body: "{}" }, undefined, dispatch);
    const [request] = send.mock.calls[0];
    expect(request.redirect).toBe("error"); expect(request.credentials).toBe("omit");
    expect(request.referrerPolicy).toBe("no-referrer"); expect(request.headers.get("content-type")).toBe("application/json");
    expect(await request.text()).toBe("{}"); expect(send).toHaveBeenCalledOnce(); expect(dispatch).toHaveBeenCalledOnce();
  });
  it("refuses a browser that stringifies request streams before reporting dispatch", async () => {
    platform.isDesktopApp = false;
    const send = vi.fn(); vi.stubGlobal("fetch", send);
    const Native = Request;
    vi.stubGlobal("Request", class extends Native {
      constructor(url: URL, init: RequestInit & { duplex: string }) { void init.duplex; super(url, { ...init, body: "[object ReadableStream]", method: "POST" }); }
    });
    const dispatch = vi.fn();
    await expect(privateRequest({ url: "https://example.test/", method: "POST", contentType: "application/json", body: "{}" }, undefined, dispatch)).rejects.toBeInstanceOf(PrivateTransportUnavailable);
    expect(dispatch).not.toHaveBeenCalled(); expect(send).not.toHaveBeenCalled();
  });
});
