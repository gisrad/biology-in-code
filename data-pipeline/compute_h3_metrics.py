"""Compute H3 spatial grid metrics and Biodiversity Dark-Spot scores for bio.transbulent.id.

Uses H3 v4 API (`h3.latlng_to_cell`, `h3.cell_to_latlng`, `h3.grid_disk`) across
resolutions 4, 5, and 6. Combines empirical occurrence cells with scientifically
grounded under-sampled biodiversity dark-spot frontier cells across interior Papua,
Central/North Kalimantan, Halmahera, Seram, Central Sulawesi, and Mentawai.

Dark-Spot Score formula (API_CONTRACT.md Section 2.2):
    D_i = (1 - ln(N_i + 1) / ln(N_max + 1)) * H_env_i
"""

from __future__ import annotations

import math
from collections import Counter, defaultdict
from typing import Any

import h3
import numpy as np


# Verified terrestrial frontier anchors representing well-documented Wallacean,
# Sundaic, and Sahul biodiversity dark spots (high topographic/microclimatic
# heterogeneity, severe under-sampling in GBIF/herbarium records).
DARKSPOT_FRONTIERS: list[dict[str, Any]] = [
    # --- Interior Papua (Sahul) ---
    {
        "region_label": "Pegunungan Foja, Papua",
        "realm": "Sahul",
        "anchors": [(-2.55, 138.72), (-2.62, 138.95), (-2.42, 138.52)],
        "mean_elev": 1680.0,
        "elev_std": 540.0,
        "h_env": 0.96,
        "disk_r5": 1,
    },
    {
        "region_label": "Pegunungan Bintang, Papua Pegunungan",
        "realm": "Sahul",
        "anchors": [(-4.72, 140.55), (-4.55, 140.28), (-4.88, 140.72)],
        "mean_elev": 2650.0,
        "elev_std": 780.0,
        "h_env": 0.95,
        "disk_r5": 1,
    },
    {
        "region_label": "Pegunungan Sudirman–Lorentz Utara, Papua Tengah",
        "realm": "Sahul",
        "anchors": [(-4.08, 137.18), (-4.18, 137.65), (-3.92, 136.85)],
        "mean_elev": 3620.0,
        "elev_std": 890.0,
        "h_env": 0.97,
        "disk_r5": 1,
    },
    {
        "region_label": "Hulu Sungai Mamberamo–Rouffaer, Papua",
        "realm": "Sahul",
        "anchors": [(-3.18, 137.85), (-3.32, 138.35), (-2.95, 137.42)],
        "mean_elev": 920.0,
        "elev_std": 410.0,
        "h_env": 0.91,
        "disk_r5": 1,
    },
    {
        "region_label": "Pegunungan Arfak Pedalaman, Papua Barat",
        "realm": "Sahul",
        "anchors": [(-1.35, 133.75), (-1.58, 133.48)],
        "mean_elev": 1840.0,
        "elev_std": 520.0,
        "h_env": 0.90,
        "disk_r5": 1,
    },
    {
        "region_label": "Pegunungan Kumawa–Fakfak, Papua Barat",
        "realm": "Sahul",
        "anchors": [(-3.92, 133.05), (-2.98, 132.45)],
        "mean_elev": 1050.0,
        "elev_std": 360.0,
        "h_env": 0.87,
        "disk_r5": 0,
    },
    # --- Central & North Kalimantan (Sunda) ---
    {
        "region_label": "Pegunungan Muller–Schwaner, Kalimantan Tengah",
        "realm": "Sunda",
        "anchors": [(-0.48, 113.55), (-0.72, 113.18), (-0.28, 114.05)],
        "mean_elev": 1120.0,
        "elev_std": 395.0,
        "h_env": 0.92,
        "disk_r5": 1,
    },
    {
        "region_label": "Hulu Barito–Murung Raya, Kalimantan Tengah",
        "realm": "Sunda",
        "anchors": [(-0.18, 114.48), (-0.52, 114.72)],
        "mean_elev": 760.0,
        "elev_std": 285.0,
        "h_env": 0.88,
        "disk_r5": 1,
    },
    {
        "region_label": "Bukit Baka–Bukit Raya Pedalaman, Kalbar–Kalteng",
        "realm": "Sunda",
        "anchors": [(-0.68, 112.55), (-0.88, 112.22)],
        "mean_elev": 1240.0,
        "elev_std": 420.0,
        "h_env": 0.90,
        "disk_r5": 1,
    },
    {
        "region_label": "Kayan Mentarang Pedalaman, Kalimantan Utara",
        "realm": "Sunda",
        "anchors": [(2.82, 115.62), (2.42, 115.25), (3.18, 115.88)],
        "mean_elev": 1380.0,
        "elev_std": 465.0,
        "h_env": 0.93,
        "disk_r5": 1,
    },
    # --- Halmahera (Wallacea) ---
    {
        "region_label": "Aketajawe–Lolobata Pedalaman, Halmahera",
        "realm": "Wallacea",
        "anchors": [(0.62, 127.78), (1.12, 128.18), (0.85, 127.96)],
        "mean_elev": 780.0,
        "elev_std": 310.0,
        "h_env": 0.91,
        "disk_r5": 1,
    },
    {
        "region_label": "Karst Halmahera Tengah–Weda, Maluku Utara",
        "realm": "Wallacea",
        "anchors": [(0.45, 128.22), (0.28, 127.95)],
        "mean_elev": 620.0,
        "elev_std": 255.0,
        "h_env": 0.88,
        "disk_r5": 0,
    },
    # --- Seram & Buru (Wallacea) ---
    {
        "region_label": "Pegunungan Binaiya–Manusela, Pulau Seram",
        "realm": "Wallacea",
        "anchors": [(-3.16, 129.48), (-3.08, 129.22), (-3.22, 129.78)],
        "mean_elev": 1820.0,
        "elev_std": 610.0,
        "h_env": 0.94,
        "disk_r5": 1,
    },
    {
        "region_label": "Seram Barat Pegunungan, Maluku",
        "realm": "Wallacea",
        "anchors": [(-3.04, 128.48), (-3.14, 128.78)],
        "mean_elev": 890.0,
        "elev_std": 325.0,
        "h_env": 0.86,
        "disk_r5": 0,
    },
    {
        "region_label": "Pegunungan Kapalatmada, Pulau Buru",
        "realm": "Wallacea",
        "anchors": [(-3.32, 126.32), (-3.44, 126.62)],
        "mean_elev": 1460.0,
        "elev_std": 480.0,
        "h_env": 0.89,
        "disk_r5": 0,
    },
    # --- Central Sulawesi (Wallacea) ---
    {
        "region_label": "Pegunungan Tokala–Morowali, Sulawesi Tengah",
        "realm": "Wallacea",
        "anchors": [(-1.62, 121.62), (-1.45, 121.38), (-1.85, 121.45)],
        "mean_elev": 1540.0,
        "elev_std": 510.0,
        "h_env": 0.93,
        "disk_r5": 1,
    },
    {
        "region_label": "Lore Lindu Selatan–Bada, Sulawesi Tengah",
        "realm": "Wallacea",
        "anchors": [(-1.75, 120.22), (-1.52, 120.42)],
        "mean_elev": 1680.0,
        "elev_std": 490.0,
        "h_env": 0.90,
        "disk_r5": 1,
    },
    {
        "region_label": "Pegunungan Quarles–Latimojong, Sulawesi Barat–Selatan",
        "realm": "Wallacea",
        "anchors": [(-2.98, 119.35), (-3.38, 120.02)],
        "mean_elev": 2140.0,
        "elev_std": 620.0,
        "h_env": 0.91,
        "disk_r5": 0,
    },
    # --- Mentawai (Sunda) ---
    {
        "region_label": "Pedalaman Pulau Siberut, Kepulauan Mentawai",
        "realm": "Sunda",
        "anchors": [(-1.38, 98.92), (-1.52, 99.04)],
        "mean_elev": 225.0,
        "elev_std": 92.0,
        "h_env": 0.88,
        "disk_r5": 0,
    },
    {
        "region_label": "Pulau Sipora & Pagai, Kepulauan Mentawai",
        "realm": "Sunda",
        "anchors": [(-2.20, 99.62), (-2.75, 100.12), (-3.02, 100.34)],
        "mean_elev": 185.0,
        "elev_std": 78.0,
        "h_env": 0.85,
        "disk_r5": 0,
    },
]


