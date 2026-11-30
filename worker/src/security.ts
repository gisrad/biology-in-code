/**
 * Security, CSP, and strict CORS helpers for bio.transbulent.id Cloudflare Worker v2.0.
 * Kept in a non-entry module because Cloudflare Workers entrypoints may only
 * export handlers/classes at runtime.
 */

const ALLOWED_ORIGIN_REGEX = /^https:\/\/([a-z0-9-]+\.)?transbulent\.id$/i;
const ALLOWED_LOCAL_ORIGINS = new Set<string>([
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:8787",
  "https://127.0.0.1:8787",
]);

export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; " +
  // 'unsafe-eval' is required by prebuilt Mol* v5 MolScript/expression codegen on /struktur
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https://static.cloudflareinsights.com; " +
  "style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob: https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com https://inaturalist-open-data.s3.amazonaws.com https://static.inaturalist.org https://upload.wikimedia.org https://thumb.wikimedia.org https://miniox.brin.go.id https://alphafold.ebi.ac.uk; " +
  "connect-src 'self' data: blob: https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com https://api.gbif.org https://data.brin.go.id https://models.rcsb.org https://files.rcsb.org https://data.rcsb.org https://search.rcsb.org https://alphafold.ebi.ac.uk https://www.ebi.ac.uk https://rest.uniprot.org https://cloudflareinsights.com; " +
  "font-src 'self' https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com; " +
  "worker-src 'self' blob:; " +
  "child-src blob:; " +
  "frame-ancestors 'none'; " +
  "base-uri 'none'; " +
  "form-action 'self'; " +
  "object-src 'none'";

export function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  if (ALLOWED_LOCAL_ORIGINS.has(origin)) return true;
  return ALLOWED_ORIGIN_REGEX.test(origin);
}

export function applyCorsHeaders(headers: Headers, origin: string | null): void {
  headers.set("Vary", "Origin");
  if (isAllowedOrigin(origin) && origin) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization");
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Access-Control-Max-Age", "86400");
  } else {
    headers.delete("Access-Control-Allow-Origin");
  }
}

export function applySecurityHeaders(headers: Headers): void {
  headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "geolocation=(), camera=(), microphone=()");
  headers.set("Strict-Transport-Security", "max-age=31536000");
}
