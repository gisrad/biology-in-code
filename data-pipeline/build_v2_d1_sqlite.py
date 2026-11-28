"""Compile v2.0 real biodiversity, Indonesian gov data, and genomic labs into D1 SQL seeds & SQLite.

Reads:
  - data-pipeline/.cache/biodiversity_v2.json
  - data-pipeline/.cache/indonesia_gov_data.json
  - data-pipeline/.cache/genomic_labs.json
  - worker/schema.sql

Writes (each SQL seed strictly < 900 KB, NO BEGIN TRANSACTION / COMMIT):
  - worker/seed_01_meta_sources_labs.sql
  - worker/seed_02_brin_publishers.sql
  - worker/seed_03_species.sql
  - worker/seed_04_occurrences.sql
  - worker/seed_05_h3.sql
  - backend/data/bio_v2.sqlite

Also verifies all strict v2.0 data invariants (0 PLH-, 0 is_synthetic, 0 bompon/progo,
100% verified photos, 100% existing lab WebP >= 400px, BRIN datasets >= 50, ID publishers >= 15,
BRIN Cibinong news URL + elsa.brin.go.id present).
"""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
CACHE_DIR = SCRIPT_DIR / ".cache"
WORKER_DIR = PROJECT_ROOT / "worker"
SQLITE_PATH = PROJECT_ROOT / "backend" / "data" / "bio_v2.sqlite"
LAB_IMG_DIR = PROJECT_ROOT / "frontend" / "public" / "images" / "labs"

MAX_SEED_BYTES = 900 * 1024  # 900 KB limit per chunk


def sql_val(v: Any) -> str:
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, (int, float)):
        return str(v)
    escaped = str(v).replace("'", "''")
    return f"'{escaped}'"


def make_insert(table: str, cols: list[str], row: dict[str, Any]) -> str:
    vals = ", ".join(sql_val(row.get(c)) for c in cols)
    col_list = ", ".join(cols)
    return f"INSERT OR REPLACE INTO {table} ({col_list}) VALUES ({vals});"


def make_batch_inserts(table: str, cols: list[str], rows: list[dict[str, Any]], batch_size: int = 35) -> list[str]:
    """Emit multi-row INSERT OR REPLACE statements (100% D1/SQLite compatible & compact)."""
    col_list = ", ".join(cols)
    stmts: list[str] = []
    for start in range(0, len(rows), batch_size):
        chunk = rows[start : start + batch_size]
        tuples = ["(" + ", ".join(sql_val(r.get(c)) for c in cols) + ")" for r in chunk]
        stmts.append(f"INSERT OR REPLACE INTO {table} ({col_list}) VALUES\n" + ",\n".join(tuples) + ";")
    return stmts


def write_sql_file(path: Path, header: str, statements: list[str]) -> int:
    text = f"-- {header}\n-- Cloudflare D1 compatible standalone SQL statements\n\n" + "\n".join(statements) + "\n"
    raw = text.encode("utf-8")
    assert "BEGIN TRANSACTION" not in text.upper(), f"Forbidden BEGIN TRANSACTION in {path}"
    assert "\nCOMMIT;" not in text.upper(), f"Forbidden COMMIT in {path}"
    assert len(raw) < MAX_SEED_BYTES, f"{path.name} too large: {len(raw):,} bytes >= {MAX_SEED_BYTES:,}"
    path.write_bytes(raw)
    return len(raw)


