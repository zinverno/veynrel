import { ROUTERAI_BASE_URL } from "./constants";
import { t } from "./i18n";

export class RouterAiTransportError extends Error {
  constructor(readonly reason: "unsupported" | "destination" | "connection") {
    super(t(`@routerai.transport.${reason}`));
  }
}

/** A string upload can be replayed by the browser after the server read it.
 * A streamed Fetch body has no replay source. Reject engines that stringify it. */
export function prepareRouterAiPost(url: string, text: string, headers: Record<string, string>, signal?: AbortSignal): Request {
  if (url !== ROUTERAI_BASE_URL + "/chat/completions" && url !== ROUTERAI_BASE_URL + "/embeddings" &&
      url !== ROUTERAI_BASE_URL + "/rerank") {
    throw new RouterAiTransportError("destination");
  }
  if (typeof fetch !== "function") throw new RouterAiTransportError("unsupported");
  let duplexRead = false;
  let request: Request;
  try {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(text));
        controller.close();
      },
    });
    const options: RequestInit & { readonly duplex: "half" } = {
      method: "POST", body, signal, redirect: "error", credentials: "omit", referrerPolicy: "no-referrer",
      get duplex() { duplexRead = true; return "half" as const; },
    };
    request = new Request(url, options);
  } catch {
    throw new RouterAiTransportError("unsupported");
  }
  if (!duplexRead || !request.body || request.headers.has("content-type") || request.redirect !== "error") {
    throw new RouterAiTransportError("unsupported");
  }
  for (const [name, value] of Object.entries(headers)) request.headers.set(name, value);
  return request;
}

export async function postToRouterAi(url: string, text: string, headers: Record<string, string>, signal?: AbortSignal, onDispatch?: () => void): Promise<Response> {
  const request = prepareRouterAiPost(url, text, headers, signal);
  if (request.signal.aborted) throw new DOMException(t("API-запрос отменён."), "AbortError");
  onDispatch?.();
  return send(request);
}

export function routerAiMetadata(path:"/models/subquadratic/subq-savant-1.5/endpoints"|"/credits"|"/key"|"/models/deepseek/deepseek-v4-pro-0813/endpoints"|`/generation?id=${string}`,key:string,signal:AbortSignal) {
  const request=new Request(ROUTERAI_BASE_URL+path,{signal,redirect:"error",credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store"});
  if(!path.startsWith("/models/"))request.headers.set("Authorization","Bearer "+key);
  return send(request);
}

async function send(request:Request) {
  try {
    return await fetch(request);
  } catch (error) {
    if (request.signal.aborted) throw error;
    throw new RouterAiTransportError("connection");
  }
}