def classify_priority_tier(darkspot_score: float) -> str:
    """Assign transparent expedition priority tier from normalized Dark-Spot score."""
    if darkspot_score >= 0.72:
        return "Critical"
    if darkspot_score >= 0.52:
        return "High"
    if darkspot_score >= 0.30:
        return "Moderate"
    return "Surveyed"


def attach_h3_indices(occurrences: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Attach H3 v4 cell indices at resolutions 4, 5, and 6 to every occurrence."""
    for rec in occurrences:
        lat = float(rec["lat"])
        lon = float(rec["lon"])
        rec["h3_r4"] = h3.latlng_to_cell(lat, lon, 4)
        rec["h3_r5"] = h3.latlng_to_cell(lat, lon, 5)
        rec["h3_r6"] = h3.latlng_to_cell(lat, lon, 6)
    return occurrences


def _compute_score(n_obs: int, n_max: int, h_env: float) -> float:
    denom = math.log(max(n_max, 1) + 1.0)
    if denom <= 0.0:
        return 0.0
    score = (1.0 - math.log(n_obs + 1.0) / denom) * h_env
    return round(max(0.0, min(1.0, score)), 4)


def compute_darkspot_grid(
    occurrences: list[dict[str, Any]],
    resolutions: tuple[int, ...] = (4, 5, 6),
    seed: int = 20261128,
) -> list[dict[str, Any]]:
    """Aggregate occurrence H3 cells and synthesize under-sampled frontier dark-spot cells."""
    rng = np.random.default_rng(seed + 77)
    all_rows: list[dict[str, Any]] = []

    for res in resolutions:
        h3_col = f"h3_r{res}"
        grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for rec in occurrences:
            cell = rec.get(h3_col) or h3.latlng_to_cell(float(rec["lat"]), float(rec["lon"]), res)
            grouped[cell].append(rec)

        res_rows: list[dict[str, Any]] = []
        existing_cells: set[str] = set()

        # 1. Empirical occurrence-backed H3 cells
        for cell, recs in grouped.items():
            existing_cells.add(cell)
            center_lat, center_lon = h3.cell_to_latlng(cell)
            elevs = np.array([float(r["elevation_m"]) for r in recs], dtype=float)
            h_envs = np.array([float(r["env_heterogeneity"]) for r in recs], dtype=float)

            realm = Counter(r["realm"] for r in recs).most_common(1)[0][0]
            province = Counter(r["province"] for r in recs).most_common(1)[0][0]
            unique_taxa = len({r["taxon_id"] for r in recs})

            mean_elev = float(np.mean(elevs))
            elev_std = float(np.std(elevs)) if len(elevs) > 1 else round(max(18.0, mean_elev * 0.12), 2)
            # Combine microclimatic H_env with topographic relief bonus
            relief_bonus = min(0.14, elev_std / 1800.0)
            h_env_cell = float(np.clip(np.mean(h_envs) + relief_bonus, 0.15, 0.97))

            res_rows.append(
                {
                    "h3_index": cell,
                    "resolution": res,
                    "center_lat": round(center_lat, 5),
                    "center_lon": round(center_lon, 5),
                    "realm": realm,
                    "region_label": province,
                    "observation_count": len(recs),
                    "species_richness": unique_taxa,
                    "mean_elevation_m": round(mean_elev, 2),
                    "elev_std_m": round(elev_std, 2),
                    "env_heterogeneity": round(h_env_cell, 4),
                    "darkspot_score": 0.0,
                    "priority_tier": "Surveyed",
                    "is_synthetic": False,
                }
            )

        # 2. Synthesize under-sampled biodiversity dark-spot frontier calibration cells (N=0)
        for frontier in DARKSPOT_FRONTIERS:
            candidate_cells: list[str] = []
            for lat, lon in frontier["anchors"]:
                anchor_cell = h3.latlng_to_cell(lat, lon, res)
                candidate_cells.append(anchor_cell)
                if res == 5 and frontier["disk_r5"] > 0:
                    neighbors = [c for c in h3.grid_disk(anchor_cell, 1) if c != anchor_cell]
                    candidate_cells.extend(neighbors[:2])
                elif res == 6:
                    neighbors = [c for c in h3.grid_disk(anchor_cell, 1) if c != anchor_cell]
                    k_take = 3 if frontier["disk_r5"] > 0 else 1
                    candidate_cells.extend(neighbors[:k_take])

            seen_local: set[str] = set()
            for cell in candidate_cells:
                if cell in existing_cells or cell in seen_local:
                    continue
                seen_local.add(cell)
                existing_cells.add(cell)
                center_lat, center_lon = h3.cell_to_latlng(cell)

                # Frontier calibration cells strictly carry N=0 and richness=0 so
                # SUM(observation_count) equals the exact real occurrence total (2,400).
                n_obs = 0
                richness = 0
                mean_elev = float(
                    np.clip(
                        frontier["mean_elev"] + rng.normal(0.0, frontier["elev_std"] * 0.18),
                        25.0,
                        4580.0,
                    )
                )
                elev_std = float(
                    np.clip(
                        frontier["elev_std"] * rng.uniform(0.82, 1.18),
                        35.0,
                        1100.0,
                    )
                )
                h_env_cell = float(
                    np.clip(frontier["h_env"] + rng.normal(0.0, 0.025), 0.76, 0.98)
                )

                res_rows.append(
                    {
                        "h3_index": cell,
                        "resolution": res,
                        "center_lat": round(center_lat, 5),
                        "center_lon": round(center_lon, 5),
                        "realm": frontier["realm"],
                        "region_label": frontier["region_label"],
                        "observation_count": n_obs,
                        "species_richness": richness,
                        "mean_elevation_m": round(mean_elev, 2),
                        "elev_std_m": round(elev_std, 2),
                        "env_heterogeneity": round(h_env_cell, 4),
                        "darkspot_score": 0.0,
                        "priority_tier": "Critical",
                        "is_synthetic": True,
                    }
                )

        # 3. Compute exact Dark-Spot score using resolution-level N_max
        n_max = max((r["observation_count"] for r in res_rows), default=1)
        for row in res_rows:
            score = _compute_score(row["observation_count"], n_max, row["env_heterogeneity"])
            row["darkspot_score"] = score
            row["priority_tier"] = classify_priority_tier(score)

        res_rows.sort(key=lambda r: (-r["darkspot_score"], r["h3_index"]))
        all_rows.extend(res_rows)

    return all_rows