def main() -> None:
    bio = json.loads((CACHE_DIR / "biodiversity_v2.json").read_text(encoding="utf-8"))
    gov = json.loads((CACHE_DIR / "indonesia_gov_data.json").read_text(encoding="utf-8"))
    labs_data = json.loads((CACHE_DIR / "genomic_labs.json").read_text(encoding="utf-8"))

    species = bio["species"]
    occurrences = bio["occurrences"]
    h3_cells = bio["h3_cells"]
    brin_datasets = gov["brin_datasets"]
    id_publishers = gov["id_publishers"]
    data_sources = gov["data_sources"]
    genomic_labs = labs_data["genomic_labs"]

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    # 1. seed_01_meta_sources_labs.sql
    s1: list[str] = []
    meta_rows = [
        {"key": "schema_version", "value": "2.0.0"},
        {"key": "updated_at", "value": now_iso},
        {"key": "biodiversity_fetched_at", "value": bio["fetched_at"]},
        {"key": "gov_data_fetched_at", "value": gov["fetched_at"]},
        {"key": "genomic_labs_fetched_at", "value": labs_data["fetched_at"]},
        {"key": "provenance_policy", "value": "100% real verifiable GBIF/NCBI/iNaturalist/BRIN data; zero placeholders or synthetic rows"},
    ]
    for r in meta_rows:
        s1.append(make_insert("meta", ["key", "value"], r))

    ds_cols = ["id", "name", "region", "api_type", "endpoint_url", "portal_url", "license", "status_code", "verified_at", "notes_id", "notes_en"]
    for r in data_sources:
        s1.append(make_insert("data_sources", ds_cols, r))

    lab_cols = [
        "slug", "name", "short_name", "region", "org_type", "city", "country", "address",
        "lat", "lon", "maps_url", "website_url", "service_portal_url", "news_reference_url",
        "platforms_json", "services_id", "services_en",
        "photo_url", "photo_source_url", "photo_attribution", "photo_license",
        "is_featured", "sort_order",
    ]
    for r in genomic_labs:
        s1.append(make_insert("genomic_labs", lab_cols, r))

    # 2. seed_02_brin_publishers.sql
    s2: list[str] = []
    brin_cols = ["global_id", "title", "url", "published_at", "publisher", "authors_json", "subjects_json", "description", "category"]
    for r in brin_datasets:
        s2.append(make_insert("brin_datasets", brin_cols, r))

    pub_cols = ["org_key", "title", "city", "num_datasets", "homepage", "gbif_url", "datasets_json"]
    for r in id_publishers:
        s2.append(make_insert("id_publishers", pub_cols, r))

    # 3. seed_03_species.sql
    sp_cols = [
        "id", "slug", "gbif_usage_key", "scientific_name", "common_name_id", "common_name_en",
        "kingdom", "phylum", "class_name", "order_name", "family", "genus",
        "bioregion", "bioregions_json", "iucn_status", "endemic", "protected_ri",
        "habit", "organ_tags_json", "gbif_id_count", "occurrence_count",
        "primary_photo_url", "primary_photo_thumb", "primary_photo_attribution", "primary_photo_license",
        "photos_json", "has_barcode", "accession", "accession_url", "gene",
        "bp_length", "gc_percent", "definition", "sequence",
        "plantnet_url", "gbif_species_url", "inat_taxon_id", "summary_id",
    ]
    s3 = [make_insert("species", sp_cols, r) for r in species]

    # 4. seed_04_occurrences.sql (batched multi-row inserts to stay well under 900 KB for D1)
    occ_cols = [
        "gbif_id", "species_id", "lat", "lon", "event_date", "year",
        "state_province", "bioregion", "institution_code", "publishing_country",
        "basis_of_record", "recorded_by", "occurrence_url", "h3_r4", "h3_r5",
    ]
    s4 = make_batch_inserts("occurrences", occ_cols, occurrences, batch_size=35)

    # 5. seed_05_h3.sql
    h3_cols = [
        "h3_index", "resolution", "center_lat", "center_lon",
        "occurrence_count", "species_count", "barcode_species_count", "endemic_count",
        "bioregion", "gap_score", "gap_tier",
    ]
    s5 = make_batch_inserts("h3_cells", h3_cols, h3_cells, batch_size=40)

    seed_specs = [
        (WORKER_DIR / "seed_01_meta_sources_labs.sql", "Seed 01: Meta, Verified Data Sources, Genomic Labs", s1),
        (WORKER_DIR / "seed_02_brin_publishers.sql", "Seed 02: BRIN RIN Datasets & GBIF Indonesia Publishers", s2),
        (WORKER_DIR / "seed_03_species.sql", "Seed 03: Real Verified Indonesian/Malesian Species & NCBI GenBank Barcodes", s3),
        (WORKER_DIR / "seed_04_occurrences.sql", "Seed 04: Real Georeferenced GBIF Indonesia Occurrences", s4),
        (WORKER_DIR / "seed_05_h3.sql", "Seed 05: Real H3 R4 & R5 Spatial Cells (Zero Synthetic)", s5),
    ]

    sizes: dict[str, int] = {}
    for path, hdr, stmts in seed_specs:
        sz = write_sql_file(path, hdr, stmts)
        sizes[path.name] = sz
        print(f"[seed-sql] {path.name}: {len(stmts)} statements | {sz:,} bytes ({sz/1024:.1f} KB)")

    # Build backend/data/bio_v2.sqlite from exact schema.sql + seed_01..05.sql
    SQLITE_PATH.parent.mkdir(parents=True, exist_ok=True)
    if SQLITE_PATH.exists():
        SQLITE_PATH.unlink()

    con = sqlite3.connect(SQLITE_PATH)
    con.executescript((WORKER_DIR / "schema.sql").read_text(encoding="utf-8"))
    for path, _, _ in seed_specs:
        con.executescript(path.read_text(encoding="utf-8"))
    con.commit()

    # Strict v2.0 Verification Assertions directly against bio_v2.sqlite & SQL files!
    all_sql_text = "\n".join(p.read_text(encoding="utf-8") for p, _, _ in seed_specs)
    assert "PLH-" not in all_sql_text, "FORBIDDEN PLH- placeholder found in SQL seeds!"
    assert "is_synthetic" not in all_sql_text, "FORBIDDEN is_synthetic found in SQL seeds!"
    assert "bompon" not in all_sql_text.lower(), "FORBIDDEN bompon found in SQL seeds!"
    assert "progo" not in all_sql_text.lower(), "FORBIDDEN progo found in SQL seeds!"
    assert "inabif.brin.go.id" not in all_sql_text.lower(), "Dead host inabif found!"
    assert "inna.brin.go.id" not in all_sql_text.lower(), "Dead host inna found!"
    assert "sigap.menlhk.go.id" not in all_sql_text.lower(), "Dead host sigap found!"

    sp_cnt = con.execute("SELECT COUNT(*) FROM species").fetchone()[0]
    bc_cnt = con.execute("SELECT COUNT(*) FROM species WHERE has_barcode = 1 AND accession IS NOT NULL").fetchone()[0]
    no_photo_cnt = con.execute("SELECT COUNT(*) FROM species WHERE primary_photo_url IS NULL OR primary_photo_url = ''").fetchone()[0]
    occ_cnt = con.execute("SELECT COUNT(*) FROM occurrences").fetchone()[0]
    h3_r4 = con.execute("SELECT COUNT(*), SUM(occurrence_count) FROM h3_cells WHERE resolution = 4").fetchone()
    h3_r5 = con.execute("SELECT COUNT(*), SUM(occurrence_count) FROM h3_cells WHERE resolution = 5").fetchone()
    brin_cnt = con.execute("SELECT COUNT(*) FROM brin_datasets").fetchone()[0]
    pub_cnt = con.execute("SELECT COUNT(*) FROM id_publishers").fetchone()[0]
    src_cnt = con.execute("SELECT COUNT(*) FROM data_sources WHERE status_code = 200").fetchone()[0]
    lab_rows = con.execute("SELECT slug, region, photo_url, address, website_url, service_portal_url, news_reference_url, is_featured FROM genomic_labs ORDER BY sort_order").fetchall()

    assert sp_cnt >= 95, f"Too few species: {sp_cnt}"
    assert bc_cnt >= 60, f"Too few GenBank barcodes: {bc_cnt}"
    assert no_photo_cnt == 0, f"{no_photo_cnt} species missing photo!"
    assert h3_r4[1] == occ_cnt and h3_r5[1] == occ_cnt, f"H3 occurrence sum mismatch: r4={h3_r4[1]} r5={h3_r5[1]} occ={occ_cnt}"
    assert brin_cnt >= 50, f"Too few BRIN datasets: {brin_cnt}"
    assert pub_cnt >= 15, f"Too few ID publishers: {pub_cnt}"
    assert len(lab_rows) >= 15, f"Too few genomic labs: {len(lab_rows)}"

    # Verify #1 featured BRIN Cibinong ELSA lab & all lab WebP photos >= 400px
    assert lab_rows[0][0] == "brin-cibinong-elsa" and lab_rows[0][7] == 1
    assert lab_rows[0][5] == "https://elsa.brin.go.id"
    assert lab_rows[0][6] == "https://brin.go.id/news/119138/lab-sekuensing-brin-dukung-riset-berbasis-data-genom"

    labs_by_region: dict[str, int] = {"ID": 0, "ASEAN": 0, "GLOBAL": 0}
    for slug, reg, p_url, addr, web, _, _, _ in lab_rows:
        labs_by_region[reg] = labs_by_region.get(reg, 0) + 1
        assert addr and web, f"Missing address/website on lab {slug}"
        img_path = LAB_IMG_DIR / f"{slug}.webp"
        assert img_path.exists(), f"Missing lab photo file {img_path}"
        with Image.open(img_path) as im:
            assert im.width >= 400, f"Lab photo {slug} width {im.width} < 400"

    con.close()

    print("\n=== ALL V2.0 STRICT INVARIANTS PASSED ===")
    print(f"SQLite: {SQLITE_PATH} ({SQLITE_PATH.stat().st_size:,} bytes)")
    print(f"species={sp_cnt} | species_with_barcode={bc_cnt} | occurrences={occ_cnt}")
    print(f"h3_r4={h3_r4[0]} (sum_occ={h3_r4[1]}) | h3_r5={h3_r5[0]} (sum_occ={h3_r5[1]})")
    print(f"genomic_labs={len(lab_rows)} ({labs_by_region})")
    print(f"brin_datasets={brin_cnt} | id_publishers={pub_cnt} | data_sources={src_cnt}")
    print("SQL sizes:", {k: f"{v/1024:.1f} KB" for k, v in sizes.items()})


if __name__ == "__main__":
    main()
