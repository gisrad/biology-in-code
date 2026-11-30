"""SQLite v2.0 analytical store with 100% parity against Cloudflare D1 Worker routes."""

from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path
from typing import Any, Optional

from app.config import APP_VERSION, BIOGEOGRAPHY_GEOJSON, SQLITE_DB_PATH

BIOREGION_ORDER = ["Sundaland", "Wallacea", "Sahul"]
BIOREGION_LABELS: dict[str, str] = {
    "Sundaland": "Paparan Sunda (Sumatra, Jawa, Kalimantan, Bali)",
    "Wallacea": "Wallacea (Sulawesi, Nusa Tenggara, Maluku)",
    "Sahul": "Paparan Sahul (Papua, Raja Ampat, Kepulauan Aru)",
}
BETA_FORMULA_NOTE = (
    "Whittaker β_W = (γ / ᾱ) - 1 = 1 - 2a / (S1 + S2); "
    "Jaccard J = a / (S1 + S2 - a)"
)

SPECIES_LIST_COLS = """
    id, slug, gbif_usage_key, scientific_name, common_name_id, common_name_en,
    kingdom, phylum, class_name, order_name, family, genus,
    bioregion, bioregions_json, iucn_status, endemic, protected_ri,
    habit, organ_tags_json, gbif_id_count, occurrence_count,
    primary_photo_url, primary_photo_thumb, primary_photo_attribution, primary_photo_license,
    photos_json, has_barcode, accession, accession_url, gene, bp_length, gc_percent,
    plantnet_url, gbif_species_url, inat_taxon_id, summary_id
"""


def _safe_json(raw: Any, fallback: Any) -> Any:
    if not isinstance(raw, str) or not raw.strip():
        return fallback
    try:
        return json.loads(raw)
    except Exception:
        return fallback


