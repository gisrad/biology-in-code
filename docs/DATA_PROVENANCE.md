# Data Provenance & Scientific Methodology — `bio.transbulent.id`

Dokumen ini merangkum asal-usul data (*provenance*), skema GeoParquet, formulasi indeks spasial-ekologis, serta pemisahan transparan antara **baseline kurasi deterministik (`is_curated_baseline = true`)** dan **kueri langsung GBIF (`is_curated_baseline = false`)** pada repositori `bio.transbulent.id`.

---

## 1. Transparansi Provenance (`is_curated_baseline` vs Live GBIF)

Platform `bio.transbulent.id` menerapkan pelabelan *provenance* secara eksplisit di tingkat baris data maupun respons REST API:

| Mode / Sumber | Penanda (`is_curated_baseline`) | Cakupan & Fungsi |
| :--- | :--- | :--- |
| **Curated GeoParquet Baseline** | `true` | 2.400 rekaman observasi georeferensi deterministik untuk 24 taksa flora & fauna ikonik Indonesia melintasi Paparan Sunda, Wallacea, dan Paparan Sahul. Menjamin waktu respons DuckDB <50 ms, integritas koordinat daratan kepulauan, dan ketersediaan luring (*offline-first*). |
| **Live GBIF Occurrence API** | `false` | Kueri langsung ke `https://api.gbif.org/v1/occurrence/search?country=ID&hasCoordinate=true` menggunakan `gbif_taxon_key` kanonik dari GBIF Backbone Taxonomy. Dapat diaktifkan melalui flag `--live` pada `data-pipeline/fetch_indonesia_gbif.py` / `build_geoparquet.py` maupun parameter `include_live_gbif=true` pada backend FastAPI. |
| **Synthesized Dark-Spot Frontiers** | Sel H3 (`is_synthetic = true`, `observation_count = 0`, `species_richness = 0`) | Sel heksagonal H3 daratan pada koridor *Wallacean shortfall* yang terdokumentasi minim sampel (Papua Pedalaman, Kalimantan Tengah/Utara, Halmahera, Seram, Buru, Sulawesi Tengah, Kepulauan Mentawai) untuk mengkalibrasi *Dark-Spot Radar* dengan `N_i = 0` sehingga total `SUM(observation_count)` selalu konsisten tepat **2.400** di resolusi H3 R4, R5, maupun R6. |

> **Catatan Kejujuran Ilmiah**:
> 1. Rekaman baseline kurasi ditandai eksplisit `is_curated_baseline = true` dan **tidak pernah** diklaim sebagai unduhan mentah GBIF. Setiap takson menggunakan *GBIF Backbone `usageKey`* autentik yang terverifikasi terhadap `api.gbif.org/v1/species/match`.
> 2. **Sekuens DNA & Kode Aksesi Placeholder (Offline)**: Kolom `reference_sequence`, `accession_id`, dan `bold_bin` dalam `backend/data/indonesia_taxa.json` (dan tabel baseline) merupakan **barkode rujukan ilustratif / kode placeholder deterministik** yang dirancang untuk demonstrasi penyelarasan FASTA lokal secara luring — **bukan** rekaman voucher terverifikasi yang diunduh langsung dari NCBI GenBank atau BOLD Systems. Seluruh kode placeholder diberi prefiks eksplisit **`PLH-`** (mis. `PLH-OQ718204`) dan **`PLH-BOLD:`** (mis. `PLH-BOLD:AAC4412`) agar tidak pernah tertukar dengan aksesi GenBank atau BOLD BIN nyata.
> 3. **Sel Perbatasan Sintetis Dark-Spot**: Sel dengan `is_synthetic = true` (`observation_count = 0`, `species_richness = 0`) merupakan sel kalibrasi ruang kosong (*sampling-gap frontier*) untuk memetakan prioritas ekspedisi dan ditandai secara eksplisit pada GeoParquet, REST API, serta antarmuka peta.

---

## 2. Daftar Artefak Data (`backend/data/`)

