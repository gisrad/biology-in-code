// Cross-platform static export: STATIC_EXPORT=1 next build  →  frontend/out
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next");

const syncRes = spawnSync(process.execPath, [resolve(root, "scripts", "sync-molstar.mjs")], {
  cwd: root,
  stdio: "inherit",
});
if (syncRes.status !== 0) process.exit(syncRes.status ?? 1);

for (const d of ["out", ".next-export"]) {
  const p = resolve(root, d);
  if (existsSync(p)) rmSync(p, { recursive: true, force: true });
}

const res = spawnSync(process.execPath, [nextBin, "build"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, STATIC_EXPORT: "1", NEXT_TELEMETRY_DISABLED: "1" },
});

if (res.status !== 0) process.exit(res.status ?? 1);

// next.config.ts memakai distDir ".next-export" saat STATIC_EXPORT=1 (agar tidak menimpa `.next`);
// Next menulis situs statis ke sana. Salin ke `out/` yang dibaca worker/wrangler.jsonc.
const built = resolve(root, ".next-export");
if (!existsSync(resolve(built, "index.html"))) {
  console.error("Static export not found in .next-export");
  process.exit(1);
}
cpSync(built, resolve(root, "out"), { recursive: true });

const required = [
  "index.html",
  "spesies/index.html",
  "peta/index.html",
  "identifikasi/index.html",
  "edna/index.html",
  "filogeni/index.html",
  "data-ri/index.html",
  "layanan-genom/index.html",
  "sumber-data/index.html",
  "metodologi/index.html",
  "struktur/index.html",
  "vendor/molstar/molstar.js",
  "vendor/molstar/molstar.css",
  "icon.svg",
  "robots.txt",
  "data/indonesia-basemap-fallback.geojson",
  "images/labs/brin-cibinong-elsa.webp",
];
const missing = required.filter((f) => !existsSync(resolve(root, "out", f)));
if (missing.length) {
  console.error("Static export is missing:", missing.join(", "));
  process.exit(1);
}
console.log("Static export OK → frontend/out");
