# QA Council Report — `bio.transbulent.id`

Auditor: `verifier-council` (read-only; no source files were modified). Date: 2026-11-28.
Screenshots: `C:\Users\anggi\.gemini\antigravity\brain\8bf2bc9c-e344-43e2-a4de-b7b6f617446e\` (`01`–`07` baseline, `11`–`14` interaction; desktop 1440×900 and mobile 390×844).
Audit scripts: `...\brain\8bf2bc9c-...\scratch\{api_audit.py,data_check.py,bio_check.py,shoot.mjs}`.

## 1. Gate results

| Gate | Result | Evidence |
|---|---|---|
| `pytest -v backend/tests` | **PASS** | 21 passed, 1 warning (starlette/httpx deprecation) |
| Live API (12 endpoints + 404/422 negatives) | **PASS** | All 200 with contract-conformant fields. FASTA self-match 100.00 % / E=2.9e-125, 5% mutated copy 95.0 % → correct taxon. Dark-Spot formula recomputed on all 510 R5 cells: 0 mismatches. Invalid FASTA → 422, invalid CSV → 422, `res=9` → 422, unknown taxon → 404 |
| CORS | **PASS** | `drought.` / `morpho.transbulent.id` echoed in `ACAO`; `evil.example.com` gets none; preflight OK |
| DuckDB latency | **PASS** | Warm median 3.7–30 ms (h3-grid R5 30 ms, darkspot 29 ms, taxon 20 ms, biogeography 21 ms); cold first call < 70 ms. Only `include_live_gbif=true` search is slow (≈1.1 s, live GBIF, hybrid-labelled) |
| `tsc --noEmit` | **PASS** | exit 0 |
| `npm run build` | **PASS** | `/`, `/explorer` (237 kB first load), `/metodologi` static |
| Browser: console / network | **NEEDS_FIX (minor)** | `GET /favicon.ico` → 404 on every first page load (console error). Otherwise zero exceptions, zero failed requests. (A one-off `cdn.loom.com` font `ERR_NETWORK_CHANGED` came from a browser extension in the test profile, not app code; grep confirms no such URL in `frontend/`.) WebGL "GPU stall" messages are software-GL driver noise |
| Fonts | **PASS** | Plus Jakarta Sans 400/500/600/700 + JetBrains Mono 300/400/500 `status=loaded`, body `font-family` correct, no CDN font requests |
| Horizontal overflow | **PASS** | `scrollWidth ≤ innerWidth` on all 14 desktop/mobile captures |
| Map render | **PASS** | MapLibre + deck.gl H3 hexagons, Wallace (red) / Weber (orange dashed) / Lydekker (teal dashed), realm polygons, 3D extruded dark-spot columns all visible |

## 2. Findings (severity-ordered)

**F1 — HIGH — Fabricated-looking DNA provenance (Biology / Investor / Data).** `DATA_PROVENANCE.md` L45 states reference sequences are a 5′ primer motif + "deterministic species-specific core" (synthetic), yet the UI shows them as *"Voucher Barkode DNA — AKSESI GENBANK OQ718204 — BOLD:AAC4412"* (inspector, FASTA match cards) and `/metodologi` says *"Pustaka rujukan terkurasi (GenBank/BOLD)"*. Cross-species identity of 64 % on `rbcL` is also not realistic (real congeneric rbcL is >95 %). Needs relabelling: "Sekuens referensi ilustratif / aksesi placeholder, bukan rekaman GenBank asli" (inspector, FASTA cards, `/metodologi` row, landing `SequencePreview`).

**F2 — HIGH — Taxon/range errors in curated data (Biology).**
- `panthera-tigris-sondaica`: Javan tiger is extinct; the coordinates (lon 97.3–104.3) and note (Leuser, Kerinci, Bukit Barisan) are *Sumatran* tiger (*P. t. sumatrae*).
- `nepenthes-rajah`: occurrences at 3.46–4.02 °N, 115.6–116.0 °E = Kinabalu, **Sabah (Malaysia)**, not Indonesia; the note claims Kayan Mentarang (incorrect — species is Kinabalu/Tambuyukon endemic).
- `dendrolagus-goodfellowi`: Goodfellow's tree-kangaroo is a PNG endemic; the Indonesian Papua occurrences/note (Jayawijaya, Lorentz, Foja) look wrong (verify; likely another *Dendrolagus* sp.).

**F3 — MED — Observation totals inconsistent (Data / SWE).** Sidebar: "24 taksa · **2.400** observasi"; map HUD: "**2.460** obs"; H3 totals R4/R5/R6 = 2.415 / 2.460 / 2.501 vs 2.400 real rows. Cause: synthesized dark-spot cells carry `observation_count` 1–2 (R5: 220 cells, R6: 883) and are summed. Fix: sum only real occurrences in `total_observations` or add `is_synthetic` and exclude it from HUD totals.

**F4 — MED — Dark-Spot radar disclosure (Biology / Data).** All top-ranked cells have `N=0`; they are synthesized frontier cells (documented in `DATA_PROVENANCE.md`) but the UI chip says only "BASIS KURASI GEOPARQUET" and the `/metodologi` provenance row says "Diturunkan dari okurensi per sel H3". Add "sel perbatasan sintetis (kalibrasi)" label in the radar panel and `/metodologi`.

**F5 — MED — Default map viewport (UI/UX, Masyarakat Umum).** At 1440×900 (and 390×844) the initial view crops Papua/Sahul — where #2–#6 priority cells live — and on mobile also Sumatra. Use `fitBounds` for Nusantara (≈ 94–142 °E, −11–6 °N) or a lower initial zoom on narrow screens.

**F6 — LOW — Redundant UI (UI/UX, ASEAN Manager).** Navbar CTA "Buka Explorer" remains on `/explorer`; "Takson / Sekuens FASTA" sub-toggle duplicates the top mode tabs (Takson/FASTA); Navbar "Dark-Spot"/"eDNA" never show an active state while in those modes (`isActive` returns false for `?` hrefs).

**F7 — LOW — Clipping.** Inspector KPI "Status" shows "Hampir Teran…" (truncated) on desktop and mobile; Dark-Spot priority names truncated ("Pegunungan Sudirman–Lorentz Utara, P…").

**F8 — LOW — Favicon 404** (see gate table). Add `src/app/icon.svg` or `favicon.ico`.

**F9 — LOW — H3 R5 default render reads as specks** rather than hexagons at the initial zoom (hexes are legible only when zoomed or at R4). Consider defaulting to R4 or scaling hex stroke/size.

**F10 — LOW (verify on real GPU) —** Pill "Menyiapkan kanvas peta…" remained visible > 4 s after FASTA/eDNA fly-to and in 3D mode under software GL; confirm it clears on `idle`.

**F11 — INFO —** `next start` warns that `output: standalone` should use `node .next/standalone/server.js`; Docker path unaffected. `taxon/search` with live GBIF ≈ 1.1 s (acceptable, labelled `hybrid_live_curated`).

## 3. Persona scorecard

| # | Persona | Verdict | Evidence |
|---|---|---|---|
| 1 | Google Senior SWE | **PASS** (with F8/F11 nits) | 21/21 pytest, tsc clean, build OK, parameterized DuckDB SQL, strict Pydantic, CORS regex correct, 422/404 handling, latencies ≪ 100 ms |
| 2 | Google Senior UI/UX | **NEEDS_FIX** | Premium Emerald (`#042419`/`#047857`) consistent, fonts self-hosted, no overflow, excellent 3D radar + plates; F5 viewport crop, F6 redundancy, F7 clipping, F9 |
| 3 | Google Regional ASEAN-Indo Manager | **NEEDS_FIX** | Clean Indonesian copy and Wallace/Weber/Lydekker framing are strong; F2 (Malaysian locality in an "Indonesia" atlas, wrong tiger subspecies) and F6 would embarrass in front of local stakeholders |
| 4 | High-Profile Investor | **NEEDS_FIX** | Polished, live-API-backed demo with transparent provenance pills; F1 (invented accessions shown as GenBank/BOLD) and F3 (2.400 vs 2.460) are credibility/diligence risks |
| 5 | Senior Researcher in Biology | **NEEDS_FIX** | Elevation bands and most ranges plausible (Komodo, Tapanuli orangutan, Sulawesi fauna correct); F1, F2, F4 block scientific use |
| 6 | Senior Data Analyst Google | **NEEDS_FIX** | Dark-Spot formula verified exactly on 510 cells, β/Jaccard algebra consistent with `/metodologi`, eDNA indices computed; F3 count inconsistency and F4 synthetic cells unflagged in API/UI |
| 7 | Masyarakat Umum | **PASS** (F5/F7 advisory) | Landing page is clear and attractive, FASTA sample → one-click match → "Proyeksikan ke Peta" works, mobile drawer is usable with no overflow; map crop on first load is the only confusion |

