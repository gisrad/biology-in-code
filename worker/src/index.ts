/**
 * Cloudflare Worker v2.0 Entrypoint for bio.transbulent.id.
 * CRITICAL: Exports ONLY `export default worker` at runtime (plus type-only `Env`)
 * to satisfy Cloudflare Workers runtime module validation.
 */

import { handleDnaMatch, handleEdnaAnalyze, handlePhylogenyTree } from "./routes/analysis.ts";
import {
  handleBiogeographyTurnover,
  handleExportGeoJson,
  handleH3Summary,
  handleOccurrences,
} from "./routes/geo.ts";
import { handleHealth } from "./routes/health.ts";
import {
  handleBrinDatasets,
  handleGbifLive,
  handleIndonesiaPublishers,
} from "./routes/indonesia.ts";
import { handleGetLabDetail, handleListLabs } from "./routes/labs.ts";
import { handleGetSpeciesDetail, handleListSpecies } from "./routes/species.ts";
import {
  handleGetStructureDetail,
  handleListStructures,
  handleStructuresLive,
} from "./routes/structures.ts";
import { applyCorsHeaders, applySecurityHeaders } from "./security.ts";
import { type Env, errorResponse } from "./types.ts";

export type { Env };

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

async function routeApiRequest(
  request: Request,
  url: URL,
  env: Env,
): Promise<Response> {
  const path = url.pathname.replace(/\/+$/, "");
  const method = request.method.toUpperCase();

  // Explicitly 404 any removed v1 /api/v1/coupling/* routes
  if (path === "/api/v1/coupling" || path.startsWith("/api/v1/coupling/")) {
    return errorResponse(404, `Endpoint '${path}' tidak tersedia pada v2.0.`);
  }

  if (path === "/api/v1/health" && method === "GET") {
    return handleHealth(env);
  }
  if (path === "/api/v1/species" && method === "GET") {
    return handleListSpecies(url, env);
  }
  if (path.startsWith("/api/v1/species/") && method === "GET") {
    const slug = decodeURIComponent(path.slice("/api/v1/species/".length));
    if (slug && !slug.includes("/")) {
      return handleGetSpeciesDetail(slug, env);
    }
  }
  if (path === "/api/v1/occurrences" && method === "GET") {
    return handleOccurrences(url, env);
  }
  if (path === "/api/v1/h3/summary" && method === "GET") {
    return handleH3Summary(url, env);
  }
  if (path === "/api/v1/biogeography/turnover" && method === "GET") {
    return handleBiogeographyTurnover(env);
  }
  if (path === "/api/v1/export/species.geojson" && method === "GET") {
    return handleExportGeoJson(url, env);
  }
  if (path === "/api/v1/labs" && method === "GET") {
    return handleListLabs(url, env);
  }
  if (path.startsWith("/api/v1/labs/") && method === "GET") {
    const slug = decodeURIComponent(path.slice("/api/v1/labs/".length));
    if (slug && !slug.includes("/")) {
      return handleGetLabDetail(slug, env);
    }
  }
  if (path === "/api/v1/brin/datasets" && method === "GET") {
    return handleBrinDatasets(url, env);
  }
  if (path === "/api/v1/indonesia/publishers" && method === "GET") {
    return handleIndonesiaPublishers(env);
  }
  if (path === "/api/v1/gbif/live" && method === "GET") {
    return handleGbifLive(url);
  }
  if (path === "/api/v1/dna/match" && method === "POST") {
    return handleDnaMatch(request, env);
  }
  if (path === "/api/v1/edna/analyze" && method === "POST") {
    return handleEdnaAnalyze(request, env);
  }
  if (path === "/api/v1/phylogeny/tree" && method === "GET") {
    return handlePhylogenyTree(url, env);
  }
  if (path === "/api/v1/structures" && method === "GET") {
    return handleListStructures(url, env);
  }
  if (path === "/api/v1/structures/live" && method === "GET") {
    return handleStructuresLive(url);
  }
  if (path.startsWith("/api/v1/structures/") && method === "GET") {
    const structId = decodeURIComponent(path.slice("/api/v1/structures/".length));
    if (structId && !structId.includes("/")) {
      return handleGetStructureDetail(structId, env);
    }
  }

  return errorResponse(404, `Endpoint '${path}' tidak ditemukan.`);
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

    // 2. API Routes (/api/*)
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      if (request.method === "OPTIONS") {
        const headers = new Headers();
        applyCorsHeaders(headers, origin);
        headers.set("X-Content-Type-Options", "nosniff");
        return new Response(null, { status: 204, headers });
      }

      const apiResponse = await routeApiRequest(request, url, env);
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
    const isCleanPageRoute =
      url.pathname !== "/" &&
      !url.pathname.endsWith("/") &&
      !url.pathname.startsWith("/_next/") &&
      !url.pathname.startsWith("/images/") &&
      !url.pathname.startsWith("/data/") &&
      !/\.[a-z0-9]+$/i.test(url.pathname);

    if (isCleanPageRoute) {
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
      const iconResp = await env.ASSETS.fetch(
        new Request(iconUrl.toString(), { method: "GET" }),
      );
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
