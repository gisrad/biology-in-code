# Deploy ke Cloudflare Workers + D1 — `bio.transbulent.id` (v2.0)

Satu Worker (`bio-transbulent`) melayani tiga hal: aset statis hasil ekspor Next.js, API `/api/v1/*` di edge (data dari Cloudflare D1), dan header keamanan. Tidak ada server Python atau Node saat produksi.

## Arsitektur

```
Browser ──► Cloudflare (bio.transbulent.id)
              └─ Worker  worker/src/index.ts   (run_worker_first = true; hanya `export default`)
                   ├─ /api/v1/*   → worker/src/routes/*.ts  → env.DB (D1 `bio-transbulent`)
                   │                 + proksi langsung ke data.brin.go.id dan api.gbif.org (cache 5 menit)
                   └─ lainnya     → env.ASSETS  (frontend/out)
```

- **Nol rahasia.** `wrangler.jsonc` hanya memuat `APP_VERSION` dan binding D1 (`DB`, `database_id` bukan rahasia). Tidak ada token atau kunci API di repositori.
- **Nol font eksternal.** Plus Jakarta Sans dan JetBrains Mono dibundel lewat `@fontsource`.
- Rute di [`worker/wrangler.jsonc`](../worker/wrangler.jsonc): `bio.transbulent.id/*` pada zona `transbulent.id`, ditambah custom domain `bio.transbulent.id`. `workers_dev` dan `preview_urls` dimatikan.
- Aset: `../frontend/out` (termasuk `images/labs/*.webp`), binding `ASSETS`, `not_found_handling: "404-page"`.
- Skema D1: [`worker/schema.sql`](../worker/schema.sql); seed berurutan `seed_01_meta_sources_labs.sql` … `seed_05_h3.sql` (masing-masing < 900 KB, tanpa `BEGIN`/`COMMIT`).

## Header & CSP

Worker menambahkan header berikut pada respons HTML/statis. Sumber kebenaran: [`worker/src/security.ts`](../worker/src/security.ts).

```
Content-Security-Policy:
  default-src 'self';
  script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://static.cloudflareinsights.com;
  style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob: https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com
          https://inaturalist-open-data.s3.amazonaws.com https://static.inaturalist.org
          https://upload.wikimedia.org https://thumb.wikimedia.org https://miniox.brin.go.id;
  connect-src 'self' https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com https://api.gbif.org https://cloudflareinsights.com;
  font-src 'self' https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com;
  worker-src 'self' blob:; child-src blob:;
  frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: geolocation=(), camera=(), microphone=()
Strict-Transport-Security: max-age=31536000
```

- `font-src 'self'` memastikan tidak ada font CDN. Peta dasar CARTO memakai host apex `basemaps.cartocdn.com` (`style.json`) dan `*.basemaps.cartocdn.com` (tile, glyph, sprite); wildcard tidak mencakup apex, sehingga keduanya ditulis eksplisit.
- Foto spesies datang dari iNaturalist dan Wikimedia (`img-src`); foto laboratorium disajikan dari `/images/labs/*.webp`.
- `wasm-unsafe-eval` dan `worker-src blob:` dibutuhkan MapLibre GL.
- HTTP dialihkan ke HTTPS (308) hanya untuk host `bio.transbulent.id`; `localhost` dan `127.0.0.1` tidak pernah dialihkan.
- CORS API: hanya `^https://([a-z0-9-]+\.)?transbulent\.id$`, `http://localhost:3000`, `http://127.0.0.1:3000`, dan `http://127.0.0.1:8787`.

## Langkah deploy (Windows PowerShell)