## 4. Verdict

**CONDITIONAL PASS — engineering gates fully green; 4 of 7 personas NEEDS_FIX on content honesty and polish (F1–F4 are the release blockers; F5–F10 recommended).** Temporary uvicorn (:8000), `next start` (:3000), and headless Edge were all terminated.
</Content>

---

# Round 2 — Re-verification after approved fixes (F1–F10)

Run 2026-11-28 07:48–07:53 against builders' fixes (#19–#22). Round-1 screenshots archived in `...\scratch\v1\`; round-2 screenshots are the fresh `01`–`07`, `11`–`14` PNGs in the brain folder.

## R2 gates

| Gate | Result | Evidence |
|---|---|---|
| pytest | **PASS** | 22 passed (incl. new `is_synthetic`, taxon slug, `total_observations == 2400` tests) |
| `tsc --noEmit` / `npm run build` | **PASS** | exit 0 / 0; build now lists `/icon.svg` |
| Live API (all endpoints, CORS, latency) | **PASS** | 0 failed checks. Warm medians 16–32 ms |
| F3 totals | **FIXED** | `/spatial/h3-grid` `total_observations` = **2400** at R4/R5/R6 (cells 198/509/1246); parquet `SUM(observation_count)` = 2400 at all 3 resolutions; HUD and sidebar both show "2.400" |
| F4 synthetic flag | **FIXED** | `is_synthetic` exposed on h3-grid and darkspot cells; 102 synthetic R5 cells all with `observation_count = 0`; top-ranked cell `is_synthetic=true`; UI shows "Sel perbatasan sintetis (N=0)" badge per leaderboard item, radar note, and HUD chip "Termasuk sel perbatasan sintetis"; `/metodologi` has an explicit callout + table row |
| F2 taxa | **FIXED** | `panthera-tigris-sumatrae` (CR, lon 97.3–104.3, Sumatra), `nepenthes-bicalcarata` (VU, 2.89 °N max / 112–116.3 °E, Kalimantan, 0–665 m), `dendrolagus-mbaiso` (EN, −4.28…−3.9, 136.7–138.8 °E, 2558–4034 m) all 200; old slugs 404; Round-1 locality problems gone |
| F1 provenance | **FIXED** | Inspector: "Referensi Barkode Ilustratif", "Kode/BIN Placeholder", "bukan rekaman terverifikasi GenBank/BOLD"; FASTA panel banner + "Kode Placeholder"; landing + `/metodologi` relabelled "ilustratif … placeholder" |
| F8 favicon | **FIXED** | `/favicon.ico` 404 gone; console clean on all 28 captures (only software-GL "GPU stall" driver warnings) |
| F5 default viewport | **FIXED (desktop) / PARTIAL (mobile)** | Desktop fitBounds now shows all of Sumatra → Papua. At 390 px the western tip of Sumatra and eastern Papua are still clipped by ~10–20 px (zoom is slightly too high for narrow screens) |
| F6 redundancy | **FIXED (minor nit)** | Duplicate Takson/FASTA sub-toggle removed; Dark-Spot/eDNA nav now highlights in-mode. Nit: on `/explorer` the replaced CTA is "Metodologi", which duplicates the nav link of the same name |
| F7 clipping | **FIXED** | Inspector shows full "NT Hampir Terancam" on dedicated row (desktop + mobile); priority names wrap on 2 lines |
| F9 hex legibility | **FIXED** | Default R4 with stroke/coverage: hexagons clearly visible at national zoom |
| F10 loading pill | **FIXED** | "Menyiapkan kanvas peta…" no longer visible in any capture, including FASTA fly-to and 3D |
| Overflow / fonts | **PASS** | `scrollWidth ≤ innerWidth` on all 28 captures; Plus Jakarta Sans + JetBrains Mono loaded |
| Cleanup | **DONE** | uvicorn :8000, `next start` :3000, headless Edge terminated |

