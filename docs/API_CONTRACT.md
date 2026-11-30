# API Contract v3.0 — `bio.transbulent.id`

Base URL (Edge Worker / FastAPI Parity): `/api/v1`  
Primary Edge Storage: Cloudflare D1 (`bio-transbulent`, binding `DB`, APAC)  
Local FastAPI Parity Storage: `backend/data/bio_v2.sqlite` (`sqlite3`)

## Strict Data Invariants
1. **100% Verifiable Real Data Only**:
   - **Zero** `PLH-*` placeholder DNA accessions (`accession` is a real NCBI GenBank ID or `null`).
   - **Zero** `is_synthetic` dark-spot rows.
   - **Zero** `bompon` / `progo` datasets or references.
   - **Zero** unbuilt subdomain `/api/v1/coupling/*` routes.
   - **Zero** non-Indonesia regional naming overrides in UI copy or source registry.
   - **Strict 3D Protein Provenance**: `protein_structures` strictly separates `source_type` (`PDB` experimental vs `ALPHAFOLD` AI prediction v6), separates `relation_type` (`BARCODE_GENE` only when matched to a coding barcode locus vs `SPECIES_PROTEIN`, never mapping non-coding `ITS` as protein), and omits short `< 80 aa` fragments.
2. **100% Real Photographs Required**:
   - Every species in `species` has at least one HTTP 200 verified photograph (`primary_photo_url` + attribution + license).
   - Every laboratory in `genomic_labs` has a verified real building/laboratory WebP photo under `/images/labs/<slug>.webp` + original `photo_source_url`.

---

## Endpoints

### `GET /api/v1/health`
Returns D1/SQLite table counts, latest ingestion timestamp, and verified `data_sources[]` registry.
```json
{
  "status": "ok",
  "version": "3.0.0",
  "database": "cloudflare-d1",
  "updated_at": "2026-11-30T...",
  "counts": {
    "species": 120,
    "species_with_barcode": 112,
    "occurrences": 2871,
    "h3_r4": 515,
    "h3_r5": 928,
    "genomic_labs": 17,
    "brin_datasets": 182,
    "id_publishers": 17,
    "protein_structures": 42
  },
  "data_sources": [
    {
      "id": "brin-rin",
      "name": "BRIN Repositori Ilmiah Nasional (RIN)",
      "api_type": "OPEN_JSON_API",
      "url": "https://data.brin.go.id/api/search",
      "portal_url": "https://data.brin.go.id",
      "status": 200
    }
  ]
}
```

### `GET /api/v1/species`
Query params: `q`, `kingdom` (`Plantae`|`Animalia`), `bioregion` (`Sundaland`|`Wallacea`|`Sahul`), `iucn`, `endemic` (`0`|`1`), `has_barcode` (`0`|`1`), `organ` (`daun`|`bunga`|`buah`|`kulit_batang`|`habitus`|`morfologi`|`habitat`), `habit`, `sort` (`occurrences`|`name`|`endemic`), `limit` (default 24, max 120), `offset`.

Returns paginated species cards with real photos, Indonesian vernacular names, GBIF Indonesia count, and real GenBank metadata (`accession`, `accession_url`, `gene`, `bp_length`, `gc_percent` — or `null`).

### `GET /api/v1/species/:slug`
Full species dossier:
- Multi-photo gallery (`photos[]` with `url`, `thumb_url`, `attribution`, `license`, `source`)
- Taxonomy, Indonesian vernacular name, bioregion, IUCN, `organ_tags[]`, `habit`, `plantnet_url`, `gbif_species_url`
- Real NCBI GenBank FASTA (`accession`, `accession_url`, `gene`, `bp_length`, `gc_percent`, `definition`, `sequence` — or `null` if unavailable)
- Up to 25 real georeferenced GBIF Indonesia `occurrences[]` (`gbif_id`, `lat`, `lon`, `event_date`, `state_province`, `institution_code`, `basis_of_record`, `recorded_by`, `occurrence_url`)
- Nearby real H3 cells (`h3_r5[]`)

### `GET /api/v1/occurrences`
Query params: `species` (slug), `kingdom`, `bioregion`, `bbox` (`minLon,minLat,maxLon,maxLat`), `limit` (max 1000).  
Returns real GBIF Indonesia occurrence points enriched with `scientific_name`, `common_name_id`, `slug`, `primary_photo_url`, `occurrence_url`.

### `GET /api/v1/h3/summary`
Query params: `resolution` (`4`|`5`, default `5`), `bioregion`, `limit`.  
Returns real H3 hexagons computed strictly from GBIF Indonesia occurrences: `h3_index`, `center_lat`, `center_lon`, `occurrence_count`, `species_count`, `barcode_species_count`, `endemic_count`, `bioregion`, `gap_score` (`0..1`), `gap_tier` (`Low`|`Moderate`|`High`|`Critical`).

### `GET /api/v1/biogeography/turnover`
Returns real Whittaker beta-turnover ($\beta_W$) across `Sundaland`, `Wallacea`, and `Sahul` computed from catalog species distributions, plus Wallace, Weber, and Lydekker biogeographic line GeoJSON geometries.

