# Canonical API & Data Contract — `bio.transbulent.id`

This document is the single source of truth shared across `bio-data`, `backend-eng`, `ui-architect`, and `map-workbench`.

## 1. Environment & Proxy
- Backend runs on `http://127.0.0.1:8000` (FastAPI).
- Frontend runs on `http://127.0.0.1:3000` (Next.js 15 App Router).
- Frontend `next.config.ts` rewrites `/api/v1/:path*` to `process.env.BACKEND_INTERNAL_URL || 'http://127.0.0.1:8000/api/v1/:path*'`.
- CORS on FastAPI allows `https://*.transbulent.id` (regex `^https://([a-z0-9-]+\.)?transbulent\.id$`), `http://localhost:3000`, `http://127.0.0.1:3000`.

## 2. GeoParquet & Data Artifacts (`backend/data/`)

### 2.1 `backend/data/indonesia_occurrences.parquet`
Columns:
- `occurrence_id` (`VARCHAR`)
- `taxon_id` (`VARCHAR`, slug e.g. `shorea-leprosula`)
- `scientific_name` (`VARCHAR`)
- `vernacular_name` (`VARCHAR`)
- `kingdom` (`VARCHAR`: `Plantae` | `Animalia` | `Fungi`)
- `family` (`VARCHAR`)
- `iucn_status` (`VARCHAR`: `CR` | `EN` | `VU` | `NT` | `LC`)
- `endemic_id` (`BOOLEAN`)
- `realm` (`VARCHAR`: `Sunda` | `Wallacea` | `Sahul`)
- `province` (`VARCHAR`)
- `island` (`VARCHAR`)
- `lat` (`DOUBLE`)
- `lon` (`DOUBLE`)
- `elevation_m` (`INTEGER`)
- `year` (`INTEGER`)
- `basis_of_record` (`VARCHAR`)
- `marker_gene` (`VARCHAR`: `rbcL` | `matK` | `COI` | `ITS` | `16S`)
- `accession_id` (`VARCHAR`)
- `bold_bin` (`VARCHAR`)
- `h3_r4` (`VARCHAR`)
- `h3_r5` (`VARCHAR`)
- `h3_r6` (`VARCHAR`)
- `env_heterogeneity` (`DOUBLE`, normalized 0.0–1.0)
- `root_depth_cm` (`DOUBLE` nullable)
- `wood_density_g_cm3` (`DOUBLE` nullable)
- `sla_cm2_g` (`DOUBLE` nullable)
- `is_curated_baseline` (`BOOLEAN`)

### 2.2 `backend/data/indonesia_h3_darkspot.parquet`
Columns:
- `h3_index` (`VARCHAR`)
- `resolution` (`INTEGER`: `4` | `5` | `6`)
- `center_lat` (`DOUBLE`)
- `center_lon` (`DOUBLE`)
- `realm` (`VARCHAR`: `Sunda` | `Wallacea` | `Sahul`)
- `region_label` (`VARCHAR`)
- `observation_count` (`INTEGER`, $N_i$)
- `species_richness` (`INTEGER`)
- `mean_elevation_m` (`DOUBLE`)
- `elev_std_m` (`DOUBLE`)
- `env_heterogeneity` (`DOUBLE`, $H_{\text{env}, i} \in [0, 1]$)
- `darkspot_score` (`DOUBLE`, $D_i = \left(1 - \frac{\ln(N_i + 1)}{\ln(N_{\max} + 1)}\right) \times H_{\text{env}, i}$)
- `priority_tier` (`VARCHAR`: `Critical` | `High` | `Moderate` | `Surveyed`)
- `is_synthetic` (`BOOLEAN`, `true` for 0-observation frontier calibration cells)

### 2.3 `backend/data/indonesia_taxa.json`
Array of taxon objects, each containing:
`taxon_id`, `gbif_taxon_key`, `scientific_name`, `vernacular_name`, `kingdom`, `family`, `iucn_status`, `endemic_id`, `realms` (`string[]`), `elevation_min_m`, `elevation_max_m`, `marker_gene`, `accession_id`, `bold_bin`, `reference_sequence` (authentic ATCG DNA string >= 180 bp), `ecological_notes_id` (Indonesian concise summary), `traits` (`{ root_depth_cm, wood_density_g_cm3, sla_cm2_g } | null`).