## R2 residual items (all LOW, non-blocking)
- R2-1: Mobile (390 px) initial `fitBounds` still clips ~10–20 px at Sumatra W / Papua E edges.
- R2-2: Explorer navbar CTA "Metodologi" duplicates the adjacent nav link.
- R2-3: Placeholder accession strings (e.g. `OQ718204`) still *look* like GenBank IDs; they are now clearly labelled placeholder everywhere visible — consider a `PLH-` prefix in a future data refresh.

## R2 persona scorecard

| # | Persona | Verdict | Evidence |
|---|---|---|---|
| 1 | Google Senior SWE | **PASS** | 22/22 pytest, tsc + build clean, console clean, favicon fixed, latencies 16–32 ms |
| 2 | Google Senior UI/UX | **PASS** | Emerald BOARD fidelity, no overflow/clipping, hexes legible, redundancies removed; R2-1/R2-2 are nits |
| 3 | Google Regional ASEAN-Indo Manager | **PASS** | All curated taxa now within Indonesia; correct subspecies; Indonesian copy clean; Wallace/Weber/Lydekker framing intact |
| 4 | High-Profile Investor | **PASS** | Counts consistent (2.400 everywhere), honest placeholder/synthetic labelling, live-API-backed demo with provenance pills |
| 5 | Senior Researcher in Biology | **PASS** | Ranges/elevations plausible for all 24 taxa; synthetic frontier cells disclosed; barcodes labelled illustrative (not usable as real references, as stated) |
| 6 | Senior Data Analyst Google | **PASS** | `SUM(N)=2400` at R4/R5/R6, `is_synthetic` in schema, Dark-Spot formula verified, β/Jaccard algebra consistent with `/metodologi` |
| 7 | Masyarakat Umum | **PASS** | Whole archipelago visible on load, one-click FASTA → map flow works, mobile drawer usable |

