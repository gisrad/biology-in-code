import path from "node:path";
import type { NextConfig } from "next";

const isExport = process.env.STATIC_EXPORT === "1";

const backend =
  process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000/api/v1/:path*";

/**
 * Dual mode:
 *  - STATIC_EXPORT=1 → fully static `out/` (served by Cloudflare Workers assets; /api/v1 is handled by the Worker).
 *  - default        → standalone Node server with /api/v1 rewritten to FastAPI.
 */
const nextConfig: NextConfig = isExport
  ? {
      output: "export",
      trailingSlash: true,
      images: { unoptimized: true },
      // Terpisah dari `.next` agar build standalone dan ekspor tidak saling menimpa.
      distDir: ".next-export",
      outputFileTracingRoot: path.resolve(process.cwd()),
      reactStrictMode: true,
      poweredByHeader: false,
    }
  : {
      output: "standalone",
      outputFileTracingRoot: path.resolve(process.cwd()),
      reactStrictMode: true,
      poweredByHeader: false,
      async rewrites() {
        return [{ source: "/api/v1/:path*", destination: backend }];
      },
    };

export default nextConfig;
