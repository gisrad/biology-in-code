"""Build GeoParquet, Taxa JSON, Biogeography GeoJSON, and eDNA sample CSV for bio.transbulent.id.

Outputs written to `backend/data/`:
  - indonesia_occurrences.parquet
  - indonesia_h3_darkspot.parquet
  - indonesia_taxa.json
  - biogeography_lines.geojson
  - sample_edna_bompon_progo.csv

Usage:
  python data-pipeline/build_geoparquet.py
  python data-pipeline/build_geoparquet.py --live
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import time
from pathlib import Path
from typing import Any

import duckdb
import pyarrow as pa
import pyarrow.parquet as pq

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
DATA_DIR = PROJECT_ROOT / "backend" / "data"

if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from compute_h3_metrics import attach_h3_indices, compute_darkspot_grid  # noqa: E402
from fetch_indonesia_gbif import (  # noqa: E402
    build_curated_dataset,
    fetch_live_gbif_occurrences,
)


OCCURRENCES_SCHEMA = pa.schema(
    [
        ("occurrence_id", pa.string()),
        ("taxon_id", pa.string()),
        ("scientific_name", pa.string()),
        ("vernacular_name", pa.string()),
        ("kingdom", pa.string()),
        ("family", pa.string()),
        ("iucn_status", pa.string()),
        ("endemic_id", pa.bool_()),
        ("realm", pa.string()),
        ("province", pa.string()),
        ("island", pa.string()),
        ("lat", pa.float64()),
        ("lon", pa.float64()),
        ("elevation_m", pa.int32()),
        ("year", pa.int32()),
        ("basis_of_record", pa.string()),
        ("marker_gene", pa.string()),
        ("accession_id", pa.string()),
        ("bold_bin", pa.string()),
        ("h3_r4", pa.string()),
        ("h3_r5", pa.string()),
        ("h3_r6", pa.string()),
        ("env_heterogeneity", pa.float64()),
        ("root_depth_cm", pa.float64()),
        ("wood_density_g_cm3", pa.float64()),
        ("sla_cm2_g", pa.float64()),
        ("is_curated_baseline", pa.bool_()),
    ]
)

DARKSPOT_SCHEMA = pa.schema(
    [
        ("h3_index", pa.string()),
        ("resolution", pa.int32()),
        ("center_lat", pa.float64()),
        ("center_lon", pa.float64()),
        ("realm", pa.string()),
        ("region_label", pa.string()),
        ("observation_count", pa.int32()),
        ("species_richness", pa.int32()),
        ("mean_elevation_m", pa.float64()),
        ("elev_std_m", pa.float64()),
        ("env_heterogeneity", pa.float64()),
        ("darkspot_score", pa.float64()),
        ("priority_tier", pa.string()),
        ("is_synthetic", pa.bool_()),
    ]
)


def build_biogeography_geojson() -> dict[str, Any]:
    """Construct accurate Wallace, Weber, and Lydekker LineStrings + Sunda/Wallacea/Sahul polygons."""
    wallace_coords = [
        [115.65, -9.85],
        [115.72, -8.85],
        [115.80, -8.25],
        [116.55, -7.20],
        [117.35, -5.60],
        [117.85, -3.50],
        [118.25, -1.25],
        [118.70, 0.75],
        [119.25, 2.50],
        [119.80, 4.45],
        [120.30, 6.20],
    ]
    weber_coords = [
        [127.60, -10.40],
        [127.35, -8.75],
        [126.95, -7.10],
        [126.25, -5.45],
        [125.65, -3.85],
        [125.45, -2.10],
        [126.05, -0.45],
        [126.85, 1.35],
        [127.45, 3.30],
        [128.00, 5.20],
    ]
    lydekker_coords = [
        [133.40, -10.50],
        [132.85, -8.50],
        [132.45, -6.50],
        [132.10, -4.60],
        [130.95, -2.95],
        [129.65, -1.65],
        [129.25, -0.35],
        [129.55, 1.35],
        [130.15, 3.25],
        [130.70, 5.10],
    ]

    # Non-overlapping biogeographic realm polygons bounded cleanly along Wallace & Lydekker lines
    sunda_polygon = [
        [
            [94.80, 6.20],
            [94.80, -10.20],
            [115.65, -9.85],
            [115.72, -8.85],
            [115.80, -8.25],
            [116.55, -7.20],
            [117.35, -5.60],
            [117.85, -3.50],
            [118.25, -1.25],
            [118.70, 0.75],
            [119.25, 2.50],
            [119.80, 4.45],
            [120.30, 6.20],
            [94.80, 6.20],
        ]
    ]

    wallacea_polygon = [
        [
            [120.30, 6.20],
            [119.80, 4.45],
            [119.25, 2.50],
            [118.70, 0.75],
            [118.25, -1.25],
            [117.85, -3.50],
            [117.35, -5.60],
            [116.55, -7.20],
            [115.80, -8.25],
            [115.72, -8.85],
            [115.65, -9.85],
            [124.20, -11.20],
            [133.40, -10.50],
            [132.85, -8.50],
            [132.45, -6.50],
            [132.10, -4.60],
            [130.95, -2.95],
            [129.65, -1.65],
            [129.25, -0.35],
            [129.55, 1.35],
            [130.15, 3.25],
            [130.70, 5.10],
            [120.30, 6.20],
        ]
    ]

    sahul_polygon = [
        [
            [130.70, 5.10],
            [130.15, 3.25],
            [129.55, 1.35],
            [129.25, -0.35],
            [129.65, -1.65],
            [130.95, -2.95],
            [132.10, -4.60],
            [132.45, -6.50],
            [132.85, -8.50],
            [133.40, -10.50],
            [141.20, -10.50],
            [141.20, 1.50],
            [136.50, 4.20],
            [130.70, 5.10],
        ]
    ]

    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "id": "sunda_shelf",
                "properties": {
                    "feature_type": "realm",
                    "name": "Paparan Sunda",
                    "realm_key": "Sunda",
                    "description": "Paparan kontinental Eurasia (Sumatra, Kalimantan, Jawa, Bali) yang tersambung saat glasial Pleistosen.",
                },
                "geometry": {"type": "Polygon", "coordinates": sunda_polygon},
            },
            {
                "type": "Feature",
                "id": "wallacea",
                "properties": {
                    "feature_type": "realm",
                    "name": "Wallacea",
                    "realm_key": "Wallacea",
                    "description": "Zona transisi kepulauan laut dalam (Sulawesi, Nusa Tenggara, Maluku) dengan endemisitas fauna sangat tinggi.",
                },
                "geometry": {"type": "Polygon", "coordinates": wallacea_polygon},
            },
            {
                "type": "Feature",
                "id": "sahul_shelf",
                "properties": {
                    "feature_type": "realm",
                    "name": "Paparan Sahul",
                    "realm_key": "Sahul",
                    "description": "Paparan kontinental Australasia (Papua, Raja Ampat, Kepulauan Aru) berkarakter marsupial dan cenderawasih.",
                },
                "geometry": {"type": "Polygon", "coordinates": sahul_polygon},
            },
            {
                "type": "Feature",
                "id": "wallace_line",
                "properties": {
                    "feature_type": "line",
                    "name": "Garis Wallace",
                    "year": 1859,
                    "description": "Batas biogeografi klasik Alfred Russel Wallace di Selat Lombok dan Selat Makassar yang memisahkan Paparan Sunda dari Wallacea.",
                },
                "geometry": {"type": "LineString", "coordinates": wallace_coords},
            },
            {
                "type": "Feature",
                "id": "weber_line",
                "properties": {
                    "feature_type": "line",
                    "name": "Garis Weber",
                    "year": 1902,
                    "description": "Garis keseimbangan faunal Max Weber dengan rasio 50:50 unsur Oriental dan Australasia di perairan Maluku–Laut Banda.",
                },
                "geometry": {"type": "LineString", "coordinates": weber_coords},
            },
            {
                "type": "Feature",
                "id": "lydekker_line",
                "properties": {
                    "feature_type": "line",
                    "name": "Garis Lydekker",
                    "year": 1896,
                    "description": "Batas tepi barat Paparan Sahul yang memisahkan kepulauan Wallacea dari fauna Australasia di Papua dan Kepulauan Aru.",
                },
                "geometry": {"type": "LineString", "coordinates": lydekker_coords},
            },
        ],
    }


def build_edna_bompon_progo_rows() -> list[dict[str, Any]]:
    """Build 8 realistic eDNA metabarcoding stations along DAS Bompon & Sungai Progo."""
    stations = [
        {
            "station_id": "ST-01",
            "station_name": "Hulu Bompon Tengah",
            "lat": -7.532,
            "lon": 110.072,
            "habitat": "Hutan Pegunungan",
            "taxa": [
                ("Shorea leprosula", 1920),
                ("Dipterocarpus hasseltii", 1240),
                ("Phalaenopsis amabilis", 610),
                ("Ficus benjamina", 880),
                ("Bambusa blumeana", 540),
                ("Rasbora lateristriata", 490),
                ("Tor tambra", 340),
                ("Barbodes binotatus", 240),
                ("Pteropus vampyrus", 140),
            ],
        },
        {
            "station_id": "ST-02",
            "station_name": "Sub-DAS Bompon Lereng Barat",
            "lat": -7.548,
            "lon": 110.064,
            "habitat": "Agroforestri Lereng",
            "taxa": [
                ("Albizia chinensis", 1680),
                ("Bambusa blumeana", 1320),
                ("Ficus benjamina", 940),
                ("Shorea leprosula", 690),
                ("Rasbora lateristriata", 720),
                ("Barbodes binotatus", 560),
                ("Tor tambra", 210),
                ("Pteropus vampyrus", 190),
            ],
        },
        {
            "station_id": "ST-03",
            "station_name": "Outlet Cekungan Bompon",
            "lat": -7.569,
            "lon": 110.088,
            "habitat": "Riparian Dataran Rendah",
            "taxa": [
                ("Bambusa blumeana", 1420),
                ("Albizia chinensis", 1180),
                ("Ficus benjamina", 760),
                ("Rasbora lateristriata", 1040),
                ("Barbodes binotatus", 920),
                ("Channa striata", 410),
                ("Oreochromis niloticus", 320),
                ("Anguilla bicolor", 150),
            ],
        },
        {
            "station_id": "ST-04",
            "station_name": "Hulu Sungai Progo (Kranggan)",
            "lat": -7.365,
            "lon": 110.218,
            "habitat": "Hutan Hulu Vulkanik",
            "taxa": [
                ("Dipterocarpus hasseltii", 1580),
                ("Shorea leprosula", 1410),
                ("Phalaenopsis amabilis", 740),
                ("Ficus benjamina", 830),
                ("Tor tambra", 860),
                ("Rasbora lateristriata", 680),
                ("Barbodes binotatus", 390),
                ("Pteropus vampyrus", 210),
            ],
        },
        {
            "station_id": "ST-05",
            "station_name": "Progo Tengah (Borobudur–Muntilan)",
            "lat": -7.608,
            "lon": 110.214,
            "habitat": "Riparian Pertanian",
            "taxa": [
                ("Albizia chinensis", 1340),
                ("Bambusa blumeana", 1190),
                ("Barbodes binotatus", 1120),
                ("Rasbora lateristriata", 840),
                ("Oreochromis niloticus", 790),
                ("Channa striata", 520),
                ("Ficus benjamina", 460),
            ],
        },
        {
            "station_id": "ST-06",
            "station_name": "Pertemuan Progo–Elo",
            "lat": -7.632,
            "lon": 110.236,
            "habitat": "Koridor Sungai Sedang",
            "taxa": [
                ("Barbodes binotatus", 1260),
                ("Oreochromis niloticus", 1140),
                ("Rasbora lateristriata", 780),
                ("Channa striata", 710),
                ("Bambusa blumeana", 890),
                ("Albizia chinensis", 640),
                ("Anguilla bicolor", 380),
                ("Ficus benjamina", 310),
            ],
        },
        {
            "station_id": "ST-07",
            "station_name": "Hilir Progo (Sentolo–Srandakan)",
            "lat": -7.884,
            "lon": 110.232,
            "habitat": "Dataran Aluvial Hilir",
            "taxa": [
                ("Oreochromis niloticus", 1620),
                ("Channa striata", 1180),
                ("Anguilla bicolor", 940),
                ("Barbodes binotatus", 680),
                ("Avicennia marina", 490),
                ("Bambusa blumeana", 420),
                ("Intsia bijuga", 270),
            ],
        },
        {
            "station_id": "ST-08",
            "station_name": "Estuari Muara Progo (Trisik)",
            "lat": -7.976,
            "lon": 110.203,
            "habitat": "Estuari & Mangrove Pantai",
            "taxa": [
                ("Rhizophora mucronata", 2140),
                ("Avicennia marina", 1860),
                ("Anguilla bicolor", 1240),
                ("Intsia bijuga", 620),
                ("Channa striata", 430),
                ("Oreochromis niloticus", 390),
                ("Pteropus vampyrus", 180),
            ],
        },
    ]

    rows: list[dict[str, Any]] = []
    for st in stations:
        for taxon_name, reads in st["taxa"]:
            rows.append(
                {
                    "station_id": st["station_id"],
                    "station_name": st["station_name"],
                    "lat": st["lat"],
                    "lon": st["lon"],
                    "habitat": st["habitat"],
                    "taxon_name": taxon_name,
                    "reads": reads,
                }
            )
    return rows


def write_parquet_table(rows: list[dict[str, Any]], schema: pa.Schema, out_path: Path) -> None:
    """Write list-of-dicts strictly adhering to an explicit PyArrow schema."""
    columns = {field.name: [row.get(field.name) for row in rows] for field in schema}
    table = pa.Table.from_pydict(columns, schema=schema)
    pq.write_table(table, out_path, compression="zstd")


def verify_with_duckdb(occ_path: Path, darkspot_path: Path) -> dict[str, Any]:
    """Benchmark and validate both Parquet artifacts using DuckDB."""
    con = duckdb.connect(":memory:")
    t0 = time.perf_counter()
    occ_summary = con.execute(
        f"""
        SELECT
            COUNT(*) AS total_rows,
            COUNT(DISTINCT taxon_id) AS unique_taxa,
            MIN(lat) AS min_lat, MAX(lat) AS max_lat,
            MIN(lon) AS min_lon, MAX(lon) AS max_lon,
            MIN(elevation_m) AS min_elev, MAX(elevation_m) AS max_elev,
            SUM(CASE WHEN is_curated_baseline THEN 1 ELSE 0 END) AS curated_rows
        FROM read_parquet('{occ_path.as_posix()}')
        """
    ).fetchone()
    t1 = time.perf_counter()

    ds_summary = con.execute(
        f"""
        SELECT
            resolution,
            COUNT(*) AS cell_count,
            SUM(observation_count) AS total_obs,
            MAX(observation_count) AS n_max,
            SUM(CASE WHEN priority_tier = 'Critical' THEN 1 ELSE 0 END) AS critical_cnt,
            SUM(CASE WHEN priority_tier = 'High' THEN 1 ELSE 0 END) AS high_cnt,
            SUM(CASE WHEN is_synthetic THEN 1 ELSE 0 END) AS synthetic_cnt,
            ROUND(AVG(darkspot_score), 4) AS mean_score
        FROM read_parquet('{darkspot_path.as_posix()}')
        GROUP BY resolution
        ORDER BY resolution
        """
    ).fetchall()
    t2 = time.perf_counter()

    con.close()
    return {
        "occ_query_ms": round((t1 - t0) * 1000.0, 2),
        "darkspot_query_ms": round((t2 - t1) * 1000.0, 2),
        "occ_summary": occ_summary,
        "ds_summary": ds_summary,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Build GeoParquet & JSON artifacts for bio.transbulent.id")
    parser.add_argument("--live", action="store_true", help="Also query live GBIF API and append live occurrences")
    parser.add_argument("--live-limit", type=int, default=20, help="Max live GBIF records per taxon in --live mode")
    args = parser.parse_args()

    DATA_DIR.mkdir(parents=True, exist_ok=True)

    taxa_records, occurrences = build_curated_dataset()

    if args.live:
        live_rows = fetch_live_gbif_occurrences(limit_per_taxon=args.live_limit)
        print(f"[live-gbif] fetched {len(live_rows)} georeferenced records from GBIF Indonesia")
        occurrences.extend(live_rows)

    attach_h3_indices(occurrences)
    occurrences.sort(key=lambda r: (r["realm"], r["taxon_id"], r["h3_r5"], r["occurrence_id"]))

    darkspot_rows = compute_darkspot_grid(occurrences, resolutions=(4, 5, 6))

    occ_path = DATA_DIR / "indonesia_occurrences.parquet"
    darkspot_path = DATA_DIR / "indonesia_h3_darkspot.parquet"
    taxa_path = DATA_DIR / "indonesia_taxa.json"
    biogeo_path = DATA_DIR / "biogeography_lines.geojson"
    edna_path = DATA_DIR / "sample_edna_bompon_progo.csv"

    write_parquet_table(occurrences, OCCURRENCES_SCHEMA, occ_path)
    write_parquet_table(darkspot_rows, DARKSPOT_SCHEMA, darkspot_path)

    with taxa_path.open("w", encoding="utf-8") as f:
        json.dump(taxa_records, f, ensure_ascii=False, indent=2)

    with biogeo_path.open("w", encoding="utf-8") as f:
        json.dump(build_biogeography_geojson(), f, ensure_ascii=False, indent=2)

    edna_rows = build_edna_bompon_progo_rows()
    with edna_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=["station_id", "station_name", "lat", "lon", "habitat", "taxon_name", "reads"],
        )
        writer.writeheader()
        writer.writerows(edna_rows)

    bench = verify_with_duckdb(occ_path, darkspot_path)
    print(f"[build_geoparquet] Wrote {occ_path} ({len(occurrences)} rows)")
    print(f"[build_geoparquet] Wrote {darkspot_path} ({len(darkspot_rows)} rows)")
    print(f"[build_geoparquet] Wrote {taxa_path} ({len(taxa_records)} taxa)")
    print(f"[build_geoparquet] Wrote {biogeo_path} (6 features)")
    print(f"[build_geoparquet] Wrote {edna_path} ({len(edna_rows)} rows across 8 stations)")
    print(
        f"[duckdb-verify] occurrences={bench['occ_query_ms']} ms | "
        f"darkspot={bench['darkspot_query_ms']} ms"
    )
    print(f"[duckdb-occ] {bench['occ_summary']}")
    for row in bench["ds_summary"]:
        print(
            f"[duckdb-h3] res={row[0]} cells={row[1]} obs={row[2]} n_max={row[3]} "
            f"critical={row[4]} high={row[5]} synthetic={row[6]} mean_D={row[7]}"
        )


if __name__ == "__main__":
    main()
