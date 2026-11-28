# Deploy ke Cloudflare Workers — `bio.transbulent.id`

Satu Worker (`bio-transbulent`) melayani tiga hal: aset statis hasil ekspor Next.js, API `/api/v1/*` di edge, dan header keamanan. Tidak ada server Python atau Node saat produksi.

## Arsitektur

```
Browser ──► Cloudflare (bio.transbulent.id)
              └─ Worker  worker/src/index.ts   (run_worker_first = true)
                   ├─ /api/v1/*   → handleApiRequest (data dibundel, tanpa jaringan)
                   │                 atau passthrough ke env.BACKEND_ORIGIN bila diisi
                   └─ lainnya     → env.ASSETS  (frontend/out)
```

- **Nol rahasia.** `wrangler.jsonc` hanya memuat `APP_VERSION` sebagai var biasa. Tidak ada token, kunci API, atau KV/D1. `BACKEND_ORIGIN` bersifat opsional dan hanya untuk mode passthrough.
- **Nol font eksternal.** Plus Jakarta Sans dan JetBrains Mono dibundel lewat `@fontsource`.
- Rute di [`worker/wrangler.jsonc`](../worker/wrangler.jsonc): `bio.transbulent.id/*` pada zona `transbulent.id`, ditambah custom domain `bio.transbulent.id`. `workers_dev` dan `preview_urls` dimatikan.
- Aset: direktori `../frontend/out`, binding `ASSETS`, `not_found_handling: "404-page"`.

## Header & CSP

Worker menambahkan header berikut pada respons HTML/statis:

```
Content-Security-Policy:
  default-src 'self';
  script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://static.cloudflareinsights.com;
  style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob: https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com;
  connect-src 'self' https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com https://api.gbif.org https://cloudflareinsights.com;
  font-src 'self' https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com;
  worker-src 'self' blob:; child-src blob:;
  frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: geolocation=(), camera=(), microphone=()
Strict-Transport-Security: max-age=31536000
```

- `font-src 'self'` memastikan tidak ada font CDN. Domain `cartocdn.com` hanya untuk peta dasar CARTO: host apex `basemaps.cartocdn.com` menyajikan `style.json`, sedangkan `*.basemaps.cartocdn.com` (mis. `tiles.basemaps.cartocdn.com`) menyajikan tile, glyph, dan sprite. Wildcard tidak mencakup host apex, sehingga keduanya ditulis eksplisit.
- `wasm-unsafe-eval` dan `worker-src blob:` dibutuhkan MapLibre GL.
- HTTP dialihkan ke HTTPS (308) hanya untuk host `bio.transbulent.id`; `localhost` dan `127.0.0.1` tidak pernah dialihkan.
- CORS API: hanya `^https://([a-z0-9-]+\.)?transbulent\.id$`, `http://localhost:3000`, `http://127.0.0.1:3000`, dan `http://127.0.0.1:8787`. Origin lain tidak menerima `Access-Control-Allow-Origin`.

## Langkah deploy (Windows PowerShell)

```powershell
# 1. Ekspor statis → frontend\out
cd frontend
npm.cmd install
npm.cmd run build:export

# 2. Uji Worker lalu dry-run
cd ..\worker
npm.cmd install
npm.cmd run typecheck
npm.cmd test
npx.cmd wrangler deploy --dry-run

# 3. Deploy (butuh `npx.cmd wrangler login` atau CLOUDFLARE_API_TOKEN di lingkungan)
npx.cmd wrangler deploy
```

`build:export` menjalankan `next build` dengan `STATIC_EXPORT=1` (`output: "export"`, `trailingSlash: true`, `images.unoptimized`, tanpa `rewrites()`), lalu memverifikasi keberadaan `out/index.html`, `out/explorer/index.html`, `out/metodologi/index.html`, `out/icon.svg`, `out/robots.txt`, dan `out/data/indonesia-basemap-fallback.geojson`.

Build tanpa `STATIC_EXPORT` (`npm.cmd run build`) tetap menghasilkan server standalone dengan rewrite `/api/v1/:path*` → `BACKEND_INTERNAL_URL`, dipakai oleh Docker dan pengembangan lokal.

Pengembangan Worker lokal: `npm.cmd run dev` di `worker/` menjalankan `wrangler dev --port 8787 --local-protocol https`, sehingga situs tersedia di `https://127.0.0.1:8787` (sertifikat self-signed; terima peringatan peramban). HTTPS dipakai karena `wrangler.jsonc` memiliki `routes`, yang membuat `wrangler dev` memakai host `bio.transbulent.id`; lewat HTTP biasa aturan pengalihan 308 ke HTTPS akan berulang tanpa akhir. Produksi tidak terpengaruh.

## Daftar periksa verifikasi

- [ ] `https://bio.transbulent.id/` dan `http://bio.transbulent.id/` (→ 308 ke HTTPS) memuat Beranda.
- [ ] `/explorer/`, `/explorer/?mode=darkspot`, `/metodologi/` memuat tanpa 404; query string terjaga.
- [ ] `GET /api/v1/health` → `status: "ok"`, `total_occurrences: 2400`, `total_taxa: 24`.
- [ ] `GET /api/v1/spatial/h3-grid?res=4|5|6` → `total_observations: 2400`.
- [ ] `POST /api/v1/sequence/match` dengan FASTA contoh mengembalikan kecocokan dengan kode `PLH-…`.
- [ ] Preflight dari `https://drought.transbulent.id` menerima `Access-Control-Allow-Origin`; dari `https://evil.example` tidak.
- [ ] Header `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options` ada pada `/`.
- [ ] DevTools: nol galat konsol, nol 404, font dimuat dari `/_next/static/media/*` (bukan Google Fonts).
- [ ] Peta menampilkan heksagon H3 dan garis Wallace/Weber/Lydekker; saat CARTO tidak terjangkau, peta dasar cadangan `/data/indonesia-basemap-fallback.geojson` tampil.
- [ ] `/robots.txt` mengizinkan pengindeksan; `/icon.svg` tersedia.
