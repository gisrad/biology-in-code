"""Export a compact, deterministic Cloudflare Worker Edge JSON bundle for bio.transbulent.id.

Reads canonical artifacts from `backend/data/`:
  - indonesia_occurrences.parquet
  - indonesia_h3_darkspot.parquet
  - indonesia_taxa.json
  - biogeography_lines.geojson
  - sample_edna_bompon_progo.csv

Writes:
  - worker/src/data/edge_bundle.json (< 800 KB uncompressed)

Usage:
  python data-pipeline/export_edge_bundle.py
"""

from __future__ import annotations

import gzip
import json
from pathlib import Path
from typing import Any

import duckdb

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
DATA_DIR = PROJECT_ROOT / "backend" / "data"
OUT_PATH = PROJECT_ROOT / "worker" / "src" / "data" / "edge_bundle.json"

MAX_UNCOMPRESSED_BYTES = 800 * 1024  # 800 KB budget

REALMS_LUT = ["Sunda", "Wallacea", "Sahul"]
TIERS_LUT = ["Critical", "High", "Moderate", "Surveyed"]


def build_edge_bundle() -> dict[str, Any]:
    occ_path = DATA_DIR / "indonesia_occurrences.parquet"
    ds_path = DATA_DIR / "indonesia_h3_darkspot.parquet"
    taxa_path = DATA_DIR / "indonesia_taxa.json"
    biogeo_path = DATA_DIR / "biogeography_lines.geojson"
    edna_path = DATA_DIR / "sample_edna_bompon_progo.csv"

    taxa: list[dict[str, Any]] = json.loads(taxa_path.read_text(encoding="utf-8"))
    biogeography: dict[str, Any] = json.loads(biogeo_path.read_text(encoding="utf-8"))
    edna_sample_csv: str = edna_path.read_text(encoding="utf-8")

    # Verify PLH- / PLH-BOLD: prefixes across all 24 taxa
    assert len(taxa) == 24, f"Expected 24 taxa, got {len(taxa)}"
    for t in taxa:
        assert str(t["accession_id"]).startswith("PLH-"), f"Missing PLH- on {t['taxon_id']}"
        assert str(t["bold_bin"]).startswith("PLH-BOLD:"), f"Missing PLH-BOLD: on {t['taxon_id']}"

    taxa_idx_by_id = {t["taxon_id"]: idx for idx, t in enumerate(taxa)}
    taxa_idx_by_sci = {t["scientific_name"]: idx for idx, t in enumerate(taxa)}
    realm_to_i = {v: i for i, v in enumerate(REALMS_LUT)}
    tier_to_i = {v: i for i, v in enumerate(TIERS_LUT)}

    con = duckdb.connect(":memory:")
    con.execute(f"CREATE VIEW occurrences AS SELECT * FROM read_parquet('{occ_path.as_posix()}')")
    con.execute(f"CREATE VIEW h3_darkspot AS SELECT * FROM read_parquet('{ds_path.as_posix()}')")

    # 1. Precomputed darkspot tuple arrays per resolution with lookup tables
    raw_darkspot_rows: dict[int, list[tuple[Any, ...]]] = {}
    region_set: set[str] = set()

    for res in (4, 5, 6):
        h3_col = f"h3_r{res}"
        rows = con.execute(
            f"""
            WITH top_sp AS (
                SELECT
                    {h3_col} AS h3_index,
                    scientific_name AS top_species
                FROM occurrences
                GROUP BY {h3_col}, scientific_name
                QUALIFY ROW_NUMBER() OVER (
                    PARTITION BY {h3_col} ORDER BY COUNT(*) DESC, scientific_name ASC
                ) = 1
            )
            SELECT
                d.h3_index,
                d.center_lat,
                d.center_lon,
                d.realm,
                d.region_label,
                d.observation_count,
                d.species_richness,
                d.mean_elevation_m,
                d.elev_std_m,
                d.env_heterogeneity,
                d.darkspot_score,
                d.priority_tier,
                COALESCE(d.is_synthetic, FALSE) AS is_synthetic,
                t.top_species
            FROM h3_darkspot d
            LEFT JOIN top_sp t ON d.h3_index = t.h3_index
            WHERE d.resolution = {res}
            ORDER BY d.darkspot_score DESC, d.h3_index ASC
            """
        ).fetchall()
        raw_darkspot_rows[res] = rows
        for r in rows:
            region_set.add(str(r[4]))

    regions_lut = sorted(region_set)
    region_to_i = {v: i for i, v in enumerate(regions_lut)}

    darkspot_arrays: dict[str, list[list[Any]]] = {}
    h3_cell_idx_map: dict[int, dict[str, int]] = {}

    for res in (4, 5, 6):
        cells: list[list[Any]] = []
        idx_map: dict[str, int] = {}
        total_obs = 0
        for idx, r in enumerate(raw_darkspot_rows[res]):
            h3_index = str(r[0])
            obs_cnt = int(r[5])
            total_obs += obs_cnt
            idx_map[h3_index] = idx
            top_sp_idx = taxa_idx_by_sci[str(r[13])] if r[13] is not None else -1
            cells.append(
                [
                    h3_index,
                    round(float(r[1]), 4),
                    round(float(r[2]), 4),
                    realm_to_i[str(r[3])],
                    region_to_i[str(r[4])],
                    obs_cnt,
                    int(r[6]),
                    round(float(r[7]), 1),
                    round(float(r[8]), 1),
                    round(float(r[9]), 4),
                    round(float(r[10]), 4),
                    tier_to_i[str(r[11])],
                    1 if bool(r[12]) else 0,
                    top_sp_idx,
                ]
            )

        assert total_obs == 2400, f"R{res} SUM(observation_count)={total_obs} != 2400"
        darkspot_arrays[f"r{res}"] = cells
        h3_cell_idx_map[res] = idx_map

    # 2. Compact tuple-encoded occurrences with dictionary lookup tables
    occ_rows = con.execute(
        """
        SELECT
            occurrence_id,
            taxon_id,
            realm,
            province,
            island,
            lat,
            lon,
            elevation_m,
            year,
            basis_of_record,
            h3_r4,
            h3_r5,
            h3_r6,
            env_heterogeneity,
            root_depth_cm,
            wood_density_g_cm3,
            sla_cm2_g
        FROM occurrences
        ORDER BY occurrence_id ASC
        """
    ).fetchall()
    con.close()

    assert len(occ_rows) == 2400, f"Expected 2400 occurrences, got {len(occ_rows)}"

    provinces_lut: list[str] = sorted({str(r[3]) for r in occ_rows})
    islands_lut: list[str] = sorted({str(r[4]) for r in occ_rows})
    basis_lut: list[str] = sorted({str(r[9]) for r in occ_rows})

    prov_to_i = {v: i for i, v in enumerate(provinces_lut)}
    isl_to_i = {v: i for i, v in enumerate(islands_lut)}
    basis_to_i = {v: i for i, v in enumerate(basis_lut)}

    compact_rows: list[list[Any]] = []
    for r in occ_rows:
        occ_num = int(str(r[0]).split("-")[-1])
        compact_rows.append(
            [
                occ_num,
                taxa_idx_by_id[str(r[1])],
                realm_to_i[str(r[2])],
                prov_to_i[str(r[3])],
                isl_to_i[str(r[4])],
                round(float(r[5]), 4),
                round(float(r[6]), 4),
                int(r[7]),
                int(r[8]),
                basis_to_i[str(r[9])],
                h3_cell_idx_map[4][str(r[10])],
                h3_cell_idx_map[5][str(r[11])],
                h3_cell_idx_map[6][str(r[12])],
                round(float(r[13]), 4),
                round(float(r[14]), 1) if r[14] is not None else None,
                round(float(r[15]), 3) if r[15] is not None else None,
                round(float(r[16]), 1) if r[16] is not None else None,
            ]
        )

    return {
        "schema_version": "1.0.0",
        "provenance": "curated_geoparquet",
        "taxa": taxa,
        "occurrences": {
            "id_prefix": "BIOID-",
            "id_pad": 6,
            "columns": [
                "occ_num",
                "taxon_idx",
                "realm_idx",
                "province_idx",
                "island_idx",
                "lat",
                "lon",
                "elevation_m",
                "year",
                "basis_idx",
                "r4_idx",
                "r5_idx",
                "r6_idx",
                "env_heterogeneity",
                "root_depth_cm",
                "wood_density_g_cm3",
                "sla_cm2_g",
            ],
            "lookups": {
                "realms": REALMS_LUT,
                "provinces": provinces_lut,
                "islands": islands_lut,
                "basis_of_record": basis_lut,
            },
            "rows": compact_rows,
        },
        "darkspot": {
            "columns": [
                "h3_index",
                "center_lat",
                "center_lon",
                "realm_idx",
                "region_idx",
                "observation_count",
                "species_richness",
                "mean_elevation_m",
                "elev_std_m",
                "env_heterogeneity",
                "darkspot_score",
                "tier_idx",
                "is_synthetic",
                "top_species_idx",
            ],
            "lookups": {
                "realms": REALMS_LUT,
                "regions": regions_lut,
                "tiers": TIERS_LUT,
            },
            "r4": darkspot_arrays["r4"],
            "r5": darkspot_arrays["r5"],
            "r6": darkspot_arrays["r6"],
        },
        "biogeography": biogeography,
        "edna_sample_csv": edna_sample_csv,
    }


