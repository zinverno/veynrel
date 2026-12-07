import { Platform, type RequestUrlParam } from "obsidian";
import { t } from "./i18n";

declare const require: (name: string) => unknown;

type Http = typeof import("node:http");
type Zlib = typeof import("node:zlib");
export type PrivateResponse = { status: number; text: string; headers: Record<string, string> };
export class PrivateTransportUnavailable extends Error {
  constructor() { super(t("@transport.privateUnavailable")); }
}

function desktopModule<T>(name: string): T {
  try { return require(name) as T; }
  catch { throw new PrivateTransportUnavailable(); }
}

function mobileRequest(url: URL, method: string, headers: Headers, text?: string, signal?: AbortSignal): Request {
  try {
    const init: RequestInit & { duplex?: "half" } = { method, signal, redirect: "error", credentials: "omit", referrerPolicy: "no-referrer" };
    let duplexRead = false;
    if (text !== undefined) {
      init.body = new ReadableStream<Uint8Array>({
        start(controller) { controller.enqueue(new TextEncoder().encode(text)); controller.close(); },
      });
      Object.defineProperty(init, "duplex", { get() { duplexRead = true; return "half"; } });
    }
    const request = new Request(url, init);
    // Engines that stringify a stream add text/plain. Apply the actual content type after this check.
    if (request.redirect !== "error" || (text !== undefined && (!duplexRead || !request.body || request.headers.has("content-type")))) {
      throw new PrivateTransportUnavailable();
    }
    headers.forEach((value, key) => request.headers.set(key, value));
    return request;
  } catch { throw new PrivateTransportUnavailable(); }
}

/** A single dispatch to the approved URL. The desktop path also supports HTTP/1.1 and loopback. */
export async function privateRequest(input: RequestUrlParam, signal?: AbortSignal, onDispatch?: () => void): Promise<PrivateResponse> {
  const url = new URL(input.url);
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) throw new PrivateTransportUnavailable();
  if (input.body !== undefined && typeof input.body !== "string") throw new PrivateTransportUnavailable();
  const body = input.body;
  const method = input.method ?? "GET";
  const headers = new Headers(input.headers);
  if (input.contentType && !headers.has("content-type")) headers.set("content-type", input.contentType);
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  if (!Platform.isDesktopApp) {
    const request = mobileRequest(url, method, headers, body, signal);
    if (typeof fetch !== "function") throw new PrivateTransportUnavailable();
    onDispatch?.();
    const response = await fetch(request);
    const received: Record<string, string> = {};
    response.headers.forEach((value, key) => { received[key] = value; });
    return { status: response.status, text: await response.text(), headers: received };
  }
  const http = desktopModule<Http>(url.protocol === "https:" ? "node:https" : "node:http");
  const zlib = desktopModule<Zlib>("node:zlib");
  const outgoing: Record<string, string> = {};
  headers.forEach((value, key) => { outgoing[key] = value; });
  if (body !== undefined) outgoing["content-length"] = String(new TextEncoder().encode(body).byteLength);
  const options: import("node:https").RequestOptions = { method, headers: outgoing, agent: false, signal, rejectUnauthorized: true };
  return new Promise<PrivateResponse>((resolve, reject) => {
    // Node returns redirect responses directly. A fresh socket and a single end() avoid implicit replay.
    const req = http.request(url, options, res => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        res.destroy();
        resolve({ status, headers: {}, text: "" });
        return;
      }
      const encoding = res.headers["content-encoding"]?.toLowerCase();
      const decoder = encoding === "gzip" ? zlib.createGunzip() : encoding === "deflate" ? zlib.createInflate() : encoding === "br" ? zlib.createBrotliDecompress() : undefined;
      const stream = decoder ? res.pipe(decoder) : res;
      const received: Record<string, string> = {};
      for (const [key, value] of Object.entries(res.headers)) {
        if (value !== undefined) received[key] = Array.isArray(value) ? value.join(", ") : value;
      }
      let text = "";
      stream.setEncoding("utf8");
      res.on("error", reject);
      stream.on("error", reject);
      stream.on("data", (part: string) => { text += part; });
      stream.on("end", () => resolve({ status, headers: received, text }));
    });
    req.on("error", reject);
    onDispatch?.();
    req.end(body);
  });
}
