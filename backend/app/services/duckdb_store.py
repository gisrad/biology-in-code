"""Parameterized DuckDB analytical store over GeoParquet and JSON biodiversity artifacts."""

from __future__ import annotations

import json
import math
import re
import threading
from pathlib import Path
from typing import Any, Optional

import duckdb
import h3

from app.config import DATA_DIR

H3_COL_MAP: dict[int, str] = {4: "h3_r4", 5: "h3_r5", 6: "h3_r6"}

REALM_ORDER = ["Sunda", "Wallacea", "Sahul"]
REALM_LABELS: dict[str, str] = {
    "Sunda": "Paparan Sunda (Sumatra, Jawa, Kalimantan, Bali)",
    "Wallacea": "Wallacea (Sulawesi, Nusa Tenggara, Maluku)",
    "Sahul": "Paparan Sahul (Papua, Kepulauan Aru, Raja Ampat)",
}

ELEVATION_BINS: list[tuple[str, int, int]] = [
    ("0–250 m", 0, 250),
    ("250–500 m", 250, 500),
    ("500–1000 m", 500, 1000),
    ("1000–2000 m", 1000, 2000),
    ("2000+ m", 2000, 5000),
]

DARKSPOT_FORMULA = "D_i = (1 - ln(N_i + 1) / ln(N_max + 1)) * H_env_i"
BETA_FORMULA_NOTE = (
    "Whittaker β_W = (γ / ᾱ) - 1 = 1 - 2a / (S1 + S2); "
    "Jaccard J = a / (S1 + S2 - a)"
)


def compute_darkspot_score(n_i: int, n_max: int, env_heterogeneity: float) -> float:
    """Compute Dark-Spot priority score D_i = (1 - ln(N_i + 1) / ln(N_max + 1)) * H_env_i."""
    if n_max <= 0:
        return round(max(0.0, min(1.0, float(env_heterogeneity))), 4)
    denom = math.log(n_max + 1.0)
    if denom <= 0.0:
        return 0.0
    sampling_gap = max(0.0, 1.0 - (math.log(max(0, n_i) + 1.0) / denom))
    score = sampling_gap * max(0.0, min(1.0, float(env_heterogeneity)))
    return round(score, 4)


def classify_priority_tier(score: float) -> str:
    """Classify dark-spot priority tier from D_i score."""
    if score >= 0.65:
        return "Critical"
    if score >= 0.45:
        return "High"
    if score >= 0.25:
        return "Moderate"
    return "Surveyed"


def compute_whittaker_and_jaccard(
    taxa_a: set[str], taxa_b: set[str]
) -> tuple[float, float, int]:
    """Compute pairwise Whittaker beta-diversity and Jaccard similarity."""
    s1 = len(taxa_a)
    s2 = len(taxa_b)
    shared = len(taxa_a & taxa_b)
    union = s1 + s2 - shared
    if s1 + s2 == 0 or union == 0:
        return 0.0, 0.0, 0
    whittaker_beta = 1.0 - (2.0 * shared) / (s1 + s2)
    jaccard = shared / union
    return round(whittaker_beta, 3), round(jaccard, 3), shared


def build_citations(taxon: dict[str, Any]) -> dict[str, str]:
    """Generate APA 7th and BibTeX dataset citations for a taxon."""
    sci = taxon["scientific_name"]
    vern = taxon["vernacular_name"]
    tid = taxon["taxon_id"]
    gbif_key = taxon["gbif_taxon_key"]
    acc = taxon["accession_id"]
    bold_bin = taxon["bold_bin"]
    marker = taxon["marker_gene"]
    url = f"https://bio.transbulent.id/explorer?taxon={tid}"

    apa7 = (
        f"Transbulent Indonesia Biodiversity Atlas. (2026). "
        f"Curated occurrence baseline and illustrative barcode profile for {sci} ({vern}) "
        f"[GBIF TaxonKey: {gbif_key}; {marker} placeholder: {acc}; {bold_bin}] [Dataset]. "
        f"bio.transbulent.id. {url}"
    )

    bib_key = re.sub(r"[^a-z0-9_]", "_", tid.lower())
    bibtex = (
        f"@misc{{transbulent_{bib_key}_2026,\n"
        f"  author       = {{Transbulent Indonesia Biodiversity Atlas}},\n"
        f"  title        = {{{{{sci}}} ({vern}) --- Indonesian Biogeography and Illustrative Barcode Dataset}},\n"
        f"  year         = {{2026}},\n"
        f"  howpublished = {{\\url{{{url}}}}},\n"
        f"  note         = {{GBIF TaxonKey: {gbif_key}; Marker: {marker}; Illustrative placeholder: {acc}; {bold_bin}}}\n"
        f"}}"
    )
    return {"apa7": apa7, "bibtex": bibtex}