def main() -> None:
    bundle = build_edge_bundle()
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(bundle, ensure_ascii=False, separators=(",", ":"))
    raw_bytes = payload.encode("utf-8")
    gz_bytes = gzip.compress(raw_bytes, compresslevel=9)

    OUT_PATH.write_bytes(raw_bytes)

    raw_kb = len(raw_bytes) / 1024.0
    gz_kb = len(gz_bytes) / 1024.0
    assert len(raw_bytes) < MAX_UNCOMPRESSED_BYTES, (
        f"Bundle too large: {raw_kb:.1f} KB >= {MAX_UNCOMPRESSED_BYTES / 1024:.0f} KB"
    )

    print(f"[export_edge_bundle] Wrote {OUT_PATH}")
    print(f"[export_edge_bundle] Size: {len(raw_bytes):,} bytes ({raw_kb:.1f} KB raw | {gz_kb:.1f} KB gzip)")
    print(
        f"[export_edge_bundle] taxa={len(bundle['taxa'])} | "
        f"occurrences={len(bundle['occurrences']['rows'])} | "
        f"darkspot r4={len(bundle['darkspot']['r4'])} "
        f"r5={len(bundle['darkspot']['r5'])} "
        f"r6={len(bundle['darkspot']['r6'])} | "
        f"biogeography_features={len(bundle['biogeography']['features'])}"
    )
    for res_key in ("r4", "r5", "r6"):
        cells = bundle["darkspot"][res_key]
        obs_sum = sum(c[5] for c in cells)
        syn_cnt = sum(1 for c in cells if c[12] == 1)
        print(f"[export_edge_bundle] {res_key}: cells={len(cells)} SUM(obs)={obs_sum} synthetic={syn_cnt}")


if __name__ == "__main__":
    main()
