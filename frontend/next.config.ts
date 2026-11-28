import path from "node:path";
import type { NextConfig } from "next";

const backend =
  process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000/api/v1/:path*";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.resolve(process.cwd()),
  reactStrictMode: true,
  poweredByHeader: false,
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: backend }];
  },
};

export default nextConfig;