### 2.4 `backend/data/biogeography_lines.geojson`
GeoJSON `FeatureCollection` with features having `properties.feature_type`:
- `"line"` for `id`: `"wallace_line"`, `"weber_line"`, `"lydekker_line"` (`properties.name`, `properties.year`, `properties.description`)
- `"realm"` for `id`: `"sunda_shelf"`, `"wallacea"`, `"sahul_shelf"` (`properties.name`, `properties.realm_key`)

### 2.5 `backend/data/sample_edna_bompon_progo.csv`
Columns: `station_id,station_name,lat,lon,habitat,taxon_name,reads` (8 stations across DAS Bompon & Sungai Progo).

---

## 3. REST Endpoints (`/api/v1`)

### `GET /api/v1/health`
Response:
```json
{
  "status": "ok",
  "duckdb_ready": true,
  "total_occurrences": 2400,
  "total_taxa": 24,
  "h3_cells_r5": 180,
  "provenance": "curated_geoparquet",
  "version": "1.0.0"
}
```

### `GET /api/v1/taxon/search`
Query params: `q?: string`, `realm?: string`, `iucn?: string`, `min_elev?: int`, `max_elev?: int`, `year_from?: int`, `year_to?: int`, `include_live_gbif?: bool = true`
Response:
```json
{
  "query": "Shorea",
  "total_taxa": 1,
  "total_occurrences": 120,
  "provenance": "hybrid_live_curated",
  "live_gbif_count": 482,
  "items": [
    {
      "taxon_id": "shorea-leprosula",
      "gbif_taxon_key": 2889045,
      "scientific_name": "Shorea leprosula",
      "vernacular_name": "Meranti Tembaga",
      "kingdom": "Plantae",
      "family": "Dipterocarpaceae",
      "iucn_status": "NT",
      "endemic_id": false,
      "realms": ["Sunda"],
      "marker_gene": "rbcL",
      "accession_id": "PLH-OQ718204",
      "bold_bin": "PLH-BOLD:AAC4412",
      "occurrence_count": 120,
      "elevation_min_m": 20,
      "elevation_max_m": 700
    }
  ]
}
```

### `GET /api/v1/taxon/{taxon_id}`
Response:
```json
{
  "taxon": {
    "taxon_id": "shorea-leprosula",
    "gbif_taxon_key": 2889045,
    "scientific_name": "Shorea leprosula",
    "vernacular_name": "Meranti Tembaga",
    "kingdom": "Plantae",
    "family": "Dipterocarpaceae",
    "iucn_status": "NT",
    "endemic_id": false,
    "realms": ["Sunda"],
    "marker_gene": "rbcL",
    "accession_id": "PLH-OQ718204",
    "bold_bin": "PLH-BOLD:AAC4412",
    "reference_sequence": "ATGTCACCACAA...",
    "ecological_notes_id": "...",
    "elevation_min_m": 20,
    "elevation_max_m": 700
  },
  "occurrence_count": 120,
  "realms_present": ["Sunda"],
  "elevation_histogram": [
    { "bin_label": "0–250 m", "min_m": 0, "max_m": 250, "count": 45 }
  ],
  "traits": {
    "root_depth_cm": 320.0,
    "wood_density_g_cm3": 0.54,
    "sla_cm2_g": 112.4
  },
  "citations": {
    "apa7": "...",
    "bibtex": "..."
  },
  "geojson": { "type": "FeatureCollection", "features": [] },
  "provenance": "curated_geoparquet"
}
```

### `POST /api/v1/sequence/match`
Request JSON: `{ "fasta": string, "include_live_lookup"?: boolean }`
Response:
```json
{
  "valid": true,
  "sequence_id": "sample_01",
  "sequence_length": 240,
  "gc_content_pct": 44.58,
  "detected_marker": "rbcL",
  "provenance": "curated_barcode_library",
  "matches": [
    {
      "taxon_id": "shorea-leprosula",
      "scientific_name": "Shorea leprosula",
      "vernacular_name": "Meranti Tembaga",
      "identity_pct": 99.17,
      "e_value": 1.2e-94,
      "bit_score": 412.5,
      "marker_gene": "rbcL",
      "accession_id": "PLH-OQ718204",
      "bold_bin": "PLH-BOLD:AAC4412",
      "iucn_status": "NT",
      "realm": "Sunda",
      "occurrence_count": 120
    }
  ],
  "top_taxon_geojson": { "type": "FeatureCollection", "features": [] }
}
```