def _normalize_optional_filter(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned or cleaned.lower() in {"all", "semua", "*"}:
        return None
    return cleaned


class DuckDBStore:
    """Thread-safe DuckDB analytical store backed by GeoParquet and JSON files."""

    def __init__(self, data_dir: Optional[Path] = None) -> None:
        self.data_dir = (data_dir or DATA_DIR).resolve()
        self._lock = threading.RLock()
        self._conn: Optional[duckdb.DuckDBPyConnection] = None
        self._taxa_list: list[dict[str, Any]] = []
        self._taxa_by_id: dict[str, dict[str, Any]] = {}
        self._biogeography_geojson: dict[str, Any] = {
            "type": "FeatureCollection",
            "features": [],
        }
        self._ready = False

    @property
    def occurrences_path(self) -> Path:
        return self.data_dir / "indonesia_occurrences.parquet"

    @property
    def h3_darkspot_path(self) -> Path:
        return self.data_dir / "indonesia_h3_darkspot.parquet"

    @property
    def taxa_path(self) -> Path:
        return self.data_dir / "indonesia_taxa.json"

    @property
    def biogeography_path(self) -> Path:
        return self.data_dir / "biogeography_lines.geojson"

    @property
    def sample_edna_path(self) -> Path:
        return self.data_dir / "sample_edna_bompon_progo.csv"

    def initialize(self) -> bool:
        """Load GeoParquet tables into in-memory DuckDB and read JSON/GeoJSON assets."""
        with self._lock:
            required = [
                self.occurrences_path,
                self.h3_darkspot_path,
                self.taxa_path,
                self.biogeography_path,
            ]
            if not all(p.exists() for p in required):
                self._ready = False
                return False

            if self._conn is not None:
                try:
                    self._conn.close()
                except Exception:
                    pass

            conn = duckdb.connect(database=":memory:")
            conn.execute(
                "CREATE OR REPLACE TABLE occurrences AS SELECT * FROM read_parquet(?)",
                [str(self.occurrences_path)],
            )
            conn.execute(
                "CREATE OR REPLACE TABLE h3_darkspot AS SELECT * FROM read_parquet(?)",
                [str(self.h3_darkspot_path)],
            )
            self._conn = conn

            with self.taxa_path.open("r", encoding="utf-8") as fh:
                taxa_raw = json.load(fh)
            self._taxa_list = taxa_raw
            self._taxa_by_id = {t["taxon_id"]: t for t in taxa_raw}

            with self.biogeography_path.open("r", encoding="utf-8") as fh:
                self._biogeography_geojson = json.load(fh)

            self._ready = True
            return True

    def ensure_ready(self) -> None:
        """Ensure DuckDB tables are loaded; raises RuntimeError if data artifacts are missing."""
        if self._ready and self._conn is not None:
            return
        if not self.initialize():
            raise RuntimeError(
                f"Biodiversity data artifacts not ready in {self.data_dir}"
            )

    def close(self) -> None:
        with self._lock:
            if self._conn is not None:
                try:
                    self._conn.close()
                except Exception:
                    pass
                self._conn = None
            self._ready = False

    def is_ready(self) -> bool:
        if not self._ready:
            self.initialize()
        return self._ready

    def get_all_taxa(self) -> list[dict[str, Any]]:
        self.ensure_ready()
        return list(self._taxa_list)

    def get_taxon_raw(self, taxon_id: str) -> Optional[dict[str, Any]]:
        self.ensure_ready()
        return self._taxa_by_id.get(taxon_id)

    def get_health_stats(self) -> dict[str, Any]:
        ready = self.is_ready()
        if not ready or self._conn is None:
            return {
                "duckdb_ready": False,
                "total_occurrences": 0,
                "total_taxa": 0,
                "h3_cells_r5": 0,
            }
        with self._lock:
            occ_count = int(
                self._conn.execute("SELECT COUNT(*) FROM occurrences").fetchone()[0]
            )
            h3_r5_count = int(
                self._conn.execute(
                    "SELECT COUNT(*) FROM h3_darkspot WHERE resolution = ?", [5]
                ).fetchone()[0]
            )
        return {
            "duckdb_ready": True,
            "total_occurrences": occ_count,
            "total_taxa": len(self._taxa_list),
            "h3_cells_r5": h3_r5_count,
        }

    def get_occurrence_counts_by_taxon(self) -> dict[str, int]:
        self.ensure_ready()
        assert self._conn is not None
        with self._lock:
            rows = self._conn.execute(
                "SELECT taxon_id, COUNT(*)::INTEGER FROM occurrences GROUP BY taxon_id"
            ).fetchall()
        return {str(r[0]): int(r[1]) for r in rows}

    def search_taxa(
        self,
        q: Optional[str] = None,
        realm: Optional[str] = None,
        iucn: Optional[str] = None,
        min_elev: Optional[int] = None,
        max_elev: Optional[int] = None,
        year_from: Optional[int] = None,
        year_to: Optional[int] = None,
    ) -> dict[str, Any]:
        """Parameterized search across occurrences and curated taxon metadata."""
        self.ensure_ready()
        assert self._conn is not None

        q_clean = _normalize_optional_filter(q)
        realm_clean = _normalize_optional_filter(realm)
        iucn_clean = _normalize_optional_filter(iucn)

        clauses: list[str] = []
        params: list[Any] = []

        if q_clean:
            like = f"%{q_clean.lower()}%"
            clauses.append(
                "("
                "LOWER(scientific_name) LIKE ? OR "
                "LOWER(vernacular_name) LIKE ? OR "
                "LOWER(family) LIKE ? OR "
                "LOWER(taxon_id) LIKE ? OR "
                "LOWER(kingdom) LIKE ? OR "
                "LOWER(marker_gene) LIKE ? OR "
                "LOWER(accession_id) LIKE ? OR "
                "LOWER(bold_bin) LIKE ?"
                ")"
            )
            params.extend([like] * 8)

        if realm_clean:
            clauses.append("LOWER(realm) = LOWER(?)")
            params.append(realm_clean)

        if iucn_clean:
            statuses = [s.strip().upper() for s in iucn_clean.split(",") if s.strip()]
            if len(statuses) == 1:
                clauses.append("UPPER(iucn_status) = ?")
                params.append(statuses[0])
            elif statuses:
                placeholders = ", ".join(["?"] * len(statuses))
                clauses.append(f"UPPER(iucn_status) IN ({placeholders})")
                params.extend(statuses)

        if min_elev is not None:
            clauses.append("elevation_m >= ?")
            params.append(int(min_elev))

        if max_elev is not None:
            clauses.append("elevation_m <= ?")
            params.append(int(max_elev))

        if year_from is not None:
            clauses.append("year >= ?")
            params.append(int(year_from))

        if year_to is not None:
            clauses.append("year <= ?")
            params.append(int(year_to))

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"""
            SELECT
                taxon_id,
                COUNT(*)::INTEGER AS occurrence_count,
                MIN(elevation_m)::INTEGER AS min_elev,
                MAX(elevation_m)::INTEGER AS max_elev
            FROM occurrences
            {where_sql}
            GROUP BY taxon_id
            ORDER BY occurrence_count DESC, taxon_id ASC
        """

        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()

        items: list[dict[str, Any]] = []
        total_occ = 0
        for taxon_id, occ_count, min_e, max_e in rows:
            meta = self._taxa_by_id.get(str(taxon_id))
            if not meta:
                continue
            occ_int = int(occ_count)
            total_occ += occ_int
            items.append(
                {
                    "taxon_id": meta["taxon_id"],
                    "gbif_taxon_key": int(meta["gbif_taxon_key"]),
                    "scientific_name": meta["scientific_name"],
                    "vernacular_name": meta["vernacular_name"],
                    "kingdom": meta["kingdom"],
                    "family": meta["family"],
                    "iucn_status": meta["iucn_status"],
                    "endemic_id": bool(meta["endemic_id"]),
                    "realms": list(meta["realms"]),
                    "marker_gene": meta["marker_gene"],
                    "accession_id": meta["accession_id"],
                    "bold_bin": meta["bold_bin"],
                    "occurrence_count": occ_int,
                    "elevation_min_m": int(meta.get("elevation_min_m", min_e)),
                    "elevation_max_m": int(meta.get("elevation_max_m", max_e)),
                }
            )

        items.sort(key=lambda x: (-x["occurrence_count"], x["scientific_name"]))

        return {
            "query": q_clean or "",
            "total_taxa": len(items),
            "total_occurrences": total_occ,
            "items": items,
        }

    def build_taxon_geojson(
        self, taxon_id: str, limit: int = 500
    ) -> dict[str, Any]:
        """Return a GeoJSON FeatureCollection of occurrence points for one taxon."""
        self.ensure_ready()
        assert self._conn is not None

        sql = """
            SELECT
                occurrence_id,
                taxon_id,
                scientific_name,
                vernacular_name,
                kingdom,
                family,
                iucn_status,
                endemic_id,
                realm,
                province,
                island,
                lat,
                lon,
                elevation_m,
                year,
                basis_of_record,
                marker_gene,
                accession_id,
                bold_bin,
                h3_r5
            FROM occurrences
            WHERE taxon_id = ?
            ORDER BY year DESC, occurrence_id ASC
            LIMIT ?
        """
        with self._lock:
            rows = self._conn.execute(sql, [taxon_id, int(limit)]).fetchall()

        features: list[dict[str, Any]] = []
        for row in rows:
            (
                occ_id,
                tid,
                sci,
                vern,
                kingdom,
                family,
                iucn,
                endemic,
                realm,
                province,
                island,
                lat,
                lon,
                elev,
                year,
                basis,
                marker,
                acc,
                bold,
                h3_r5,
            ) = row
            features.append(
                {
                    "type": "Feature",
                    "id": str(occ_id),
                    "geometry": {
                        "type": "Point",
                        "coordinates": [round(float(lon), 6), round(float(lat), 6)],
                    },
                    "properties": {
                        "occurrence_id": str(occ_id),
                        "taxon_id": str(tid),
                        "scientific_name": str(sci),
                        "vernacular_name": str(vern),
                        "kingdom": str(kingdom),
                        "family": str(family),
                        "iucn_status": str(iucn),
                        "endemic_id": bool(endemic),
                        "realm": str(realm),
                        "province": str(province),
                        "island": str(island),
                        "elevation_m": int(elev),
                        "year": int(year),
                        "basis_of_record": str(basis),
                        "marker_gene": str(marker),
                        "accession_id": str(acc),
                        "bold_bin": str(bold),
                        "h3_r5": str(h3_r5),
                    },
                }
            )
        return {"type": "FeatureCollection", "features": features}

    def get_taxon_detail(self, taxon_id: str) -> Optional[dict[str, Any]]:
        """Return full taxon profile, elevation histogram, traits, citations, and GeoJSON."""
        self.ensure_ready()
        assert self._conn is not None

        meta = self._taxa_by_id.get(taxon_id)
        if meta is None:
            return None

        with self._lock:
            occ_count = int(
                self._conn.execute(
                    "SELECT COUNT(*)::INTEGER FROM occurrences WHERE taxon_id = ?",
                    [taxon_id],
                ).fetchone()[0]
            )
            realm_rows = self._conn.execute(
                "SELECT DISTINCT realm FROM occurrences WHERE taxon_id = ?",
                [taxon_id],
            ).fetchall()
            elev_rows = self._conn.execute(
                """
                SELECT
                    CASE
                        WHEN elevation_m < 250 THEN '0–250 m'
                        WHEN elevation_m < 500 THEN '250–500 m'
                        WHEN elevation_m < 1000 THEN '500–1000 m'
                        WHEN elevation_m < 2000 THEN '1000–2000 m'
                        ELSE '2000+ m'
                    END AS bin_label,
                    COUNT(*)::INTEGER AS cnt
                FROM occurrences
                WHERE taxon_id = ?
                GROUP BY bin_label
                """,
                [taxon_id],
            ).fetchall()
            trait_row = self._conn.execute(
                """
                SELECT
                    AVG(root_depth_cm),
                    AVG(wood_density_g_cm3),
                    AVG(sla_cm2_g)
                FROM occurrences
                WHERE taxon_id = ?
                """,
                [taxon_id],
            ).fetchone()

        realms_present = sorted(
            [str(r[0]) for r in realm_rows],
            key=lambda x: REALM_ORDER.index(x) if x in REALM_ORDER else 99,
        )
        if not realms_present:
            realms_present = list(meta.get("realms", []))

        bin_counts = {str(lbl): int(cnt) for lbl, cnt in elev_rows}
        elevation_histogram = [
            {
                "bin_label": lbl,
                "min_m": mn,
                "max_m": mx,
                "count": bin_counts.get(lbl, 0),
            }
            for lbl, mn, mx in ELEVATION_BINS
        ]

        traits_dict = meta.get("traits")
        if traits_dict is None and trait_row is not None and any(
            v is not None for v in trait_row
        ):
            traits_dict = {
                "root_depth_cm": round(float(trait_row[0]), 2)
                if trait_row[0] is not None
                else None,
                "wood_density_g_cm3": round(float(trait_row[1]), 3)
                if trait_row[1] is not None
                else None,
                "sla_cm2_g": round(float(trait_row[2]), 2)
                if trait_row[2] is not None
                else None,
            }

        taxon_payload = {
            "taxon_id": meta["taxon_id"],
            "gbif_taxon_key": int(meta["gbif_taxon_key"]),
            "scientific_name": meta["scientific_name"],
            "vernacular_name": meta["vernacular_name"],
            "kingdom": meta["kingdom"],
            "family": meta["family"],
            "iucn_status": meta["iucn_status"],
            "endemic_id": bool(meta["endemic_id"]),
            "realms": list(meta["realms"]),
            "marker_gene": meta["marker_gene"],
            "accession_id": meta["accession_id"],
            "bold_bin": meta["bold_bin"],
            "reference_sequence": meta["reference_sequence"],
            "ecological_notes_id": meta["ecological_notes_id"],
            "elevation_min_m": int(meta["elevation_min_m"]),
            "elevation_max_m": int(meta["elevation_max_m"]),
        }

        return {
            "taxon": taxon_payload,
            "occurrence_count": occ_count,
            "realms_present": realms_present,
            "elevation_histogram": elevation_histogram,
            "traits": traits_dict,
            "citations": build_citations(meta),
            "geojson": self.build_taxon_geojson(taxon_id),
            "provenance": "curated_geoparquet",
        }

    def get_h3_grid(
        self,
        res: int = 5,
        taxon_id: Optional[str] = None,
        realm: Optional[str] = None,
        iucn: Optional[str] = None,
        min_elev: Optional[int] = None,
        max_elev: Optional[int] = None,
        year_from: Optional[int] = None,
        year_to: Optional[int] = None,
    ) -> dict[str, Any]:
        """Return H3 spatial grid metrics, using precomputed darkspot table or dynamic occurrence aggregation."""
        self.ensure_ready()
        assert self._conn is not None

        if res not in H3_COL_MAP:
            raise ValueError("H3 resolution must be 4, 5, or 6")

        h3_col = H3_COL_MAP[res]
        taxon_clean = _normalize_optional_filter(taxon_id)
        realm_clean = _normalize_optional_filter(realm)
        iucn_clean = _normalize_optional_filter(iucn)

        has_occurrence_filter = any(
            v is not None
            for v in (taxon_clean, iucn_clean, min_elev, max_elev, year_from, year_to)
        )

        if not has_occurrence_filter:
            clauses = ["d.resolution = ?"]
            params: list[Any] = [int(res)]
            if realm_clean:
                clauses.append("LOWER(d.realm) = LOWER(?)")
                params.append(realm_clean)

            where_sql = " AND ".join(clauses)
            sql = f"""
                WITH top_sp AS (
                    SELECT
                        {h3_col} AS h3_index,
                        scientific_name AS top_species
                    FROM occurrences
                    GROUP BY {h3_col}, scientific_name
                    QUALIFY ROW_NUMBER() OVER (
                        PARTITION BY {h3_col}
                        ORDER BY COUNT(*) DESC, scientific_name ASC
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
                    d.env_heterogeneity,
                    d.darkspot_score,
                    d.priority_tier,
                    COALESCE(d.is_synthetic, FALSE) AS is_synthetic,
                    t.top_species
                FROM h3_darkspot d
                LEFT JOIN top_sp t ON d.h3_index = t.h3_index
                WHERE {where_sql}
                ORDER BY d.observation_count DESC, d.darkspot_score DESC
            """
            with self._lock:
                rows = self._conn.execute(sql, params).fetchall()

            cells: list[dict[str, Any]] = []
            total_obs = 0
            max_obs = 0
            for row in rows:
                obs = int(row[5])
                is_syn = bool(row[11])
                if not is_syn:
                    total_obs += obs
                if obs > max_obs:
                    max_obs = obs
                cells.append(
                    {
                        "h3_index": str(row[0]),
                        "center_lat": round(float(row[1]), 5),
                        "center_lon": round(float(row[2]), 5),
                        "realm": str(row[3]),
                        "region_label": str(row[4]),
                        "observation_count": obs,
                        "species_richness": int(row[6]),
                        "mean_elevation_m": round(float(row[7]), 1),
                        "env_heterogeneity": round(float(row[8]), 4),
                        "darkspot_score": round(float(row[9]), 4),
                        "priority_tier": str(row[10]),
                        "is_synthetic": is_syn,
                        "top_species": str(row[12]) if row[12] is not None else None,
                    }
                )
            return {
                "resolution": res,
                "total_cells": len(cells),
                "total_observations": total_obs,
                "max_observations": max_obs,
                "provenance": "curated_geoparquet",
                "cells": cells,
            }

        # Dynamic aggregation over filtered occurrences
        clauses = []
        params = []
        if taxon_clean:
            clauses.append("taxon_id = ?")
            params.append(taxon_clean)
        if realm_clean:
            clauses.append("LOWER(realm) = LOWER(?)")
            params.append(realm_clean)
        if iucn_clean:
            statuses = [s.strip().upper() for s in iucn_clean.split(",") if s.strip()]
            if len(statuses) == 1:
                clauses.append("UPPER(iucn_status) = ?")
                params.append(statuses[0])
            elif statuses:
                placeholders = ", ".join(["?"] * len(statuses))
                clauses.append(f"UPPER(iucn_status) IN ({placeholders})")
                params.extend(statuses)
        if min_elev is not None:
            clauses.append("elevation_m >= ?")
            params.append(int(min_elev))
        if max_elev is not None:
            clauses.append("elevation_m <= ?")
            params.append(int(max_elev))
        if year_from is not None:
            clauses.append("year >= ?")
            params.append(int(year_from))
        if year_to is not None:
            clauses.append("year <= ?")
            params.append(int(year_to))

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"""
            WITH filtered AS (
                SELECT * FROM occurrences {where_sql}
            ),
            top_sp AS (
                SELECT
                    {h3_col} AS h3_index,
                    scientific_name AS top_species
                FROM filtered
                GROUP BY {h3_col}, scientific_name
                QUALIFY ROW_NUMBER() OVER (
                    PARTITION BY {h3_col}
                    ORDER BY COUNT(*) DESC, scientific_name ASC
                ) = 1
            ),
            agg AS (
                SELECT
                    {h3_col} AS h3_index,
                    ANY_VALUE(realm) AS realm,
                    ANY_VALUE(province) AS region_label,
                    COUNT(*)::INTEGER AS observation_count,
                    COUNT(DISTINCT taxon_id)::INTEGER AS species_richness,
                    AVG(elevation_m)::DOUBLE AS mean_elevation_m,
                    AVG(env_heterogeneity)::DOUBLE AS env_heterogeneity,
                    AVG(lat)::DOUBLE AS avg_lat,
                    AVG(lon)::DOUBLE AS avg_lon
                FROM filtered
                GROUP BY {h3_col}
            )
            SELECT
                a.h3_index,
                a.realm,
                a.region_label,
                a.observation_count,
                a.species_richness,
                a.mean_elevation_m,
                a.env_heterogeneity,
                a.avg_lat,
                a.avg_lon,
                t.top_species
            FROM agg a
            LEFT JOIN top_sp t ON a.h3_index = t.h3_index
            ORDER BY a.observation_count DESC, a.h3_index ASC
        """
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()

        max_obs = max((int(r[3]) for r in rows), default=0)
        total_obs = sum(int(r[3]) for r in rows)

        cells = []
        for row in rows:
            h3_idx = str(row[0])
            try:
                c_lat, c_lon = h3.cell_to_latlng(h3_idx)
            except Exception:
                c_lat, c_lon = float(row[7]), float(row[8])
            obs = int(row[3])
            h_env = float(row[6])
            d_score = compute_darkspot_score(obs, max_obs, h_env)
            cells.append(
                {
                    "h3_index": h3_idx,
                    "center_lat": round(float(c_lat), 5),
                    "center_lon": round(float(c_lon), 5),
                    "realm": str(row[1]),
                    "region_label": str(row[2]),
                    "observation_count": obs,
                    "species_richness": int(row[4]),
                    "mean_elevation_m": round(float(row[5]), 1),
                    "env_heterogeneity": round(h_env, 4),
                    "darkspot_score": d_score,
                    "priority_tier": classify_priority_tier(d_score),
                    "is_synthetic": False,
                    "top_species": str(row[9]) if row[9] is not None else None,
                }
            )

        return {
            "resolution": res,
            "total_cells": len(cells),
            "total_observations": total_obs,
            "max_observations": max_obs,
            "provenance": "curated_geoparquet",
            "cells": cells,
        }

    def get_darkspot_scores(
        self,
        res: int = 5,
        realm: Optional[str] = None,
        limit: int = 20,
    ) -> dict[str, Any]:
        """Return Dark-Spot Radar scores and top expedition priority cells."""
        self.ensure_ready()
        assert self._conn is not None

        if res not in H3_COL_MAP:
            raise ValueError("H3 resolution must be 4, 5, or 6")

        h3_col = H3_COL_MAP[res]
        realm_clean = _normalize_optional_filter(realm)

        clauses = ["d.resolution = ?"]
        params: list[Any] = [int(res)]
        if realm_clean:
            clauses.append("LOWER(d.realm) = LOWER(?)")
            params.append(realm_clean)

        where_sql = " AND ".join(clauses)
        sql = f"""
            WITH top_sp AS (
                SELECT
                    {h3_col} AS h3_index,
                    scientific_name AS top_species
                FROM occurrences
                GROUP BY {h3_col}, scientific_name
                QUALIFY ROW_NUMBER() OVER (
                    PARTITION BY {h3_col}
                    ORDER BY COUNT(*) DESC, scientific_name ASC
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
                d.env_heterogeneity,
                d.darkspot_score,
                d.priority_tier,
                COALESCE(d.is_synthetic, FALSE) AS is_synthetic,
                t.top_species
            FROM h3_darkspot d
            LEFT JOIN top_sp t ON d.h3_index = t.h3_index
            WHERE {where_sql}
            ORDER BY d.darkspot_score DESC, d.env_heterogeneity DESC
        """
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
            n_max_row = self._conn.execute(
                "SELECT COALESCE(MAX(observation_count), 0)::INTEGER FROM h3_darkspot WHERE resolution = ?",
                [int(res)],
            ).fetchone()
        n_max = int(n_max_row[0]) if n_max_row else 0

        cells: list[dict[str, Any]] = []
        critical_count = 0
        high_count = 0
        for row in rows:
            tier = str(row[10])
            if tier == "Critical":
                critical_count += 1
            elif tier == "High":
                high_count += 1
            cells.append(
                {
                    "h3_index": str(row[0]),
                    "center_lat": round(float(row[1]), 5),
                    "center_lon": round(float(row[2]), 5),
                    "realm": str(row[3]),
                    "region_label": str(row[4]),
                    "observation_count": int(row[5]),
                    "species_richness": int(row[6]),
                    "mean_elevation_m": round(float(row[7]), 1),
                    "env_heterogeneity": round(float(row[8]), 4),
                    "darkspot_score": round(float(row[9]), 4),
                    "priority_tier": tier,
                    "is_synthetic": bool(row[11]),
                    "top_species": str(row[12]) if row[12] is not None else None,
                }
            )

        return {
            "resolution": res,
            "formula": DARKSPOT_FORMULA,
            "n_max": n_max,
            "total_cells": len(cells),
            "critical_count": critical_count,
            "high_count": high_count,
            "cells": cells,
            "top_priorities": cells[: max(1, int(limit))],
        }

    def get_biogeography(self) -> dict[str, Any]:
        """Return Wallace/Weber/Lydekker GeoJSON, realm summaries, and Whittaker/Jaccard matrix."""
        self.ensure_ready()
        assert self._conn is not None

        with self._lock:
            occ_rows = self._conn.execute(
                """
                SELECT
                    realm,
                    COUNT(*)::INTEGER AS occ_count,
                    COUNT(DISTINCT taxon_id)::INTEGER AS taxon_count,
                    COUNT(DISTINCT CASE WHEN endemic_id THEN taxon_id END)::INTEGER AS endemic_count
                FROM occurrences
                GROUP BY realm
                """
            ).fetchall()
            dark_rows = self._conn.execute(
                """
                SELECT realm, AVG(darkspot_score)::DOUBLE
                FROM h3_darkspot
                WHERE resolution = ?
                GROUP BY realm
                """,
                [5],
            ).fetchall()
            realm_taxa_rows = self._conn.execute(
                "SELECT DISTINCT realm, taxon_id FROM occurrences"
            ).fetchall()

        occ_map = {str(r[0]): (int(r[1]), int(r[2]), int(r[3])) for r in occ_rows}
        dark_map = {str(r[0]): round(float(r[1]), 3) for r in dark_rows}

        taxa_sets: dict[str, set[str]] = {r: set() for r in REALM_ORDER}
        for r_name, t_id in realm_taxa_rows:
            r_str = str(r_name)
            taxa_sets.setdefault(r_str, set()).add(str(t_id))

        realms: list[dict[str, Any]] = []
        for realm_name in REALM_ORDER:
            occ_c, tax_c, end_c = occ_map.get(realm_name, (0, 0, 0))
            realms.append(
                {
                    "name": realm_name,
                    "area_label": REALM_LABELS.get(realm_name, realm_name),
                    "taxon_count": tax_c,
                    "endemic_count": end_c,
                    "occurrence_count": occ_c,
                    "mean_darkspot": dark_map.get(realm_name, 0.0),
                }
            )

        pairs = [
            ("Sunda", "Wallacea"),
            ("Wallacea", "Sahul"),
            ("Sunda", "Sahul"),
        ]
        matrix: list[dict[str, Any]] = []
        for left, right in pairs:
            w_beta, jaccard, shared = compute_whittaker_and_jaccard(
                taxa_sets.get(left, set()), taxa_sets.get(right, set())
            )
            matrix.append(
                {
                    "pair": f"{left} ↔ {right}",
                    "whittaker_beta": w_beta,
                    "jaccard_similarity": jaccard,
                    "shared_taxa": shared,
                }
            )

        return {
            "geojson": self._biogeography_geojson,
            "realms": realms,
            "beta_diversity": {
                "formula_note": BETA_FORMULA_NOTE,
                "matrix": matrix,
            },
        }

    def get_morpho_coupling(self, realm: Optional[str] = None) -> dict[str, Any]:
        """Root-cohesion and vegetation stabilization nodes for morpho.transbulent.id."""
        self.ensure_ready()
        assert self._conn is not None

        realm_clean = _normalize_optional_filter(realm)
        clauses = ["kingdom = 'Plantae'", "root_depth_cm IS NOT NULL"]
        params: list[Any] = []
        if realm_clean:
            clauses.append("LOWER(realm) = LOWER(?)")
            params.append(realm_clean)

        where_sql = " AND ".join(clauses)
        sql = f"""
            WITH flora AS (
                SELECT * FROM occurrences WHERE {where_sql}
            ),
            top_flora AS (
                SELECT
                    h3_r5 AS h3_index,
                    scientific_name AS dominant_flora
                FROM flora
                GROUP BY h3_r5, scientific_name
                QUALIFY ROW_NUMBER() OVER (
                    PARTITION BY h3_r5 ORDER BY COUNT(*) DESC, scientific_name ASC
                ) = 1
            )
            SELECT
                f.h3_r5 AS h3_index,
                ANY_VALUE(f.realm) AS realm,
                ANY_VALUE(f.province) AS region_label,
                COUNT(*)::INTEGER AS flora_observations,
                AVG(f.root_depth_cm)::DOUBLE AS mean_root_depth_cm,
                AVG(COALESCE(f.wood_density_g_cm3, 0.55))::DOUBLE AS mean_wood_density,
                AVG(COALESCE(f.sla_cm2_g, 110.0))::DOUBLE AS mean_sla,
                AVG(f.lat)::DOUBLE AS avg_lat,
                AVG(f.lon)::DOUBLE AS avg_lon,
                t.dominant_flora
            FROM flora f
            LEFT JOIN top_flora t ON f.h3_r5 = t.h3_index
            GROUP BY f.h3_r5, t.dominant_flora
            ORDER BY flora_observations DESC, mean_root_depth_cm DESC
            LIMIT 40
        """
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()

        nodes: list[dict[str, Any]] = []
        features: list[dict[str, Any]] = []
        for row in rows:
            h3_idx = str(row[0])
            try:
                c_lat, c_lon = h3.cell_to_latlng(h3_idx)
            except Exception:
                c_lat, c_lon = float(row[7]), float(row[8])
            obs = int(row[3])
            root_cm = float(row[4])
            wood_d = float(row[5])
            sla = float(row[6])
            # Simplified Wu-Waldron root cohesion proxy (kPa)
            cohesion_kpa = round(min(45.0, (root_cm / 100.0) * wood_d * 8.4), 2)
            canopy_proxy = round(min(1.0, (math.log(obs + 1.0) / math.log(40.0)) * 0.85 + 0.15), 3)
            tier = (
                "High Stabilization"
                if cohesion_kpa >= 12.0
                else "Moderate Stabilization"
                if cohesion_kpa >= 6.0
                else "Low Stabilization"
            )
            node = {
                "h3_index": h3_idx,
                "center_lat": round(float(c_lat), 5),
                "center_lon": round(float(c_lon), 5),
                "realm": str(row[1]),
                "region_label": str(row[2]),
                "flora_observations": obs,
                "mean_root_depth_cm": round(root_cm, 1),
                "mean_wood_density_g_cm3": round(wood_d, 3),
                "mean_sla_cm2_g": round(sla, 1),
                "root_cohesion_kpa": cohesion_kpa,
                "canopy_cover_proxy": canopy_proxy,
                "slope_stabilization_tier": tier,
                "dominant_flora": str(row[9]) if row[9] else "Unknown",
            }
            nodes.append(node)
            features.append(
                {
                    "type": "Feature",
                    "id": h3_idx,
                    "geometry": {
                        "type": "Point",
                        "coordinates": [node["center_lon"], node["center_lat"]],
                    },
                    "properties": node,
                }
            )

        mean_cohesion = (
            round(sum(n["root_cohesion_kpa"] for n in nodes) / len(nodes), 2)
            if nodes
            else 0.0
        )
        return {
            "source_subdomain": "bio.transbulent.id",
            "target_subdomain": "morpho.transbulent.id",
            "coupling_domain": "Root Cohesion & Vegetation Slope Stabilization",
            "schema_version": "1.0.0",
            "realm_filter": realm_clean,
            "total_nodes": len(nodes),
            "provenance": "curated_geoparquet",
            "summary": {
                "mean_root_cohesion_kpa": mean_cohesion,
                "high_stabilization_nodes": sum(
                    1 for n in nodes if n["slope_stabilization_tier"] == "High Stabilization"
                ),
            },
            "nodes": nodes,
            "geojson": {"type": "FeatureCollection", "features": features},
        }

    def get_drought_coupling(self, realm: Optional[str] = None) -> dict[str, Any]:
        """Habitat Vulnerability Index (HVI) coupling nodes for drought.transbulent.id."""
        self.ensure_ready()
        assert self._conn is not None

        realm_clean = _normalize_optional_filter(realm)
        clauses = ["d.resolution = 5"]
        params: list[Any] = []
        if realm_clean:
            clauses.append("LOWER(d.realm) = LOWER(?)")
            params.append(realm_clean)

        where_sql = " AND ".join(clauses)
        sql = f"""
            WITH occ_stats AS (
                SELECT
                    h3_r5 AS h3_index,
                    AVG(CASE WHEN iucn_status IN ('CR', 'EN', 'VU') THEN 1.0 ELSE 0.0 END)::DOUBLE AS threatened_ratio,
                    AVG(CASE WHEN endemic_id THEN 1.0 ELSE 0.0 END)::DOUBLE AS endemic_ratio
                FROM occurrences
                GROUP BY h3_r5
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
                d.darkspot_score,
                COALESCE(o.threatened_ratio, 0.5) AS threatened_ratio,
                COALESCE(o.endemic_ratio, 0.4) AS endemic_ratio
            FROM h3_darkspot d
            LEFT JOIN occ_stats o ON d.h3_index = o.h3_index
            WHERE {where_sql}
            ORDER BY d.darkspot_score DESC, d.species_richness DESC
            LIMIT 40
        """
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()

        nodes: list[dict[str, Any]] = []
        features: list[dict[str, Any]] = []
        for row in rows:
            h3_idx = str(row[0])
            c_lat = round(float(row[1]), 5)
            c_lon = round(float(row[2]), 5)
            threat_r = round(float(row[9]), 3)
            endemic_r = round(float(row[10]), 3)
            d_score = round(float(row[8]), 4)
            # Composite Habitat Vulnerability Index [0, 1]
            hvi = round(min(1.0, 0.45 * threat_r + 0.30 * endemic_r + 0.25 * d_score), 3)
            tier = "Severe" if hvi >= 0.65 else "Elevated" if hvi >= 0.45 else "Moderate"
            node = {
                "h3_index": h3_idx,
                "center_lat": c_lat,
                "center_lon": c_lon,
                "realm": str(row[3]),
                "region_label": str(row[4]),
                "observation_count": int(row[5]),
                "species_richness": int(row[6]),
                "threatened_ratio": threat_r,
                "endemic_ratio": endemic_r,
                "mean_elevation_m": round(float(row[7]), 1),
                "darkspot_score": d_score,
                "habitat_vulnerability_index": hvi,
                "drought_sensitivity_tier": tier,
            }
            nodes.append(node)
            features.append(
                {
                    "type": "Feature",
                    "id": h3_idx,
                    "geometry": {"type": "Point", "coordinates": [c_lon, c_lat]},
                    "properties": node,
                }
            )

        nodes.sort(key=lambda x: -x["habitat_vulnerability_index"])
        mean_hvi = (
            round(sum(n["habitat_vulnerability_index"] for n in nodes) / len(nodes), 3)
            if nodes
            else 0.0
        )
        return {
            "source_subdomain": "bio.transbulent.id",
            "target_subdomain": "drought.transbulent.id",
            "coupling_domain": "Habitat Vulnerability Index (HVI) & Hydro-Ecological Stress",
            "schema_version": "1.0.0",
            "realm_filter": realm_clean,
            "total_nodes": len(nodes),
            "provenance": "curated_geoparquet",
            "summary": {
                "mean_habitat_vulnerability_index": mean_hvi,
                "severe_vulnerability_nodes": sum(
                    1 for n in nodes if n["drought_sensitivity_tier"] == "Severe"
                ),
            },
            "nodes": nodes,
            "geojson": {"type": "FeatureCollection", "features": features},
        }

    def get_wind_coupling(self, realm: Optional[str] = None) -> dict[str, Any]:
        """Pollen and spore bioaerosol source nodes for wind.transbulent.id."""
        self.ensure_ready()
        assert self._conn is not None

        realm_clean = _normalize_optional_filter(realm)
        clauses = ["kingdom IN ('Plantae', 'Fungi')"]
        params: list[Any] = []
        if realm_clean:
            clauses.append("LOWER(realm) = LOWER(?)")
            params.append(realm_clean)

        where_sql = " AND ".join(clauses)
        sql = f"""
            SELECT
                h3_r5 AS h3_index,
                ANY_VALUE(realm) AS realm,
                ANY_VALUE(province) AS region_label,
                COUNT(*)::INTEGER AS source_observations,
                COUNT(DISTINCT taxon_id)::INTEGER AS source_taxa_count,
                LIST(DISTINCT scientific_name) AS source_taxa,
                AVG(elevation_m)::DOUBLE AS mean_elevation_m,
                AVG(env_heterogeneity)::DOUBLE AS env_het,
                AVG(lat)::DOUBLE AS avg_lat,
                AVG(lon)::DOUBLE AS avg_lon
            FROM occurrences
            WHERE {where_sql}
            GROUP BY h3_r5
            ORDER BY source_observations DESC, source_taxa_count DESC
            LIMIT 40
        """
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()

        max_obs = max((int(r[3]) for r in rows), default=1)
        nodes: list[dict[str, Any]] = []
        features: list[dict[str, Any]] = []
        for row in rows:
            h3_idx = str(row[0])
            try:
                c_lat, c_lon = h3.cell_to_latlng(h3_idx)
            except Exception:
                c_lat, c_lon = float(row[8]), float(row[9])
            obs = int(row[3])
            elev = float(row[6])
            het = float(row[7])
            # Emission potential combines source biomass density and terrain uplift
            emission = round(
                min(
                    1.0,
                    0.55 * (math.log(obs + 1.0) / math.log(max_obs + 1.0))
                    + 0.25 * min(1.0, elev / 2000.0)
                    + 0.20 * het,
                ),
                3,
            )
            vector = (
                "Montane Orographic Plume"
                if elev >= 800
                else "Coastal Monsoon Corridor"
                if elev <= 120
                else "Lowland Canopy Plume"
            )
            taxa_list = sorted([str(t) for t in (row[5] or [])])[:6]
            node = {
                "h3_index": h3_idx,
                "center_lat": round(float(c_lat), 5),
                "center_lon": round(float(c_lon), 5),
                "realm": str(row[1]),
                "region_label": str(row[2]),
                "source_observations": obs,
                "source_taxa_count": int(row[4]),
                "source_taxa": taxa_list,
                "mean_elevation_m": round(elev, 1),
                "emission_potential_index": emission,
                "dispersal_vector": vector,
            }
            nodes.append(node)
            features.append(
                {
                    "type": "Feature",
                    "id": h3_idx,
                    "geometry": {
                        "type": "Point",
                        "coordinates": [node["center_lon"], node["center_lat"]],
                    },
                    "properties": node,
                }
            )

        mean_emission = (
            round(sum(n["emission_potential_index"] for n in nodes) / len(nodes), 3)
            if nodes
            else 0.0
        )
        return {
            "source_subdomain": "bio.transbulent.id",
            "target_subdomain": "wind.transbulent.id",
            "coupling_domain": "Pollen & Spore Bioaerosol Source Nodes",
            "schema_version": "1.0.0",
            "realm_filter": realm_clean,
            "total_nodes": len(nodes),
            "provenance": "curated_geoparquet",
            "summary": {
                "mean_emission_potential": mean_emission,
                "montane_plume_nodes": sum(
                    1 for n in nodes if n["dispersal_vector"] == "Montane Orographic Plume"
                ),
            },
            "nodes": nodes,
            "geojson": {"type": "FeatureCollection", "features": features},
        }


# Singleton store instance used across routers
store = DuckDBStore()