```powershell
# 1. Ekspor statis → frontend\out
cd frontend
npm.cmd install
npm.cmd run build:export

# 2. Worker: uji lokal dengan D1 lokal
cd ..\worker
npm.cmd install
npx.cmd wrangler d1 execute bio-transbulent --local --file=schema.sql
# ulangi untuk seed_01 … seed_05 berurutan
npm.cmd run typecheck
npm.cmd test
npx.cmd wrangler deploy --dry-run

# 3. D1 jarak jauh (sekali per rilis data), lalu deploy
#    butuh `npx.cmd wrangler login` atau CLOUDFLARE_API_TOKEN di lingkungan
npx.cmd wrangler d1 execute bio-transbulent --remote --file=schema.sql
# ulangi untuk seed_01 … seed_05 berurutan dengan --remote
npx.cmd wrangler deploy
```

`schema.sql` menjalankan `DROP TABLE`; menjalankannya pada D1 jarak jauh mengganti seluruh data. Jangan menjalankan `build:export` bersamaan dengan `next build` lain di `frontend/`.

`build:export` menjalankan `next build` dengan `STATIC_EXPORT=1` (`output: "export"`, `trailingSlash: true`, `images.unoptimized`, `distDir: .next-export`), menyalin hasilnya ke `frontend/out`, dan memverifikasi rute inti: `index.html`, `spesies/`, `peta/`, `identifikasi/`, `edna/`, `filogeni/`, `data-ri/`, `layanan-genom/`, `sumber-data/`, `metodologi/`, `icon.svg`, `robots.txt`, `data/indonesia-basemap-fallback.geojson`, dan `images/labs/brin-cibinong-elsa.webp`.

Build tanpa `STATIC_EXPORT` (`npm.cmd run build`) menghasilkan server standalone dengan rewrite `/api/v1/:path*` → `BACKEND_INTERNAL_URL` (FastAPI), dipakai pengembangan lokal.

Pengembangan Worker lokal: `npm.cmd run dev` di `worker/` menjalankan `wrangler dev --port 8787 --local-protocol https` di `https://127.0.0.1:8787` (sertifikat self-signed). HTTPS dipakai karena `wrangler.jsonc` memiliki `routes`, yang membuat `wrangler dev` memakai host `bio.transbulent.id`; lewat HTTP biasa aturan 308 akan berulang.

## Daftar periksa verifikasi

- [ ] `https://bio.transbulent.id/` memuat; `http://bio.transbulent.id/` → 308 ke HTTPS.
- [ ] `/spesies`, `/spesies?id=<slug>`, `/peta`, `/identifikasi`, `/edna`, `/filogeni`, `/data-ri`, `/layanan-genom`, `/sumber-data`, `/metodologi` memuat tanpa 404; query string terjaga.
- [ ] `/explorer` dialihkan ke `/peta`.
- [ ] `GET /api/v1/health` → `status: "ok"`, `version: "2.0.0"`, `database: "cloudflare-d1"`, hitungan sesuai `docs/DATA_PROVENANCE.md` (120 spesies, 112 berbarkode, 2.871 catatan, 182 dataset BRIN, 17 lab).
- [ ] `GET /api/v1/species?limit=3` mengembalikan foto yang termuat (tanpa gambar rusak).
- [ ] `POST /api/v1/dna/match` dengan barkode dari `GET /api/v1/species/<slug>` mengembalikan spesies itu sebagai kecocokan teratas.
- [ ] Rute v1 lama (mis. `GET /api/v1/taxon/search`) → 404 JSON.
- [ ] Preflight dari `https://drought.transbulent.id` menerima `Access-Control-Allow-Origin`; dari `https://evil.example` tidak.
- [ ] Header `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options` ada pada `/`.
- [ ] DevTools: nol galat konsol, nol pelanggaran CSP, nol 404, font dimuat dari `/_next/static/media/*`.
- [ ] `/peta` menampilkan basemap CARTO, titik GBIF, heksagon H3, dan garis biogeografi; saat CARTO tidak terjangkau, basemap cadangan `/data/indonesia-basemap-fallback.geojson` tampil.
- [ ] `/layanan-genom` menampilkan 17 foto laboratorium dari `/images/labs/*.webp`.
- [ ] `/robots.txt` mengizinkan pengindeksan; `/icon.svg` tersedia.
