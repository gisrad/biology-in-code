// Copy prebuilt Mol* v5 viewer bundle into frontend/public/vendor/molstar (ignored from git).
import { cpSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = resolve(root, "node_modules", "molstar", "build", "viewer");
const destDir = resolve(root, "public", "vendor", "molstar");

const MAX_ASSET_BYTES = 24 * 1024 * 1024; // Cloudflare Workers Assets limit is 25 MiB per file
const files = ["molstar.js", "molstar.css"];

mkdirSync(destDir, { recursive: true });
for (const file of files) {
  const src = resolve(srcDir, file);
  if (!existsSync(src)) {
    console.error(`Missing Mol* bundle asset: ${src}`);
    process.exit(1);
  }
  const size = statSync(src).size;
  if (size > MAX_ASSET_BYTES) {
    console.error(`Asset ${file} (${size} bytes) exceeds Cloudflare 25 MiB limit!`);
    process.exit(1);
  }
  cpSync(src, resolve(destDir, file));
  console.log(`Synced ${file} (${(size / 1024 / 1024).toFixed(2)} MiB) -> public/vendor/molstar/${file}`);
}