1. **`backend/data/indonesia_occurrences.parquet`**
   - Format: Apache Parquet terkompresi ZSTD (dibangun via PyArrow, diindeks spasial dengan H3 v4 `h3_r4`, `h3_r5`, `h3_r6`).
   - Jumlah baris baseline: **2.400 observasi** lintas **24 taksa** (`Plantae`: 10 taksa, `Animalia`: 14 taksa).
   - Validasi geografis: Seluruh titik dibatasi ketat di dalam klaster habitat terestrial daratan Indonesia (`lat` $\in [-10.8^\circ, 5.9^\circ]$, `lon` $\in [95.1^\circ, 140.95^\circ]$) serta rentang elevasi biologis tiap spesies (0–4.200 m untuk spesies termasuk *Dendrolagus mbaiso* di Pegunungan Sudirman–Lorentz, dalam konteks lanskap 0–4.884 m Puncak Jaya).
2. **`backend/data/indonesia_h3_darkspot.parquet`**
   - Agregasi multi-resolusi Uber H3 v4 (`resolution` $\in \{4, 5, 6\}$) yang menggabungkan sel berbasis observasi (`is_synthetic = false`) dan sel frontier kalibrasi minim sampel (`is_synthetic = true`, `observation_count = 0`, `species_richness = 0`), sehingga `SUM(observation_count) == 2.400` di setiap resolusi.
3. **`backend/data/indonesia_taxa.json`**
   - Katalog 24 taksa berisi metadata taksonomi, status IUCN Red List (`CR`, `EN`, `VU`, `NT`, `LC`), `gbif_taxon_key` terverifikasi, marka DNA barcode (`rbcL`, `matK`, `COI`, `ITS`, `16S`), **kode aksesi & BOLD BIN placeholder berprefiks eksplisit** (`accession_id` berprefiks `PLH-*`, `bold_bin` berprefiks `PLH-BOLD:*`, `barcode_provenance: "illustrative_placeholder"`), sekuens referensi ilustratif ATCG ($\ge 240$ bp), ringkasan ekologi berbahasa Indonesia, dan sifat fungsional tumbuhan (TRY traits).
4. **`backend/data/biogeography_lines.geojson`**
   - `FeatureCollection` berisi 3 garis batas biogeografi klasik (`wallace_line` 1859, `weber_line` 1902, `lydekker_line` 1896) dan 3 poligon kawasan (`sunda_shelf`, `wallacea`, `sahul_shelf`) yang tidak saling tumpang tindih dengan atribut `properties.feature_type`.
5. **`backend/data/sample_edna_bompon_progo.csv`**
   - Dataset sampel metabarcoding eDNA sepanjang gradien hulu–hilir–estuari di **DAS Bompon** dan **Sungai Progo** (8 stasiun: `ST-01` s.d. `ST-08`, 62 baris komposisi taksa-bacaan) untuk pengujian profil alfa-diversitas dan matriks disimilaritas Bray-Curtis.

---

## 3. Sumber Rujukan Ilmiah & Skema Atribut