### `GET /api/v1/spatial/h3-grid`
Query params: `taxon_id?: string`, `res?: int = 5` (4|5|6), `realm?: string`, `iucn?: string`, `min_elev?: int`, `max_elev?: int`, `year_from?: int`, `year_to?: int`
Response:
```json
{
  "resolution": 5,
  "total_cells": 180,
  "total_observations": 2400,
  "max_observations": 86,
  "provenance": "curated_geoparquet",
  "cells": [
    {
      "h3_index": "858c1003fffffff",
      "center_lat": -0.78,
      "center_lon": 113.92,
      "realm": "Sunda",
      "region_label": "Kalimantan Tengah",
      "observation_count": 32,
      "species_richness": 6,
      "mean_elevation_m": 184.5,
      "env_heterogeneity": 0.68,
      "darkspot_score": 0.421,
      "priority_tier": "Moderate",
      "is_synthetic": false,
      "top_species": "Shorea leprosula"
    }
  ]
}
```

### `GET /api/v1/spatial/biogeography`
Response:
```json
{
  "geojson": { "type": "FeatureCollection", "features": [] },
  "realms": [
    {
      "name": "Sunda",
      "area_label": "Paparan Sunda (Sumatra, Jawa, Kalimantan, Bali)",
      "taxon_count": 10,
      "endemic_count": 5,
      "occurrence_count": 1050,
      "mean_darkspot": 0.412
    }
  ],
  "beta_diversity": {
    "formula_note": "Whittaker β_W = (γ / ᾱ) - 1 = 1 - 2a / (S1 + S2); Jaccard J = a / (S1 + S2 - a)",
    "matrix": [
      {
        "pair": "Sunda ↔ Wallacea",
        "whittaker_beta": 0.818,
        "jaccard_similarity": 0.100,
        "shared_taxa": 2
      }
    ]
  }
}
```

### `GET /api/v1/darkspot/score`
Query params: `res?: int = 5`, `realm?: string`, `limit?: int = 20`
Response:
```json
{
  "resolution": 5,
  "formula": "D_i = (1 - ln(N_i + 1) / ln(N_max + 1)) * H_env_i",
  "n_max": 86,
  "total_cells": 180,
  "critical_count": 28,
  "high_count": 46,
  "cells": [],
  "top_priorities": []
}
```

### `GET /api/v1/edna/sample`
Response: `{ "filename": "sample_edna_bompon_progo.csv", "csv_text": "...", "description": "..." }`

### `POST /api/v1/edna/profile`
Accepts multipart file upload (`file`) OR JSON `{ "csv_text": string }`.
Response:
```json
{
  "station_count": 8,
  "total_reads": 48200,
  "unique_taxa": 14,
  "stations": [
    {
      "station_id": "ST-01",
      "station_name": "Hulu Bompon Tengah",
      "lat": -7.532,
      "lon": 110.072,
      "habitat": "Hutan Pegunungan",
      "total_reads": 6400,
      "richness": 9,
      "shannon_h": 1.842,
      "simpson_1_d": 0.812,
      "pielou_j": 0.838,
      "dominant_taxon": "Shorea leprosula",
      "composition": [
        { "taxon": "Shorea leprosula", "reads": 1920, "rel_abundance": 0.30 }
      ]
    }
  ],
  "bray_curtis": {
    "station_ids": ["ST-01", "ST-02"],
    "matrix": [[0.0, 0.342], [0.342, 0.0]]
  },
  "top_taxa_overall": [{ "taxon": "Shorea leprosula", "total_reads": 9200 }]
}
```

### Cross-Subdomain Coupling Endpoints
- `GET /api/v1/coupling/morpho?realm=` → root-cohesion & vegetation density by H3/Sub-DAS for `morpho.transbulent.id`
- `GET /api/v1/coupling/drought?realm=` → Habitat Vulnerability Index coupling for `drought.transbulent.id`
- `GET /api/v1/coupling/wind?realm=` → pollen/spore bioaerosol source nodes for `wind.transbulent.id`
