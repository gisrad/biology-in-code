# BIO — Atlas Biodiversitas Indonesia

**Live:** <https://bio.transbulent.id> · **Source:** <https://github.com/gisrad/biology-in-code>

BIO menghubungkan spesies Indonesia berfoto, barkode DNA asli dari NCBI GenBank, catatan lapangan GBIF Indonesia, peta celah sampling, dan direktori laboratorium sekuensing genom. BIO adalah bagian dari rangkaian [transbulent.id](https://transbulent.id).

## Data nyata, dengan asal yang jelas

- **120 spesies** (60 Plantae, 60 Animalia) dengan foto lapangan terverifikasi dan atribusi fotografer.
- **112 barkode** dengan nomor akses NCBI GenBank asli; 8 spesies tanpa barkode ditandai kosong, bukan diisi.
- **2.871 catatan GBIF Indonesia** dengan koordinat asli dan tautan ke gbif.org. Cakupannya hanya spesies katalog, bukan seluruh GBIF.
- **Sel H3 R4/R5** dihitung murni dari catatan itu; tidak ada sel sintetis.
- **182 dataset BRIN RIN**, **17 penerbit GBIF Indonesia**, dan **17 laboratorium sekuensing** (ID, ASEAN, internasional) dipimpin Laboratorium Sekuensing Genom BRIN (ELSA BRIN).

Rincian sumber, cap waktu, dan lisensi: [`docs/DATA_PROVENANCE.md`](docs/DATA_PROVENANCE.md). Status langsung ada di `/sumber-data`.

## Modul

| Modul | Rute | Fungsi |
|---|---|---|
| Spesies | `/spesies` | Katalog berfoto, filter, pencarian langsung GBIF, dosier spesies, FASTA, sitasi |
| Peta | `/peta` | Titik GBIF, kepadatan H3 dan celah sampling, garis Wallace/Weber/Lydekker, pin lab |
| Identifikasi | `/identifikasi` | Kunci morfologi flora Nusantara dan pencocokan sekuens DNA |
| eDNA | `/edna` | Shannon, Simpson, Chao1, kelimpahan peringkat dari CSV |
| Filogeni | `/filogeni` | Pohon taksonomi Kingdom hingga spesies |
| Data RI | `/data-ri` | BRIN RIN, penerbit GBIF Indonesia, portal resmi K/L |
| Layanan Genom | `/layanan-genom` | Direktori laboratorium sekuensing |
| Sumber Data | `/sumber-data` | Provenans, status API, referensi REST v2, kueri BigQuery |

Antarmuka berbahasa Indonesia dengan sakelar ID | EN. Modul didaftarkan di [`frontend/src/lib/modules.ts`](frontend/src/lib/modules.ts); Navbar, Footer, dan Beranda membacanya. Metodologi dan rumus ada di `/metodologi`.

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

Font di-host sendiri lewat `@fontsource` (Plus Jakarta Sans, JetBrains Mono); tidak ada CDN font.

## Arsitektur

```
frontend/       Next.js 15 (App Router, ekspor statis), React 19, Tailwind v4, MapLibre GL 5, deck.gl 9, Recharts
worker/         Cloudflare Worker + D1: API /api/v1, header keamanan, aset statis; schema.sql dan seed_*.sql
backend/        FastAPI di atas backend/data/bio_v2.sqlite (paritas lokal dengan Worker)
data-pipeline/  Pengambilan data nyata (GBIF, iNaturalist, NCBI, BRIN RIN, lab) dan pembangun SQLite/D1
docs/           API_CONTRACT.md, DATA_PROVENANCE.md, DEPLOY_CLOUDFLARE.md
```

Kontrak API: [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md). Semua endpoint ada di bawah `/api/v1`.

## Pengembangan lokal (Windows PowerShell)

Prasyarat: Python 3.12+, Node.js 22+.

```powershell
# 1. Backend FastAPI (:8000), membaca backend\data\bio_v2.sqlite
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
cd backend
..\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000

# 2. Frontend Next.js (:3000), terminal lain
cd frontend
npm.cmd install
npm.cmd run dev
```

`next.config.ts` meneruskan `/api/v1/*` ke `BACKEND_INTERNAL_URL` (bawaan `http://127.0.0.1:8000/api/v1/:path*`).

Pengujian dan pemeriksaan tipe:

```powershell
.\.venv\Scripts\pytest.exe -v backend\tests
cd frontend; npx.cmd tsc --noEmit
cd ..\worker; npx.cmd tsc --noEmit; node --test test/*.test.mjs
```

## Deploy ke Cloudflare (Workers + D1)

```powershell
cd frontend; npm.cmd run build:export        # → frontend\out
cd ..\worker
npx.cmd wrangler d1 execute bio-transbulent --remote --file=schema.sql
# lalu seed_01 … seed_05 berurutan (--remote --file=...)
npx.cmd wrangler deploy
```

Panduan lengkap, CSP, dan daftar periksa: [`docs/DEPLOY_CLOUDFLARE.md`](docs/DEPLOY_CLOUDFLARE.md).

## Sitasi

```bibtex
@misc{bio_transbulent_2026,
  author       = {{transbulent.id}},
  title        = {BIO: Atlas Biodiversitas Indonesia},
  year         = {2026},
  howpublished = {\url{https://bio.transbulent.id}},
  note         = {Kode sumber: https://github.com/gisrad/biology-in-code}
}
```

APA 7: transbulent.id. (2026). *BIO: Atlas biodiversitas Indonesia* [Perangkat lunak]. https://bio.transbulent.id

Foto spesies dan laboratorium milik fotografer masing-masing dengan lisensi yang tercantum pada setiap foto.