def _clean_filter(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned or cleaned.lower() in {"all", "semua", "*"}:
        return None
    return cleaned


def compute_whittaker_pair(set_a: set[str], set_b: set[str]) -> dict[str, Any]:
    s1, s2 = len(set_a), len(set_b)
    shared = len(set_a & set_b)
    union = s1 + s2 - shared
    if s1 + s2 == 0 or union == 0:
        return {"whittaker_beta": 0.0, "jaccard_similarity": 0.0, "shared_taxa": 0, "shared_species": 0}
    return {
        "whittaker_beta": round(1.0 - (2.0 * shared) / (s1 + s2), 3),
        "jaccard_similarity": round(shared / union, 3),
        "shared_taxa": shared,
        "shared_species": shared,
    }


def _format_species(row: sqlite3.Row, include_sequence: bool) -> dict[str, Any]:
    d = dict(row)
    out: dict[str, Any] = {
        "id": int(d["id"]),
        "slug": d["slug"],
        "gbif_usage_key": int(d["gbif_usage_key"]),
        "scientific_name": d["scientific_name"],
        "common_name_id": d["common_name_id"],
        "common_name_en": d["common_name_en"],
        "kingdom": d["kingdom"],
        "phylum": d["phylum"],
        "class_name": d["class_name"],
        "order_name": d["order_name"],
        "family": d["family"],
        "genus": d["genus"],
        "bioregion": d["bioregion"],
        "bioregions": _safe_json(d["bioregions_json"], [d["bioregion"]]),
        "iucn_status": d["iucn_status"],
        "endemic": bool(d["endemic"]),
        "protected_ri": bool(d["protected_ri"]),
        "habit": d["habit"],
        "organ_tags": _safe_json(d["organ_tags_json"], []),
        "gbif_id_count": int(d["gbif_id_count"]),
        "occurrence_count": int(d["occurrence_count"]),
        "primary_photo_url": d["primary_photo_url"],
        "primary_photo_thumb": d["primary_photo_thumb"],
        "primary_photo_attribution": d["primary_photo_attribution"],
        "primary_photo_license": d["primary_photo_license"],
        "photos": _safe_json(d["photos_json"], []),
        "has_barcode": bool(d["has_barcode"]),
        "accession": d["accession"],
        "accession_url": d["accession_url"],
        "gene": d["gene"],
        "bp_length": int(d["bp_length"]) if d["bp_length"] is not None else None,
        "gc_percent": float(d["gc_percent"]) if d["gc_percent"] is not None else None,
        "plantnet_url": d["plantnet_url"],
        "gbif_species_url": d["gbif_species_url"],
        "inat_taxon_id": int(d["inat_taxon_id"]) if d["inat_taxon_id"] is not None else None,
        "summary_id": d["summary_id"],
    }
    if include_sequence:
        out["definition"] = d.get("definition")
        out["sequence"] = d.get("sequence")
    return out


def _build_citations(row: sqlite3.Row) -> dict[str, str]:
    slug = row["slug"]
    sci = row["scientific_name"]
    common = row["common_name_id"]
    gbif_key = row["gbif_usage_key"]
    acc = row["accession"]
    gene = row["gene"] or "DNA"
    url = f"https://bio.transbulent.id/spesies?id={slug}"
    barcode_part = f"NCBI GenBank {gene}: {acc}" if acc else "NCBI GenBank barcode unavailable"

    apa7 = (
        f"bio.transbulent.id. (2026). {sci} ({common}) "
        f"[GBIF UsageKey: {gbif_key}; {barcode_part}] [Dataset]. "
        f"Platform Biodiversitas & Bioinformatika Indonesia. {url}"
    )
    bib_key = re.sub(r"[^a-z0-9_]", "_", slug.lower())
    bibtex = (
        f"@misc{{bio_transbulent_{bib_key}_2026,\n"
        f"  author       = {{{{bio.transbulent.id}}}},\n"
        f"  title        = {{{{{sci}}} ({common}) --- Indonesian Biodiversity Record}},\n"
        f"  year         = {{2026}},\n"
        f"  howpublished = {{\\url{{{url}}}}},\n"
        f"  note         = {{GBIF UsageKey: {gbif_key}; {barcode_part}}}\n"
        f"}}"
    )
    return {"apa7": apa7, "bibtex": bibtex}


class SqliteStore:
    """Read-only SQLite store backed by backend/data/bio_v2.sqlite."""

    def __init__(
        self,
        db_path: Optional[Path] = None,
        biogeography_path: Optional[Path] = None,
    ) -> None:
        self.db_path = (db_path or SQLITE_DB_PATH).resolve()
        self.biogeography_path = (biogeography_path or BIOGEOGRAPHY_GEOJSON).resolve()
        self._biogeography_geojson: dict[str, Any] = {
            "type": "FeatureCollection",
            "features": [],
        }

    def initialize(self) -> bool:
        if self.biogeography_path.exists():
            raw = json.loads(self.biogeography_path.read_text(encoding="utf-8"))
            features = []
            for feat in raw.get("features", []):
                props = dict(feat.get("properties") or {})
                if props.get("realm_key") == "Sunda":
                    props["realm_key"] = "Sundaland"
                features.append({**feat, "properties": props})
            self._biogeography_geojson = {"type": "FeatureCollection", "features": features}
        return self.db_path.exists()

    def _connect(self) -> sqlite3.Connection:
        if not self.db_path.exists():
            raise RuntimeError(f"SQLite v2 database not found at {self.db_path}")
        conn = sqlite3.connect(f"file:{self.db_path.as_posix()}?mode=ro", uri=True)
        conn.row_factory = sqlite3.Row
        return conn

    def get_health(self) -> dict[str, Any]:
        with self._connect() as con:
            counts = con.execute(
                """
                SELECT
                  (SELECT COUNT(*) FROM species) AS species,
                  (SELECT COUNT(*) FROM species WHERE has_barcode = 1) AS species_with_barcode,
                  (SELECT COUNT(*) FROM occurrences) AS occurrences,
                  (SELECT COUNT(*) FROM h3_cells WHERE resolution = 4) AS h3_r4,
                  (SELECT COUNT(*) FROM h3_cells WHERE resolution = 5) AS h3_r5,
                  (SELECT COUNT(*) FROM genomic_labs) AS genomic_labs,
                  (SELECT COUNT(*) FROM brin_datasets) AS brin_datasets,
                  (SELECT COUNT(*) FROM id_publishers) AS id_publishers,
                  (SELECT COUNT(*) FROM protein_structures) AS protein_structures
                """
            ).fetchone()
            meta = con.execute(
                "SELECT value FROM meta WHERE key = ?", ["updated_at"]
            ).fetchone()
            src_rows = con.execute(
                """
                SELECT id, name, region, api_type, endpoint_url, portal_url,
                       license, status_code, verified_at, notes_id, notes_en
                FROM data_sources
                ORDER BY CASE region WHEN 'ID' THEN 0 ELSE 1 END, id ASC
                """
            ).fetchall()

        data_sources = [
            {
                **dict(r),
                "url": r["endpoint_url"],
                "status": int(r["status_code"]),
            }
            for r in src_rows
        ]
        return {
            "status": "ok",
            "version": APP_VERSION,
            "database": "sqlite",
            "updated_at": meta["value"] if meta else None,
            "counts": {k: int(counts[k]) for k in counts.keys()},
            "data_sources": data_sources,
        }

    def list_species(
        self,
        q: Optional[str] = None,
        kingdom: Optional[str] = None,
        bioregion: Optional[str] = None,
        iucn: Optional[str] = None,
        endemic: Optional[str] = None,
        has_barcode: Optional[str] = None,
        organ: Optional[str] = None,
        habit: Optional[str] = None,
        sort: str = "occurrences",
        limit: int = 24,
        offset: int = 0,
    ) -> dict[str, Any]:
        q_c = _clean_filter(q)
        k_c = _clean_filter(kingdom)
        b_c = _clean_filter(bioregion)
        i_c = _clean_filter(iucn)
        e_c = _clean_filter(endemic)
        hb_c = _clean_filter(has_barcode)
        o_c = _clean_filter(organ)
        h_c = _clean_filter(habit)

        clauses: list[str] = []
        params: list[Any] = []

        if q_c:
            like = f"%{q_c.lower()}%"
            clauses.append(
                "(LOWER(scientific_name) LIKE ? OR LOWER(common_name_id) LIKE ? "
                "OR LOWER(COALESCE(common_name_en, '')) LIKE ? OR LOWER(COALESCE(family, '')) LIKE ? "
                "OR LOWER(COALESCE(genus, '')) LIKE ? OR LOWER(slug) LIKE ? "
                "OR LOWER(COALESCE(accession, '')) LIKE ? OR LOWER(COALESCE(gene, '')) LIKE ? "
                "OR LOWER(COALESCE(summary_id, '')) LIKE ?)"
            )
            params.extend([like] * 9)

        if k_c:
            clauses.append("LOWER(kingdom) = LOWER(?)")
            params.append(k_c)

        if b_c:
            clauses.append("(LOWER(bioregion) = LOWER(?) OR LOWER(bioregions_json) LIKE ?)")
            params.extend([b_c, f'%"{b_c.lower()}"%'])

        if i_c:
            statuses = [s.strip().upper() for s in i_c.split(",") if s.strip()]
            if len(statuses) == 1:
                clauses.append("UPPER(iucn_status) = ?")
                params.append(statuses[0])
            elif statuses:
                clauses.append(f"UPPER(iucn_status) IN ({', '.join(['?'] * len(statuses))})")
                params.extend(statuses)

        if e_c in {"1", "true"}:
            clauses.append("endemic = 1")
        elif e_c in {"0", "false"}:
            clauses.append("endemic = 0")

        if hb_c in {"1", "true"}:
            clauses.append("has_barcode = 1")
        elif hb_c in {"0", "false"}:
            clauses.append("has_barcode = 0")

        if o_c:
            clauses.append("LOWER(organ_tags_json) LIKE ?")
            params.append(f'%"{o_c.lower()}"%')

        if h_c:
            clauses.append("LOWER(COALESCE(habit, '')) LIKE ?")
            params.append(f"%{h_c.lower()}%")

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sort_key = (sort or "occurrences").strip().lower()
        if sort_key == "name":
            order_sql = "ORDER BY scientific_name ASC"
        elif sort_key == "endemic":
            order_sql = "ORDER BY endemic DESC, protected_ri DESC, gbif_id_count DESC, scientific_name ASC"
        else:
            order_sql = "ORDER BY gbif_id_count DESC, occurrence_count DESC, scientific_name ASC"

        lim = max(1, min(120, int(limit)))
        off = max(0, int(offset))

        with self._connect() as con:
            total = int(
                con.execute(f"SELECT COUNT(*) FROM species {where_sql}", params).fetchone()[0]
            )
            rows = con.execute(
                f"SELECT {SPECIES_LIST_COLS} FROM species {where_sql} {order_sql} LIMIT ? OFFSET ?",
                [*params, lim, off],
            ).fetchall()

        return {
            "total": total,
            "limit": lim,
            "offset": off,
            "items": [_format_species(r, include_sequence=False) for r in rows],
        }

    def get_species_detail(self, slug: str) -> Optional[dict[str, Any]]:
        with self._connect() as con:
            row = con.execute("SELECT * FROM species WHERE slug = ?", [slug]).fetchone()
            if row is None:
                return None
            occ_rows = con.execute(
                """
                SELECT gbif_id, lat, lon, event_date, year, state_province, bioregion,
                       institution_code, publishing_country, basis_of_record, recorded_by,
                       occurrence_url, h3_r4, h3_r5
                FROM occurrences
                WHERE species_id = ?
                ORDER BY year DESC, gbif_id ASC
                LIMIT 25
                """,
                [row["id"]],
            ).fetchall()
            h3_rows = con.execute(
                """
                SELECT h.h3_index, h.resolution, h.center_lat, h.center_lon,
                       h.occurrence_count, h.species_count, h.barcode_species_count,
                       h.endemic_count, h.bioregion, h.gap_score, h.gap_tier
                FROM h3_cells h
                WHERE h.resolution = 5
                  AND h.h3_index IN (SELECT DISTINCT h3_r5 FROM occurrences WHERE species_id = ?)
                ORDER BY h.occurrence_count DESC, h.gap_score DESC
                LIMIT 25
                """,
                [row["id"]],
            ).fetchall()

        full = _format_species(row, include_sequence=True)
        full["occurrences"] = [dict(r) for r in occ_rows]
        full["h3_r5"] = [dict(r) for r in h3_rows]
        full["citations"] = _build_citations(row)
        return full

    def list_occurrences(
        self,
        species: Optional[str] = None,
        kingdom: Optional[str] = None,
        bioregion: Optional[str] = None,
        bbox: Optional[str] = None,
        limit: int = 500,
    ) -> dict[str, Any]:
        s_c = _clean_filter(species)
        k_c = _clean_filter(kingdom)
        b_c = _clean_filter(bioregion)
        bbox_c = _clean_filter(bbox)

        clauses: list[str] = []
        params: list[Any] = []
        if s_c:
            clauses.append("s.slug = ?")
            params.append(s_c)
        if k_c:
            clauses.append("LOWER(s.kingdom) = LOWER(?)")
            params.append(k_c)
        if b_c:
            clauses.append("LOWER(o.bioregion) = LOWER(?)")
            params.append(b_c)
        if bbox_c:
            parts = [p.strip() for p in bbox_c.split(",")]
            if len(parts) != 4:
                raise ValueError("Parameter 'bbox' harus berformat minLon,minLat,maxLon,maxLat.")
            try:
                min_lon, min_lat, max_lon, max_lat = [float(p) for p in parts]
            except ValueError as exc:
                raise ValueError("Parameter 'bbox' harus berisi angka valid.") from exc
            clauses.append("o.lon >= ? AND o.lon <= ? AND o.lat >= ? AND o.lat <= ?")
            params.extend([min_lon, max_lon, min_lat, max_lat])

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        lim = max(1, min(1000, int(limit)))

        with self._connect() as con:
            total = int(
                con.execute(
                    f"SELECT COUNT(*) FROM occurrences o JOIN species s ON s.id = o.species_id {where_sql}",
                    params,
                ).fetchone()[0]
            )
            rows = con.execute(
                f"""
                SELECT o.gbif_id, o.species_id, o.lat, o.lon, o.event_date, o.year,
                       o.state_province, o.bioregion, o.institution_code,
                       o.publishing_country, o.basis_of_record, o.recorded_by,
                       o.occurrence_url, o.h3_r4, o.h3_r5,
                       s.slug, s.scientific_name, s.common_name_id, s.kingdom,
                       s.iucn_status, s.primary_photo_thumb, s.primary_photo_url
                FROM occurrences o
                JOIN species s ON s.id = o.species_id
                {where_sql}
                ORDER BY o.year DESC, o.gbif_id ASC
                LIMIT ?
                """,
                [*params, lim],
            ).fetchall()

        items = [dict(r) for r in rows]
        return {"total": total, "returned": len(items), "items": items}

    def get_h3_summary(
        self,
        resolution: int = 5,
        bioregion: Optional[str] = None,
        limit: int = 1000,
    ) -> dict[str, Any]:
        if resolution not in (4, 5):
            raise ValueError("Parameter 'resolution' harus 4 atau 5.")
        b_c = _clean_filter(bioregion)
        clauses = ["resolution = ?"]
        params: list[Any] = [resolution]
        if b_c:
            clauses.append("LOWER(bioregion) = LOWER(?)")
            params.append(b_c)
        where_sql = f"WHERE {' AND '.join(clauses)}"
        lim = max(1, min(2000, int(limit)))

        with self._connect() as con:
            agg = con.execute(
                f"""
                SELECT COUNT(*) AS total_cells,
                       COALESCE(SUM(occurrence_count), 0) AS total_occurrences,
                       COALESCE(MAX(occurrence_count), 0) AS max_occurrences,
                       SUM(CASE WHEN gap_tier = 'Critical' THEN 1 ELSE 0 END) AS critical_count,
                       SUM(CASE WHEN gap_tier = 'High' THEN 1 ELSE 0 END) AS high_count
                FROM h3_cells {where_sql}
                """,
                params,
            ).fetchone()
            rows = con.execute(
                f"""
                SELECT h3_index, resolution, center_lat, center_lon, occurrence_count,
                       species_count, barcode_species_count, endemic_count, bioregion,
                       gap_score, gap_tier
                FROM h3_cells
                {where_sql}
                ORDER BY gap_score DESC, occurrence_count ASC, h3_index ASC
                LIMIT ?
                """,
                [*params, lim],
            ).fetchall()

        cells = [dict(r) for r in rows]
        total_cells = int(agg["total_cells"])
        return {
            "resolution": resolution,
            "total": total_cells,
            "total_cells": total_cells,
            "total_occurrences": int(agg["total_occurrences"]),
            "max_occurrences": int(agg["max_occurrences"]),
            "critical_count": int(agg["critical_count"] or 0),
            "high_count": int(agg["high_count"] or 0),
            "cells": cells,
        }

    def get_biogeography_turnover(self) -> dict[str, Any]:
        with self._connect() as con:
            sp_rows = con.execute(
                "SELECT slug, bioregion, bioregions_json, endemic FROM species"
            ).fetchall()
            occ_rows = con.execute(
                "SELECT bioregion, COUNT(*) AS cnt FROM occurrences GROUP BY bioregion"
            ).fetchall()
            gap_rows = con.execute(
                "SELECT bioregion, AVG(gap_score) AS mean_gap FROM h3_cells WHERE resolution = 5 GROUP BY bioregion"
            ).fetchall()

        taxa_by_realm: dict[str, set[str]] = {r: set() for r in BIOREGION_ORDER}
        endemic_by_realm: dict[str, set[str]] = {r: set() for r in BIOREGION_ORDER}

        for sp in sp_rows:
            regions = _safe_json(sp["bioregions_json"], [sp["bioregion"]]) or [sp["bioregion"]]
            for r in regions:
                norm = "Sundaland" if r == "Sunda" else r
                if norm in taxa_by_realm:
                    taxa_by_realm[norm].add(sp["slug"])
                    if sp["endemic"]:
                        endemic_by_realm[norm].add(sp["slug"])

        occ_map = {r["bioregion"]: int(r["cnt"]) for r in occ_rows}
        gap_map = {r["bioregion"]: round(float(r["mean_gap"]), 3) for r in gap_rows}

        bioregions = [
            {
                "name": name,
                "area_label": BIOREGION_LABELS[name],
                "species_count": len(taxa_by_realm[name]),
                "endemic_count": len(endemic_by_realm[name]),
                "occurrence_count": occ_map.get(name, 0),
                "mean_gap_score": gap_map.get(name, 0.0),
            }
            for name in BIOREGION_ORDER
        ]

        pairs = [("Sundaland", "Wallacea"), ("Wallacea", "Sahul"), ("Sundaland", "Sahul")]
        matrix = [
            {
                "pair": f"{left} ↔ {right}",
                "left": left,
                "right": right,
                **compute_whittaker_pair(taxa_by_realm[left], taxa_by_realm[right]),
            }
            for left, right in pairs
        ]

        return {
            "formula_note": BETA_FORMULA_NOTE,
            "regions": bioregions,
            "bioregions": bioregions,
            "matrix": matrix,
            "lines": self._biogeography_geojson,
            "geojson": self._biogeography_geojson,
        }

    def export_species_geojson(
        self,
        species: Optional[str] = None,
        kingdom: Optional[str] = None,
        bioregion: Optional[str] = None,
        limit: int = 1500,
    ) -> dict[str, Any]:
        s_c = _clean_filter(species)
        k_c = _clean_filter(kingdom)
        b_c = _clean_filter(bioregion)
        clauses: list[str] = []
        params: list[Any] = []
        if s_c:
            clauses.append("s.slug = ?")
            params.append(s_c)
        if k_c:
            clauses.append("LOWER(s.kingdom) = LOWER(?)")
            params.append(k_c)
        if b_c:
            clauses.append("LOWER(o.bioregion) = LOWER(?)")
            params.append(b_c)
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        lim = max(1, min(3000, int(limit)))

        with self._connect() as con:
            rows = con.execute(
                f"""
                SELECT o.gbif_id, o.lat, o.lon, o.event_date, o.year, o.state_province,
                       o.bioregion, o.institution_code, o.basis_of_record, o.occurrence_url,
                       s.slug, s.scientific_name, s.common_name_id, s.kingdom, s.iucn_status,
                       s.accession, s.accession_url, s.primary_photo_url
                FROM occurrences o
                JOIN species s ON s.id = o.species_id
                {where_sql}
                ORDER BY o.year DESC, o.gbif_id ASC
                LIMIT ?
                """,
                [*params, lim],
            ).fetchall()

        features = [
            {
                "type": "Feature",
                "id": str(r["gbif_id"]),
                "geometry": {"type": "Point", "coordinates": [float(r["lon"]), float(r["lat"])]},
                "properties": {
                    "gbif_id": str(r["gbif_id"]),
                    "slug": r["slug"],
                    "scientific_name": r["scientific_name"],
                    "common_name_id": r["common_name_id"],
                    "kingdom": r["kingdom"],
                    "iucn_status": r["iucn_status"],
                    "bioregion": r["bioregion"],
                    "state_province": r["state_province"],
                    "event_date": r["event_date"],
                    "year": r["year"],
                    "institution_code": r["institution_code"],
                    "basis_of_record": r["basis_of_record"],
                    "occurrence_url": r["occurrence_url"],
                    "accession": r["accession"],
                    "accession_url": r["accession_url"],
                    "primary_photo_url": r["primary_photo_url"],
                },
            }
            for r in rows
        ]
        return {"type": "FeatureCollection", "features": features}

    def _format_lab(self, row: sqlite3.Row) -> dict[str, Any]:
        d = dict(row)
        return {
            "slug": d["slug"],
            "name": d["name"],
            "short_name": d["short_name"],
            "region": d["region"],
            "org_type": d["org_type"],
            "city": d["city"],
            "country": d["country"],
            "address": d["address"],
            "lat": float(d["lat"]),
            "lon": float(d["lon"]),
            "maps_url": d["maps_url"],
            "website_url": d["website_url"],
            "service_portal_url": d["service_portal_url"],
            "news_reference_url": d["news_reference_url"],
            "platforms": _safe_json(d["platforms_json"], []),
            "services_id": d["services_id"],
            "services_en": d["services_en"],
            "photo_url": d["photo_url"],
            "photo_source_url": d["photo_source_url"],
            "photo_attribution": d["photo_attribution"],
            "photo_license": d["photo_license"],
            "is_featured": bool(d["is_featured"]),
            "sort_order": int(d["sort_order"]),
        }

    def list_labs(
        self,
        region: Optional[str] = None,
        q: Optional[str] = None,
        platform: Optional[str] = None,
        org_type: Optional[str] = None,
    ) -> dict[str, Any]:
        r_c = _clean_filter(region)
        q_c = _clean_filter(q)
        p_c = _clean_filter(platform)
        o_c = _clean_filter(org_type)

        clauses: list[str] = []
        params: list[Any] = []
        if r_c:
            clauses.append("UPPER(region) = UPPER(?)")
            params.append(r_c)
        if o_c:
            clauses.append("LOWER(org_type) = LOWER(?)")
            params.append(o_c)
        if p_c:
            clauses.append("LOWER(platforms_json) LIKE ?")
            params.append(f"%{p_c.lower()}%")
        if q_c:
            like = f"%{q_c.lower()}%"
            clauses.append(
                "(LOWER(name) LIKE ? OR LOWER(short_name) LIKE ? OR LOWER(city) LIKE ? "
                "OR LOWER(country) LIKE ? OR LOWER(address) LIKE ? OR LOWER(services_id) LIKE ? "
                "OR LOWER(services_en) LIKE ? OR LOWER(platforms_json) LIKE ?)"
            )
            params.extend([like] * 8)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with self._connect() as con:
            rows = con.execute(
                f"SELECT * FROM genomic_labs {where_sql} ORDER BY sort_order ASC, name ASC",
                params,
            ).fetchall()

        items = [self._format_lab(r) for r in rows]
        return {"total": len(items), "items": items}

    def get_lab_detail(self, slug: str) -> Optional[dict[str, Any]]:
        with self._connect() as con:
            row = con.execute(
                "SELECT * FROM genomic_labs WHERE slug = ?", [slug]
            ).fetchone()
        return self._format_lab(row) if row is not None else None

    def list_brin_datasets(
        self,
        q: Optional[str] = None,
        category: Optional[str] = None,
        limit: int = 24,
        offset: int = 0,
        source_label: str = "sqlite_curated_brin_rin",
    ) -> dict[str, Any]:
        q_c = _clean_filter(q)
        c_c = _clean_filter(category)
        clauses: list[str] = []
        params: list[Any] = []
        if c_c:
            clauses.append("LOWER(category) = LOWER(?)")
            params.append(c_c)
        if q_c:
            like = f"%{q_c.lower()}%"
            clauses.append(
                "(LOWER(title) LIKE ? OR LOWER(COALESCE(description, '')) LIKE ? "
                "OR LOWER(authors_json) LIKE ? OR LOWER(subjects_json) LIKE ? "
                "OR LOWER(global_id) LIKE ?)"
            )
            params.extend([like] * 5)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        lim = max(1, min(100, int(limit)))
        off = max(0, int(offset))

        with self._connect() as con:
            total = int(
                con.execute(
                    f"SELECT COUNT(*) FROM brin_datasets {where_sql}", params
                ).fetchone()[0]
            )
            rows = con.execute(
                f"SELECT * FROM brin_datasets {where_sql} ORDER BY published_at DESC, title ASC LIMIT ? OFFSET ?",
                [*params, lim, off],
            ).fetchall()

        items = [
            {
                "global_id": r["global_id"],
                "title": r["title"],
                "url": r["url"],
                "published_at": r["published_at"],
                "publisher": r["publisher"],
                "authors": _safe_json(r["authors_json"], []),
                "subjects": _safe_json(r["subjects_json"], []),
                "description": r["description"],
                "category": r["category"],
            }
            for r in rows
        ]
        return {
            "source": source_label,
            "live": False,
            "query": q_c or "",
            "total": total,
            "limit": lim,
            "offset": off,
            "items": items,
        }

    def get_indonesia_publishers(self) -> dict[str, Any]:
        with self._connect() as con:
            pub_rows = con.execute(
                "SELECT * FROM id_publishers ORDER BY num_datasets DESC, title ASC"
            ).fetchall()
            src_rows = con.execute(
                """
                SELECT id, name, region, api_type, endpoint_url, portal_url,
                       license, status_code, verified_at, notes_id, notes_en
                FROM data_sources
                ORDER BY CASE region WHEN 'ID' THEN 0 ELSE 1 END, id ASC
                """
            ).fetchall()

        publishers = [
            {
                "org_key": r["org_key"],
                "title": r["title"],
                "city": r["city"],
                "num_datasets": int(r["num_datasets"]),
                "homepage": r["homepage"],
                "gbif_url": r["gbif_url"],
                "datasets": _safe_json(r["datasets_json"], []),
            }
            for r in pub_rows
        ]
        data_sources = [
            {**dict(r), "url": r["endpoint_url"], "status": int(r["status_code"])}
            for r in src_rows
        ]
        return {
            "total_publishers": len(publishers),
            "publishers": publishers,
            "data_sources": data_sources,
        }

    def get_barcoded_species(self) -> list[dict[str, Any]]:
        with self._connect() as con:
            rows = con.execute(
                """
                SELECT id, slug, scientific_name, common_name_id, kingdom, bioregion,
                       iucn_status, primary_photo_url, primary_photo_thumb,
                       accession, accession_url, gene, bp_length, gc_percent, sequence
                FROM species
                WHERE has_barcode = 1 AND sequence IS NOT NULL
                """
            ).fetchall()
        return [dict(r) for r in rows]

    def get_species_lookup_map(self) -> dict[str, dict[str, Any]]:
        with self._connect() as con:
            rows = con.execute(
                """
                SELECT slug, scientific_name, common_name_id, kingdom, bioregion,
                       accession, accession_url, primary_photo_thumb, primary_photo_url
                FROM species
                """
            ).fetchall()
        lookup: dict[str, dict[str, Any]] = {}
        for r in rows:
            d = dict(r)
            lookup[d["scientific_name"].lower()] = d
            lookup[d["common_name_id"].lower()] = d
            lookup[d["slug"].lower()] = d
        return lookup

    def get_phylogeny_tree(
        self,
        kingdom: Optional[str] = None,
        bioregion: Optional[str] = None,
        has_barcode: Optional[str] = None,
        q: Optional[str] = None,
    ) -> dict[str, Any]:
        k_c = _clean_filter(kingdom)
        b_c = _clean_filter(bioregion)
        hb_c = _clean_filter(has_barcode)
        q_c = _clean_filter(q)

        clauses: list[str] = []
        params: list[Any] = []
        if k_c:
            clauses.append("LOWER(kingdom) = LOWER(?)")
            params.append(k_c)
        if b_c:
            clauses.append("(LOWER(bioregion) = LOWER(?) OR LOWER(bioregions_json) LIKE ?)")
            params.extend([b_c, f'%"{b_c.lower()}"%'])
        if hb_c in {"1", "true"}:
            clauses.append("has_barcode = 1")
        elif hb_c in {"0", "false"}:
            clauses.append("has_barcode = 0")
        if q_c:
            like = f"%{q_c.lower()}%"
            clauses.append(
                "(LOWER(scientific_name) LIKE ? OR LOWER(common_name_id) LIKE ? "
                "OR LOWER(COALESCE(family, '')) LIKE ? OR LOWER(COALESCE(order_name, '')) LIKE ?)"
            )
            params.extend([like] * 4)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with self._connect() as con:
            rows = con.execute(
                f"""
                SELECT slug, scientific_name, common_name_id, kingdom, phylum, class_name,
                       order_name, family, bioregion, iucn_status, endemic,
                       has_barcode, accession, gene, primary_photo_thumb,
                       primary_photo_url, occurrence_count
                FROM species
                {where_sql}
                ORDER BY kingdom ASC, phylum ASC, class_name ASC, order_name ASC, family ASC, scientific_name ASC
                """,
                params,
            ).fetchall()

        root: dict[str, Any] = {
            "name": "Biodiversitas Indonesia (GBIF Backbone)",
            "rank": "Root",
            "count": len(rows),
            "species_count": len(rows),
            "children": [],
        }

        def get_or_add(parent: dict[str, Any], name: str, rank: str) -> dict[str, Any]:
            for c in parent["children"]:
                if c["name"] == name and c["rank"] == rank:
                    c["count"] += 1
                    c["species_count"] += 1
                    return c
            node = {"name": name, "rank": rank, "count": 1, "species_count": 1, "children": []}
            parent["children"].append(node)
            return node

        for r in rows:
            k_node = get_or_add(root, r["kingdom"] or "Unknown", "Kingdom")
            p_node = get_or_add(k_node, r["phylum"] or "Unassigned Phylum", "Phylum")
            c_node = get_or_add(p_node, r["class_name"] or "Unassigned Class", "Class")
            o_node = get_or_add(c_node, r["order_name"] or "Unassigned Order", "Order")
            f_node = get_or_add(o_node, r["family"] or "Unassigned Family", "Family")
            f_node["children"].append(
                {
                    "name": r["scientific_name"],
                    "rank": "Species",
                    "count": 1,
                    "species_count": 1,
                    "slug": r["slug"],
                    "common_name_id": r["common_name_id"],
                    "kingdom": r["kingdom"],
                    "bioregion": r["bioregion"],
                    "iucn_status": r["iucn_status"],
                    "endemic": bool(r["endemic"]),
                    "has_barcode": bool(r["has_barcode"]),
                    "accession": r["accession"],
                    "gene": r["gene"],
                    "primary_photo_thumb": r["primary_photo_thumb"],
                    "primary_photo_url": r["primary_photo_url"],
                    "occurrence_count": int(r["occurrence_count"]),
                }
            )

        return {
            "taxonomy_source": "GBIF Backbone Taxonomy (Hierarki taksonomi terverifikasi, bukan pohon filogenetik molekuler terestimasi)",
            "total": len(rows),
            "total_species": len(rows),
            "tree": root,
        }

    def _format_structure(self, row: sqlite3.Row, include_sequence: bool) -> dict[str, Any]:
        d = dict(row)
        out: dict[str, Any] = {
            "id": d["id"],
            "species_id": int(d["species_id"]),
            "slug": d["slug"],
            "source_type": d["source_type"],
            "relation_type": d["relation_type"],
            "category": d["category"],
            "pdb_id": d["pdb_id"],
            "uniprot_acc": d["uniprot_acc"],
            "gene_name": d["gene_name"],
            "protein_name": d["protein_name"],
            "organism_name": d["organism_name"],
            "method": d["method"],
            "resolution_angstrom": float(d["resolution_angstrom"]) if d["resolution_angstrom"] is not None else None,
            "mean_plddt": float(d["mean_plddt"]) if d["mean_plddt"] is not None else None,
            "length_aa": int(d["length_aa"]),
            "bcif_url": d["bcif_url"],
            "cif_url": d["cif_url"],
            "pae_image_url": d["pae_image_url"],
            "source_url": d["source_url"],
            "uniprot_url": d["uniprot_url"],
            "pubmed_doi": d["pubmed_doi"],
            "domains": _safe_json(d["domains_json"], []),
            "summary_id": d["summary_id"],
            "summary_en": d["summary_en"],
            "is_featured": bool(d["is_featured"]),
            "sort_order": int(d["sort_order"]),
            "verified_at": d["verified_at"],
            "species": {
                "slug": d["slug"],
                "scientific_name": d["scientific_name"],
                "common_name_id": d["common_name_id"],
                "common_name_en": d["common_name_en"],
                "kingdom": d["kingdom"],
                "bioregion": d["bioregion"],
                "primary_photo_url": d["primary_photo_url"],
                "primary_photo_thumb": d["primary_photo_thumb"],
                "gene": d["species_gene"],
                "accession": d["accession"],
                "accession_url": d["accession_url"],
            },
        }
        if include_sequence:
            out["sequence_aa"] = d.get("sequence_aa")
        return out

    def list_structures(
        self,
        species: Optional[str] = None,
        source_type: Optional[str] = None,
        relation_type: Optional[str] = None,
        category: Optional[str] = None,
        featured: Optional[str] = None,
        q: Optional[str] = None,
        limit: int = 48,
        offset: int = 0,
    ) -> dict[str, Any]:
        sp_c = _clean_filter(species)
        src_c = _clean_filter(source_type)
        rel_c = _clean_filter(relation_type)
        cat_c = _clean_filter(category)
        f_c = _clean_filter(featured)
        q_c = _clean_filter(q)

        clauses: list[str] = []
        params: list[Any] = []
        if sp_c:
            clauses.append("LOWER(p.slug) = LOWER(?)")
            params.append(sp_c)
        if src_c:
            clauses.append("UPPER(p.source_type) = UPPER(?)")
            params.append(src_c)
        if rel_c:
            clauses.append("UPPER(p.relation_type) = UPPER(?)")
            params.append(rel_c)
        if cat_c:
            clauses.append("UPPER(p.category) = UPPER(?)")
            params.append(cat_c)
        if f_c in {"1", "true"}:
            clauses.append("p.is_featured = 1")
        if q_c:
            like = f"%{q_c.lower()}%"
            clauses.append(
                "(LOWER(p.protein_name) LIKE ? OR LOWER(p.organism_name) LIKE ? OR LOWER(s.common_name_id) LIKE ? "
                "OR LOWER(COALESCE(p.pdb_id, '')) LIKE ? OR LOWER(COALESCE(p.uniprot_acc, '')) LIKE ? OR LOWER(COALESCE(p.gene_name, '')) LIKE ?)"
            )
            params.extend([like] * 6)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with self._connect() as con:
            total = con.execute(
                f"SELECT COUNT(*) FROM protein_structures p JOIN species s ON s.id = p.species_id {where_sql}",
                params,
            ).fetchone()[0]
            rows = con.execute(
                f"""
                SELECT p.id, p.species_id, p.slug, p.source_type, p.relation_type, p.category,
                       p.pdb_id, p.uniprot_acc, p.gene_name, p.protein_name, p.organism_name,
                       p.method, p.resolution_angstrom, p.mean_plddt, p.length_aa,
                       p.bcif_url, p.cif_url, p.pae_image_url, p.source_url, p.uniprot_url,
                       p.pubmed_doi, p.domains_json, p.summary_id, p.summary_en,
                       p.is_featured, p.sort_order, p.verified_at,
                       s.common_name_id, s.common_name_en, s.scientific_name, s.kingdom, s.bioregion,
                       s.primary_photo_url, s.primary_photo_thumb, s.gene AS species_gene,
                       s.accession, s.accession_url
                FROM protein_structures p
                JOIN species s ON s.id = p.species_id
                {where_sql}
                ORDER BY p.is_featured DESC, p.sort_order ASC, p.id ASC
                LIMIT ? OFFSET ?
                """,
                [*params, limit, offset],
            ).fetchall()

        return {
            "total": int(total),
            "items": [self._format_structure(r, False) for r in rows],
        }

    def get_structure_detail(self, struct_id: str) -> Optional[dict[str, Any]]:
        with self._connect() as con:
            row = con.execute(
                """
                SELECT p.*, s.common_name_id, s.common_name_en, s.scientific_name, s.kingdom, s.bioregion,
                       s.primary_photo_url, s.primary_photo_thumb, s.gene AS species_gene,
                       s.accession, s.accession_url
                FROM protein_structures p
                JOIN species s ON s.id = p.species_id
                WHERE LOWER(p.id) = LOWER(?)
                LIMIT 1
                """,
                [struct_id.strip()],
            ).fetchone()
        if not row:
            return None
        return {**self._format_structure(row, True), "url_resolution": "sqlite_snapshot"}


store = SqliteStore()