## Final verdict (Round 2)

**PASS — 7/7 personas.** All round-1 blockers (F1–F4) and recommendations (F5–F10) are fixed and re-verified with evidence; three LOW nits remain (R2-1 to R2-3).
</Content>

---

# Round 3 — Re-verification of residual nits (R2-1, R2-2, R2-3)

Run 2026-11-28 08:34–08:40. Round-2 screenshots archived in `...\scratch\v2\`; round-3 captures are the current `01`, `02`, `03`, `07`, `11`, `12` PNGs (desktop + mobile) in the brain folder.

| Item | Result | Evidence |
|---|---|---|
| pytest | **PASS** | 22 passed |
| `tsc --noEmit` / `npm run build` | **PASS** | exit 0 / 0 |
| R2-3 `PLH-` placeholders | **FIXED** | `/taxon/shorea-leprosula` → `PLH-OQ718204` / `PLH-BOLD:AAC4412`; `/taxon/search` all 24 taxa carry `PLH-` + `PLH-BOLD:`; `/sequence/match` matches carry the same; UI shows them in landing `SequencePreview`, inspector drawer, and FASTA cards ("Kode Placeholder: PLH-OQ718…") |
| Data integrity unchanged | **PASS** | `total_observations` = 2400 at R4/R5/R6 (cells 198/509/1246); 102 synthetic R5 cells all N=0; 3 corrected taxa return 200 |
| API / CORS / latency | **PASS** | 0 failed checks; warm medians 16–32 ms; CORS echo for `*.transbulent.id`, none for `evil.example.com` |
| R2-1 mobile `fitBounds` | **FIXED** | 390×844: Sumatra's west edge (x≈12) through Papua's east edge (x≈378) fully inside viewport, all three lines visible; desktop still fits the whole archipelago |
| R2-2 navbar CTA | **FIXED** | On `/explorer` the CTA reads "Coupling API"; no duplicate "Metodologi" |
| Console / network | **PASS** | 0 errors (only software-GL "GPU stall" driver warnings); no favicon 404 |
| Overflow | **PASS** | `scrollWidth ≤ innerWidth` on all 12 captures |
| Cleanup | **DONE** | My temporary uvicorn (:8001), `next start` (:3000), headless Edge terminated; :3000/:8001/:9333 free. A coordinator-owned uvicorn on :8000 started before the data regeneration was serving stale (non-`PLH-`) data, so I verified against my own fresh instance on :8001 (frontend rebuilt against it with `BACKEND_INTERNAL_URL`), then rebuilt the default `.next` (backend :8000) afterwards |

**Heads-up:** any uvicorn started before the `PLH-` regeneration (08:33) must be restarted — DuckDB/taxa data is loaded at startup.

## Final verdict (Round 3)

**PASS — 7/7 personas, zero open findings.** All round-1 blockers and round-2 residuals are closed and verified with evidence.
</Content>

---

# Round 4 — Cloudflare Worker Edge parity, CSP and dry-run QA

Run 2026-11-28 08:52–09:08 (two passes; fixes landed between them). Screenshots: `...\brain\8bf2bc9c-...\r4\` (pass 2, current) and `r4\v1\` (pass 1, CSP-blocked basemap). Scripts: `scratch\{edge_audit_final.py,shoot_r4.mjs,steps_r4.json}`.

## Findings raised and resolved

| ID | Severity | Finding | Resolution (verified) |
|---|---|---|---|
| R4-1 | **BLOCKER** | `wrangler dev` could not start: `Incorrect type for map entry 'CONTENT_SECURITY_POLICY'`. The entry module `worker/src/index.ts` exported runtime helpers besides `default`. `wrangler deploy --dry-run` and the node tests missed it (tests imported the module directly) | Helpers moved to `worker/src/security.ts`; `index.ts` exports only `default`; new test asserts `Object.keys(module)` = `["default"]`. Worker starts; 12/12 tests |
| R4-2 | **HIGH** | CSP `connect-src https://*.basemaps.cartocdn.com` does not match the apex `basemaps.cartocdn.com`, so `positron-gl-style/style.json` was blocked on every explorer page (10 of 12 captures); basemap fell back to offline polygons | Apex host added to `img-src`/`connect-src`/`font-src`; test asserts both hosts. Re-run: **0 CSP violations on all 12 captures; live CARTO Positron renders** |
| R4-3 | **MED** | `npm run dev` (`wrangler dev --port 8787`) looped on HTTPS 308 because `routes` makes the dev request host `bio.transbulent.id` over http | `dev` script now `--local-protocol https`; documented in `docs/DEPLOY_CLOUDFLARE.md`. Verified at `https://127.0.0.1:8787` |