### `POST /api/v1/dna/match`
Body: `{ "sequence": ">query\nATGGCT..." }` (FASTA or raw DNA sequence, >= 30 bp).  
Aligns against real NCBI GenBank barcodes in D1/SQLite (k-mer prefilter + local Smith-Waterman/needle identity), returning top matches with `slug`, `scientific_name`, `common_name_id`, `primary_photo_url`, `accession`, `accession_url`, `gene`, `identity_pct`, `overlap_bp`, `alignment` (`query_aligned`, `match_line`, `ref_aligned`), plus `gc_window[]` and an honest **ELSA BRIN / Lab Sekuensing Genom BRIN** referral object for physical sample sequencing.

### `POST /api/v1/edna/analyze`
Body: `{ "csv": "species,reads\n..." }` or multipart file (`csv`/`tsv`).  
Computes real community alpha diversity indices ($H'$ Shannon, $1-D$ Simpson, Chao1 estimator), taxonomic breakdown, and species matches against the real D1 catalog with real photos.

### `GET /api/v1/phylogeny/tree`
Query params: `kingdom`, `bioregion`, `has_barcode`.  
Returns hierarchical taxonomy tree (`Kingdom -> Phylum -> Class -> Order -> Family -> Species`) across all real catalog taxa with leaf photo/IUCN/GenBank badges.

### `GET /api/v1/labs`
Query params: `region` (`ID`|`ASEAN`|`GLOBAL`), `q`, `platform`, `org_type`.  
Returns verified real genomic sequencing & DNA barcoding facilities led by **Lab Sekuensing Genom BRIN — KST Soekarno Cibinong (ELSA BRIN)**, plus Indonesian, ASEAN, and International laboratories with full street `address`, `city`, `country`, `lat`, `lon`, `maps_url`, `website_url`, `service_portal_url`, `news_reference_url`, `platforms[]`, `services_id`, `services_en`, `photo_url` (`/images/labs/<slug>.webp`), `photo_source_url`, `photo_attribution`, `photo_license`.

### `GET /api/v1/labs/:slug`
Returns single genomic laboratory dossier.

### `GET /api/v1/brin/datasets`
Query params: `q`, `category` (`genomik`|`biodiversitas`), `live` (`0`|`1`, default `0`), `limit` (default 24).  
- `live=0`: queries curated real BRIN RIN datasets stored in D1 (`brin_datasets`).
- `live=1` & `q`: proxies real-time search to `https://data.brin.go.id/api/search?q=<q>&type=dataset` (with 5-minute edge Cache API caching) and normalizes results cleanly.

### `GET /api/v1/indonesia/publishers`
Returns the 17 official Indonesian GBIF institutional publishers (`id_publishers`) AND the verified `data_sources[]` registry of Indonesian ministries/agencies (`BRIN RIN`, `ELSA BRIN`, `GBIF Indonesia`, `BGSi Kemenkes`, `Satu Data KemenLH`, `Portal Data KKP`).

### `GET /api/v1/gbif/live`
Query params: `q` (required, taxon name), `limit` (default 15, max 30).  
Edge-cached (5 min) live proxy to `https://api.gbif.org/v1/occurrence/search?country=ID&q=<q>` returning real live occurrences and thumbnails if present.

### `GET /api/v1/export/species.geojson`
Query params: `kingdom`, `bioregion`, `species`.  
Returns RFC 7946 `FeatureCollection` of real GBIF Indonesia occurrence points.

---

### `GET /api/v1/structures` (v3.0)
Query params: `q`, `species` (slug), `source_type` (`PDB`|`ALPHAFOLD`), `category` (`EXPERIMENTAL_PDB`|`VENOM_DEFENSE`|`ECOLOGICAL_ENZYME`|`SENSORY_PIGMENT`|`BARCODE_PROTEIN`), `relation_type` (`BARCODE_GENE`|`SPECIES_PROTEIN`), `limit` (default 24, max 60), `offset`.

Returns curated non-fragment (`length_aa >= 80`) experimental RCSB PDB crystal structures (`8`) and AlphaFold DB v6 predictions (`34`) joined to catalog species metadata (`species.common_name_id`, `species.bioregion`, `species.primary_photo_thumb`, `species.gene`). List items omit `sequence_aa` for small edge payloads.

### `GET /api/v1/structures/:id` (v3.0)
Returns full structure dossier (`domains[]` from UniProt residue annotations, `sequence_aa`, `pae_image_url`, `bcif_url`, `cif_url`, `resolution_angstrom` or `mean_plddt`).  
For `ALPHAFOLD` structures, dynamically resolves the latest `bcifUrl`, `cifUrl`, and `paeImageUrl` from `https://alphafold.ebi.ac.uk/api/prediction/<uniprot_acc>` with 24-hour Cloudflare Edge Cache and D1 fallback against upstream version bumps.

### `GET /api/v1/structures/live` (v3.0)
Query params: `q` (required: 4-char PDB ID, UniProt accession, or keyword), `limit` (default 10, max 20).  
Edge-cached (5 min) live proxy resolving RCSB PDB Search/Data API and EBI AlphaFold Prediction API into normalized `LiveStructureHit[]` records for instant inspection in `/struktur`.
