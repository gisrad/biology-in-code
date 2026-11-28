# BIO — Atlas Keanekaragaman Hayati Nusantara

**Live:** <https://bio.transbulent.id> · **Source:** <https://github.com/gisrad/biology-in-code>

BIO mencocokkan sekuens barkode DNA, memetakan sebaran takson pada grid heksagonal H3, dan menandai wilayah Indonesia yang paling kurang disurvei. BIO adalah bagian dari rangkaian [transbulent.id](https://transbulent.id).

> **Catatan provenans.** Rilis ini memakai baseline deterministik buatan pipeline (2.400 rekaman, 24 takson), **bukan unduhan mentah GBIF**. Sekuens rujukan barkode bersifat ilustratif dan kode aksesi berawalan `PLH-` adalah placeholder, bukan catatan GenBank atau BOLD. Sel perbatasan Dark-Spot dengan `is_synthetic = true` ditambahkan untuk kalibrasi dan bukan observasi. Rincian: [`docs/DATA_PROVENANCE.md`](docs/DATA_PROVENANCE.md).

## Lima modul

| Modul | Fungsi | Rute |
|---|---|---|
| **Sekuens ke Peta** | Penyejajaran lokal Smith–Waterman terhadap pustaka rujukan; identitas, E-value, skor bit | `/` · `/explorer?mode=fasta` |
| **Explorer Takson** | Pencarian ilmiah dan lokal, filter zona/IUCN/elevasi/tahun, grid H3 R4–R6, inspektur takson, ekspor GeoJSON, sitasi APA 7 dan BibTeX | `/explorer` |
| **Dark-Spot Radar** | Skor prioritas survei $D_i = \left(1 - \frac{\ln(N_i+1)}{\ln(N_{\max}+1)}\right) \times H_{\text{env},i}$ dan β-diversitas Sunda–Wallacea–Sahul | `/explorer?mode=darkspot` |
| **Profil eDNA** | Shannon $H'$, Simpson $1-D$, Pielou $J'$, Bray-Curtis dari CSV/TSV stasiun | `/explorer?mode=edna` |
| **API Kopling** | Data hayati untuk `morpho`, `drought`, dan `wind` di transbulent.id | `/explorer?mode=coupling` · `/api/v1/coupling/*` |

Metodologi lengkap dengan rumus dan tabel asal data ada di `/metodologi`.

## Desain

Sistem desain *Premium Botanical Emerald* diturunkan dari BOARD v2 (CBT Kedokteran).

| Token | Nilai |
|---|---|
| Forest Ink / kanvas gelap | `#042419` |
| Primary Emerald (hover) | `#047857` (`#065F46`) |
| Emerald Glow / Jade Soft | `#10B981` / `#34D399` |
| Page Canvas / Pure Card | `#F6FAF8` / `#FFFFFF` |
| Hairline | `rgba(4,36,25,.14)` terang · `rgba(255,255,255,.14)` gelap |
| Badge IUCN | LC `#059669` · NT `#0D9488` · VU `#D97706` · EN `#EA580C` · CR `#E11D48` |

Tipografi di-host sendiri lewat `@fontsource` (Plus Jakarta Sans 400–700, JetBrains Mono 300–500); tidak ada CDN font. Seluruh ilustrasi adalah SVG vektor, tanpa gambar raster.

## Arsitektur

```
frontend/       Next.js 15 (App Router), React 19, Tailwind v4, MapLibre GL 5, deck.gl 9, Recharts
backend/        FastAPI + DuckDB di atas GeoParquet; Biopython untuk penyejajaran
data-pipeline/  Pembangun baseline, metrik H3 (h3 v4), dan GeoParquet
worker/         Cloudflare Worker: API di edge, header keamanan, aset statis
docs/           API_CONTRACT.md, DATA_PROVENANCE.md, DEPLOY_CLOUDFLARE.md, QA_COUNCIL_REPORT.md
```

Kontrak API tunggal ada di [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md). Semua endpoint berada di bawah `/api/v1`.

## Pengembangan lokal (Windows PowerShell)

Prasyarat: Python 3.12+, Node.js 22+.

```powershell
# 1. Backend (FastAPI :8000)
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
cd backend
..\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000

# 2. Frontend (Next.js :3000), terminal lain
cd frontend
npm.cmd install
npm.cmd run dev
```

`next.config.ts` meneruskan `/api/v1/*` ke `BACKEND_INTERNAL_URL` (bawaan `http://127.0.0.1:8000/api/v1/:path*`).

Membangun ulang data:

```powershell
.\.venv\Scripts\python.exe data-pipeline\build_geoparquet.py
```

Pengujian dan pemeriksaan tipe:

```powershell
.\.venv\Scripts\pytest.exe -v backend\tests
cd frontend; npx.cmd tsc --noEmit
```

Docker: `docker compose up --build` menjalankan `backend:8000` dan `frontend:3000`.

## Deploy ke Cloudflare Workers

```powershell
cd frontend
npm.cmd run build:export      # STATIC_EXPORT=1 → frontend/out
cd ..\worker
npx.cmd wrangler deploy
```

Panduan lengkap, CSP, dan daftar periksa verifikasi: [`docs/DEPLOY_CLOUDFLARE.md`](docs/DEPLOY_CLOUDFLARE.md).

## Sitasi

```bibtex
@misc{bio_transbulent_2026,
  author       = {{transbulent.id}},
  title        = {BIO: Atlas Keanekaragaman Hayati Nusantara},
  year         = {2026},
  howpublished = {\url{https://bio.transbulent.id}},
  note         = {Kode sumber: https://github.com/gisrad/biology-in-code}
}
```

APA 7: transbulent.id. (2026). *BIO: Atlas keanekaragaman hayati Nusantara* [Perangkat lunak]. https://bio.transbulent.id
