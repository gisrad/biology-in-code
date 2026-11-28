/**
 * Cloudflare Worker Edge Gateway entrypoint for bio.transbulent.id.
 * IMPORTANT: Entrypoint exports ONLY `export default worker` at runtime
 * (plus type-only `Env`) to satisfy Cloudflare Workers runtime module validation.
 */

import { handleApiRequest } from "./api.ts";
import { applyCorsHeaders, applySecurityHeaders } from "./security.ts";

export interface Env {
  ASSETS?: Fetcher;
  BACKEND_ORIGIN?: string;
  APP_VERSION?: string;
}

const STATIC_TRAILING_SLASH_ROUTES = new Set<string>([
  "/explorer",
  "/metodologi",
]);

function withModifiedHeaders(
  response: Response,
  mutator: (headers: Headers) => void,
): Response {
  const headers = new Headers(response.headers);
  mutator(headers);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function proxyToBackendOrigin(
  request: Request,
  url: URL,
  backendOrigin: string,
): Promise<Response> {
  const upstreamBase = backendOrigin.replace(/\/+$/, "");
  const upstreamUrl = `${upstreamBase}${url.pathname}${url.search}`;
  const fwdHeaders = new Headers();
  const contentType = request.headers.get("Content-Type");
  if (contentType) fwdHeaders.set("Content-Type", contentType);
  const accept = request.headers.get("Accept");
  if (accept) fwdHeaders.set("Accept", accept);

  const init: RequestInit = {
    method: request.method,
    headers: fwdHeaders,
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = await request.arrayBuffer();
  }
  return fetch(upstreamUrl, init);
}

const worker: ExportedHandler<Env> = {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");

    // 1. Enforce HTTPS 308 redirect ONLY on production hostname
    if (url.hostname === "bio.transbulent.id" && url.protocol === "http:") {
      const httpsUrl = new URL(url.toString());
      httpsUrl.protocol = "https:";
      return Response.redirect(httpsUrl.toString(), 308);
    }

    // 2. API Routes (/api/v1/*)
    if (url.pathname.startsWith("/api/v1/")) {
      if (request.method === "OPTIONS") {
        const headers = new Headers();
        applyCorsHeaders(headers, origin);
        headers.set("X-Content-Type-Options", "nosniff");
        return new Response(null, { status: 204, headers });
      }

      const apiResponse =
        env.BACKEND_ORIGIN && env.BACKEND_ORIGIN.trim().length > 0
          ? await proxyToBackendOrigin(request, url, env.BACKEND_ORIGIN.trim())
          : await handleApiRequest(request, env);

      return withModifiedHeaders(apiResponse, (headers) => {
        applyCorsHeaders(headers, origin);
        headers.set("X-Content-Type-Options", "nosniff");
      });
    }

    // 3. Static Asset Routing (Next.js static export with trailingSlash: true)
    if (!env.ASSETS) {
      const headers = new Headers({ "Content-Type": "text/plain; charset=utf-8" });
      applySecurityHeaders(headers);
      return new Response("Static ASSETS binding is not configured.", {
        status: 404,
        headers,
      });
    }

    let assetUrl = url;
    if (STATIC_TRAILING_SLASH_ROUTES.has(url.pathname)) {
      assetUrl = new URL(url.toString());
      assetUrl.pathname = `${url.pathname}/`;
    }

    const assetRequest =
      assetUrl === url ? request : new Request(assetUrl.toString(), request);

    let assetResponse = await env.ASSETS.fetch(assetRequest);

    // Fallback /favicon.ico -> /icon.svg if missing
    if (assetResponse.status === 404 && url.pathname === "/favicon.ico") {
      const iconUrl = new URL(url.toString());
      iconUrl.pathname = "/icon.svg";
      iconUrl.search = "";
      const iconResp = await env.ASSETS.fetch(new Request(iconUrl.toString(), { method: "GET" }));
      if (iconResp.ok) {
        assetResponse = iconResp;
      }
    }

    return withModifiedHeaders(assetResponse, (headers) => {
      applySecurityHeaders(headers);
    });
  },
};

export default worker;