- **Taksonomi & Sebaran Geografis**: GBIF Backbone Taxonomy (`api.gbif.org/v1/species/match` & `occurrence/search`), literatur biogeografi Malesia (Wallace 1859; Lydekker 1896; Weber 1902; Lohman et al. 2011). Seluruh 24 taksa terverifikasi memiliki sebaran alami di wilayah teritorial Indonesia, termasuk *Panthera tigris sumatrae* (Harimau Sumatra, `CR`), *Nepenthes bicalcarata* (Kantong Semar Bertaring di rawa gambut & kerangas Kalimantan, `VU`), dan *Dendrolagus mbaiso* (Kanguru Pohon Dingiso endemik Pegunungan Sudirman–Lorentz Papua, `EN`).
- **Status Konservasi**: Kategori IUCN Red List of Threatened Species (`CR`, `EN`, `VU`, `NT`, `LC`) serta status endemisitas nasional Indonesia (`endemic_id`).
- **DNA Barcoding & Sekuens Referensi Ilustratif (Offline Placeholder)**:
  - Flora (`Plantae`): marka kloroplas `rbcL` (*Shorea leprosula*, *Dipterocarpus hasseltii*, *Rhizophora mucronata*, *Eucalyptus deglupta*, *Avicennia marina*), `matK` (*Nepenthes bicalcarata*, *Phalaenopsis amabilis*, *Intsia bijuga*), dan nuklear `ITS` (*Rafflesia arnoldii* yang holoparasitik non-fotosintetik, *Amorphophallus titanum*).
  - Fauna (`Animalia`): marka mitokondria `COI` (*Varanus komodoensis*, *Pongo tapanuliensis*, *Pongo pygmaeus*, *Paradisaea minor*, *Casuarius casuarius*, *Macrocephalon maleo*, *Panthera tigris sumatrae*, *Pteropus vampyrus*) dan `16S` (*Babyrousa celebensis*, *Tarsius spectrum*, *Bubalus depressicornis*, *Dendrolagus mbaiso*, *Ailurops ursinus*, *Spilocuscus maculatus*).
  - **Pengungkapan Kejujuran**: Sekuens referensi 240 bp beserta kode `accession_id` dan `bold_bin` pada pustaka luring adalah **barkode rujukan ilustratif / placeholder deterministik** (motif primer 5' terkonservasi + regio inti deterministik terpisah antarspesies), **bukan** unduhan voucher aktual GenBank/BOLD. Untuk pencarian sekuens nyata berbasis NCBI/BOLD, pengguna dapat mengaktifkan lookup daring atau memvalidasi terhadap portal NCBI GenBank / BOLD Systems.
- **Sifat Fungsional Tumbuhan (TRY Plant Trait Database)**:
  - `root_depth_cm`: kedalaman perakaran (cm) untuk *coupling* kohesi lereng ke `morpho.transbulent.id`.
  - `wood_density_g_cm3`: kerapatan kayu (g/cm³) untuk pohon berkayu; untuk flora herba/parasit/epifit (*Rafflesia arnoldii*, *Amorphophallus titanum*, *Nepenthes bicalcarata*, *Phalaenopsis amabilis*) dilaporkan sebagai kerapatan kering jaringan batang/umbi ekuivalen.
  - `sla_cm2_g`: *Specific Leaf Area* ($\text{cm}^2/\text{g}$) untuk indeks kerentanan kekeringan ke `drought.transbulent.id`.
  - Seluruh taksa `Animalia` bernilai `null` pada ketiga kolom trait tumbuhan.

---

## 4. Formulasi Indeks Spasial & Ekologis

### 4.1 Indeks Prioritas Biodiversitas Dark-Spot ($D_i$)
Untuk setiap sel H3 ke-$i$ pada resolusi $r \in \{4, 5, 6\}$:

$$D_i = \left(1 - \frac{\ln(N_i + 1)}{\ln(N_{\max} + 1)}\right) \times H_{\text{env}, i}$$

dengan:
- $N_i$ = jumlah observasi (`observation_count`) di dalam sel H3 ke-$i$,
- $N_{\max} = \max_j N_j$ pada resolusi H3 yang sama,
- $H_{\text{env}, i} \in [0, 1]$ = indeks heterogenitas lingkungan (kombinasi keragaman mikrohabitat dan relief topografi `elev_std_m`).

Klasifikasi tingkat prioritas ekspedisi (`priority_tier`):
- `Critical`: $D_i \ge 0.72$
- `High`: $0.52 \le D_i < 0.72$
- `Moderate`: $0.30 \le D_i < 0.52$
- `Surveyed`: $D_i < 0.30$

### 4.2 Beta-Diversitas Lintas Kawasan Biogeografi
- **Whittaker Beta**: $\beta_W = \frac{S_1 + S_2}{2a} - 1$
- **Jaccard Similarity**: $J = \frac{a}{S_1 + S_2 - a}$

### 4.3 Indeks Diversitas eDNA (DAS Bompon & Sungai Progo)
- **Shannon-Wiener**: $H' = -\sum_{k=1}^{S} p_k \ln(p_k)$
- **Simpson Diversity**: $1 - D = 1 - \sum_{k=1}^{S} p_k^2$
- **Pielou Evenness**: $J' = \frac{H'}{\ln(S)}$
- **Bray-Curtis Dissimilarity**: $BC_{ij} = 1 - \frac{2 \sum_k \min(x_{ik}, x_{jk})}{\sum_k (x_{ik} + x_{jk})}$

---

## 5. Reproduksibilitas Pipeline

Jalankan ulang seluruh pipeline secara deterministik dari root proyek:

```powershell
.\.venv\Scripts\python.exe data-pipeline\build_geoparquet.py
```

Untuk menyertakan penarikan observasi langsung dari GBIF Indonesia:

```powershell
.\.venv\Scripts\python.exe data-pipeline\build_geoparquet.py --live --live-limit 20
```