## Round 4 gates

| Gate | Result | Evidence |
|---|---|---|
| pytest | **PASS** | 22 passed |
| Worker `tsc --noEmit` / `node --test` | **PASS** | exit 0 / 12 of 12 |
| Frontend `tsc` / `build:export` | **PASS** | exit 0 / exit 0, 108 files in `frontend/out` (one earlier attempt failed only because another agent's `next build` clobbered `.next`; the retry passed with nothing else building, and exports now use a separate `.next-export` dir) |
| `wrangler deploy --dry-run` | **PASS** | exit 0; 124 asset files; Total Upload **492.68 KiB / gzip 132.60 KiB** |
| Edge API parity (`npm run dev`, 12 endpoints) | **PASS** | 41 checks pass. `total_observations` = 2400 at R4/R5/R6; `PLH-` / `PLH-BOLD:` on detail, search (24/24) and match; 3 corrected taxa 200, 3 old slugs 404; self-match 100 %, 5 %-mutated 95 %; invalid FASTA / CSV / `res=9` → 422; unknown taxon → 404; Dark-Spot formula recomputed on 509 cells, 0 mismatch; `is_synthetic` flagged (102 R5 cells, all N=0); live GBIF hybrid (665) works; warm latency 6–33 ms |
| CORS | **PASS** | `*.transbulent.id` echoed; `evil.example.com` gets no ACAO; preflight returns 204 with the correct allow headers (denied origin → 204 without ACAO) |
| Static routes + headers | **PASS** | `/`, `/explorer`, `/explorer?mode=darkspot`, `/explorer/`, `/metodologi`, `/icon.svg`, `/robots.txt`, `/favicon.ico` → 200; `/does-not-exist` → 404 page; every response carries CSP, `nosniff`, HSTS, Referrer-Policy, Permissions-Policy |
| Browser (Edge, `https://127.0.0.1:8787`, 1440×900 + 390×844) | **PASS** | **0 CSP violations, 0 console errors** (only software-GL driver warnings); self-hosted Plus Jakarta Sans + JetBrains Mono loaded; no horizontal overflow; H3 hexes, Wallace/Weber/Lydekker lines, synthetic-cell badges, FASTA `PLH-` cards and eDNA fly-to with street-level CARTO tiles all render; navbar CTA "Coupling API" |
| Cleanup | **DONE** | `wrangler dev` / workerd and headless Edge terminated; ports 8787, 9333, 3000, 8000, 8001 free |

Note: `Circular-Loom` in the loaded-font list is injected by a Loom extension in the test browser profile, not by the app.

## R4 residual (non-blocking, LOW)
- `tests/worker.test.mjs` imports modules directly, which is how R4-1 slipped through. Consider a CI step that boots `wrangler dev` and curls `/api/v1/health`; the new `Object.keys` assertion already guards the specific failure.
- `/favicon.ico` serves `icon.svg` content with `image/svg+xml` (fine for modern browsers).

## Final verdict (Round 4)

**PASS — Worker Edge bundle is deployment-ready (dry-run only; nothing deployed).** 7/7 personas remain PASS; no open findings.

---

# Round 5 — Motion Upgrades + Pre-Deploy Final Gate

Run 2026-11-28 10:05–10:08 against freshly exported `frontend/out` (zero new dependencies in `frontend/package.json` — verified no `three`, `gsap`, or `lenis`) served via `npm.cmd run dev` (`wrangler dev --port 8787 --local-protocol https`). Screenshots: `...\brain\8bf2bc9c-...\r5\` (10 captures across `1440×900` desktop and `390×844` mobile). Script: `scratch\shoot_r5.mjs`.

## Round 5 Gates & Motion Checks

| Gate / Feature | Result | Evidence |
|---|---|---|
| `pytest -v backend/tests` | **PASS** | 22 passed in 0.99s |
| Worker `tsc --noEmit` / `node --test` | **PASS** | exit 0 / 12 of 12 passed |
| `wrangler deploy --dry-run` | **PASS** | exit 0; 124 asset files from `frontend/out`; Total Upload **492.68 KiB / gzip 132.60 KiB** |
| Zero new frontend deps | **PASS** | `frontend/package.json` unchanged (no `three`, `gsap`, `lenis`) |
| Upgrade #1: Hero `DnaArchipelagoMorph` (`Heliks DNA` ↔ `Peta Nusantara`) | **PASS** | Both states verified on desktop (`1440×900`) and mobile (`390×844`). 3D emerald double helix renders with base-pair rungs and `HELIKS GANDA · ILUSTRASI` label; `Peta Nusantara` renders realm-colored point-cloud islands + Wallace/Weber/Lydekker lines + `SKEMATIS`. `0° KHATULISTIWA` sits cleanly below the equator line and `SUMATRA` sits cleanly above/right — **zero label overlap** |
| Upgrade #3: `BarcodePhylogeny` cladogram | **PASS** | Mounted cleanly between `SequencePreview` and `SpeciesGrid`. All 17 verified Nusantara taxa (including `Nepenthes bicalcarata`, `Dendrolagus mbaiso`, `Panthera tigris sumatrae`) render in Swiss-grid Emerald BOARD layout. Clicking `Wallacea` filter (`5 / 17 takson tampil`) + `Varanus komodoensis` highlights ancestor lineage back to `Eukaryota` and updates left DNA base matrix (`COI`, `GC 50%`) and active taxon card (`Lihat di Peta H3 →`). Honest schematic note (`Topologi taksonomi skematis`) present. `sw=390/iw=390` on mobile — zero page-level overflow |
| Upgrade #4: Explorer Dark-Spot Critical Pulse | **PASS** | Live CARTO Positron basemap + H3 R4 hexagons + Wallace/Weber/Lydekker lines + expanding crimson/amber radar pulse rings on `Critical` cells visibly rendered on desktop (`1440×900`) and mobile (`390×844`), with full Sumatra-to-Papua mobile framing preserved |
| CSP, Console, Fonts & Overflow | **PASS** | **0 CSP violations**, **0 console errors**, **0 failed network requests** across all 10 captures; self-hosted Plus Jakarta Sans (`400/500/600/700`) + JetBrains Mono (`300/400/500`) loaded cleanly; `scrollWidth <= innerWidth` on all 10 captures |
| Cleanup | **DONE** | `wrangler dev` (`workerd`) and headless Edge terminated cleanly; ports `8787`, `9334`, `8000`, `3000` verified free |

## Final Verdict (Round 5 — Pre-Deploy Gate)

**PASS — 7/7 personas, zero open findings, ready for Cloudflare deployment (dry-run only; nothing deployed).**

---

# Round 6 — v2.0 Full Overhaul Independent QA Audit (Real Data, Real Photos, D1 & RI Portals)

Run 2026-11-28 11:45–11:54 against local Cloudflare D1 (`bio-transbulent`) + static `frontend/out` via `worker` `npm.cmd run dev` (`wrangler dev --port 8787 --local-protocol https`; note plain HTTP `--local` hits production-hostname 308 redirect per R4-3, while `--local-protocol https` serves cleanly at `https://127.0.0.1:8787`). Screenshots saved to `C:\Users\anggi\.gemini\antigravity\brain\a2118ad4-c0c9-4880-b16a-95ccefce7a63\scratch\qa_v2\` (13 desktop `1440×900` + mobile `390×844` PNGs, all visually inspected).

## Hard Programmatic Assertions

| Assertion | Result | Evidence |
|---|---|---|
| Console errors / uncaught page errors | **PASS (0 / 0)** | 0 console errors, 0 uncaught exceptions across all 15 desktop + mobile page runs |
| CSP violations / HTTP ≥400 responses | **PASS (0 / 0)** | 0 `securitypolicyviolation` events, 0 HTTP ≥400 API or static-asset responses, 0 network failures |
| 100% Image Integrity (post-scroll lazy load) | **PASS (106 / 0 broken)** | `/`: 9/0, `/spesies`: 24/0, `/spesies?id=gekko-gecko`: 5/0, `/layanan-genom`: 18/0 (`.webp`), `/identifikasi` (Flora + DNA): 36/0 + 5/0, `/edna`: 8/0, `/filogeni`: 1/0 |
| Forbidden strings (API + Rendered DOM) | **PASS (0 hits)** | Scanned 13 API endpoints + `document.body.innerText` across all 15 page visits for `PLH-`, `is_synthetic`, `bompon`, `progo`, `coupling/drought`, `coupling/morpho`, `coupling/wind` → **0 hits** |
| Local D1 Live Data Counts (`/api/v1/health`) | **PASS** | `species=120`, `species_with_barcode=112`, `occurrences=2871`, `h3_r4=515`, `h3_r5=928`, `genomic_labs=17`, `brin_datasets=182`, `id_publishers=17`, `data_sources=9` |
| BRIN / ELSA / Labs DOM Check (`/layanan-genom`) | **PASS** | Contains `https://brin.go.id/news/119138/lab-sekuensing-brin-dukung-riset-berbasis-data-genom` (`true`), `https://elsa.brin.go.id` (`true`), Featured ELSA BRIN Cibinong hero, all 17 labs (`Indonesia 5`, `ASEAN 5`, `Internasional 7`), 18/18 `.webp` loaded, 80 external links |
| Route & Interactive Feature Checks | **PASS** | `/data-ri` (Tab 1 182 BRIN RIN datasets, Tab 2 17 GBIF ID publishers, Tab 3 9 Portal Resmi K/L RI); `/explorer` redirects cleanly to `/peta/`; `/peta` live CARTO + Deck.gl (`2.871 GBIF`, `515 sel`, `10 Lab` pins + Wallace/Weber/Lydekker); `/identifikasi` Flora organ filter (`Daun`) + DNA FASTA real NCBI `PX372528.1` (*Gekko gecko*, 657 bp, 100.00% overlap + alignment + ELSA BRIN referral); `/edna` 1-click 8 Indonesian taxa neutral CSV (Shannon `1.833`, Simpson `0.813`, Chao1 `8.0`, 8,350 reads, 8/8 real species photos); `/filogeni` 120/120 GBIF Backbone tree expanded + leaf click (*Danaus chrysippus* photo + `NCBI PV407010.1`); `/sumber-data` & `/metodologi` HTTP 200 with CSP |
| i18n (`ID \| EN`) Toggle | **PASS** | Verified live headline switch `Dari sekuens DNA...` ↔ `From DNA sequence...` and clean restoration to `ID` |
| Mobile Responsive (`390×844`) | **PASS (1 LOW advisory)** | `/spesies`, `/layanan-genom`, `/peta` exact `390/390`; `/` renders cleanly at `clientWidth=390` (`sw === iw === 701` due to CDP mobile layout-viewport expansion from wide landing child — advisory: add `overflow-x: clip` on `<main>` or landing container) |
| Cleanup | **DONE** | `wrangler dev` and headless Edge terminated cleanly; ports `8787`, `9335`, `9336` verified free |

## Final Verdict (Round 6 — v2.0 QA Council)

**PASS — 7/7 personas, zero blockers, 106/106 real verified images loaded, 0 forbidden strings, 0 console/CSP/network errors. Approved for remote D1 seeding & live Cloudflare deployment.**
