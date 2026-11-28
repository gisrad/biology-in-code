"""eDNA metabarcoding CSV/TSV parser and ecological diversity engine."""

from __future__ import annotations

import csv
import io
import math
from collections import defaultdict
from typing import Any


class InvalidEdnaCsvError(ValueError):
    """Raised when uploaded eDNA CSV/TSV data is malformed or lacks required columns."""


STATION_ID_ALIASES = ("station_id", "station", "site_id", "sample_id")
TAXON_ALIASES = ("taxon_name", "taxon", "species", "scientific_name", "otu")
READS_ALIASES = ("reads", "read_count", "count", "abundance")


def _detect_delimiter(sample_text: str) -> str:
    """Detect CSV/TSV delimiter safely using csv.Sniffer with robust fallback."""
    lines = [ln for ln in sample_text.splitlines() if ln.strip()][:10]
    snippet = "\n".join(lines)
    if not snippet:
        return ","
    try:
        dialect = csv.Sniffer().sniff(snippet, delimiters=",\t;|")
        return dialect.delimiter
    except csv.Error:
        first_line = lines[0]
        if "\t" in first_line:
            return "\t"
        if ";" in first_line and "," not in first_line:
            return ";"
        return ","


def _find_column(field_map: dict[str, str], aliases: tuple[str, ...]) -> str | None:
    for alias in aliases:
        if alias in field_map:
            return field_map[alias]
    return None


def compute_alpha_diversity(counts: list[int]) -> tuple[int, float, float, float]:
    """Compute (richness S, Shannon H', Simpson 1-D, Pielou J') for positive abundance counts."""
    positive = [c for c in counts if c > 0]
    richness = len(positive)
    total = sum(positive)
    if richness == 0 or total <= 0:
        return 0, 0.0, 0.0, 0.0

    probs = [c / total for c in positive]
    shannon_h = -sum(p * math.log(p) for p in probs if p > 0.0)
    simpson_1_d = 1.0 - sum(p * p for p in probs)
    if richness <= 1:
        pielou_j = 0.0
    else:
        pielou_j = shannon_h / math.log(richness)

    return (
        richness,
        round(max(0.0, shannon_h), 4),
        round(max(0.0, min(1.0, simpson_1_d)), 4),
        round(max(0.0, min(1.0, pielou_j)), 4),
    )


def compute_bray_curtis_pair(
    vec_a: dict[str, int], vec_b: dict[str, int]
) -> float:
    """Compute pairwise Bray-Curtis dissimilarity in [0.0, 1.0]."""
    total_a = sum(vec_a.values())
    total_b = sum(vec_b.values())
    denom = total_a + total_b
    if denom <= 0:
        return 0.0
    shared_min = 0
    for taxon, count_a in vec_a.items():
        count_b = vec_b.get(taxon, 0)
        if count_b > 0:
            shared_min += min(count_a, count_b)
    bc = 1.0 - (2.0 * shared_min) / denom
    return round(max(0.0, min(1.0, bc)), 4)


def profile_edna_csv(csv_text: str) -> dict[str, Any]:
    """Parse eDNA metabarcoding CSV/TSV text and compute alpha & beta diversity metrics."""
    if not csv_text or not csv_text.strip():
        raise InvalidEdnaCsvError("Konten CSV/TSV kosong.")

    cleaned_text = csv_text.lstrip("\ufeff").strip()
    delimiter = _detect_delimiter(cleaned_text)

    reader = csv.DictReader(io.StringIO(cleaned_text), delimiter=delimiter)
    if not reader.fieldnames:
        raise InvalidEdnaCsvError("Header CSV/TSV tidak ditemukan.")

    field_map = {
        name.strip().lower(): name
        for name in reader.fieldnames
        if name is not None and name.strip()
    }

    col_station = _find_column(field_map, STATION_ID_ALIASES)
    col_taxon = _find_column(field_map, TAXON_ALIASES)
    col_reads = _find_column(field_map, READS_ALIASES)

    missing: list[str] = []
    if not col_station:
        missing.append("station_id")
    if not col_taxon:
        missing.append("taxon_name")
    if not col_reads:
        missing.append("reads")
    if missing:
        raise InvalidEdnaCsvError(
            f"Kolom wajib tidak ditemukan pada CSV/TSV: {', '.join(missing)}. "
            "Format wajib: station_id, taxon_name, reads."
        )

    col_station_name = field_map.get("station_name")
    col_lat = field_map.get("lat") or field_map.get("latitude")
    col_lon = field_map.get("lon") or field_map.get("longitude")
    col_habitat = field_map.get("habitat")

    station_meta: dict[str, dict[str, Any]] = {}
    station_order: list[str] = []
    station_taxa: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    overall_taxa: dict[str, int] = defaultdict(int)
    valid_rows = 0

    for row_idx, row in enumerate(reader, start=2):
        raw_sid = (row.get(col_station) or "").strip()
        raw_taxon = (row.get(col_taxon) or "").strip()
        raw_reads = (row.get(col_reads) or "").strip()

        if not raw_sid and not raw_taxon and not raw_reads:
            continue
        if not raw_sid or not raw_taxon:
            raise InvalidEdnaCsvError(
                f"Baris {row_idx} tidak lengkap: station_id atau taxon_name kosong."
            )

        try:
            reads_float = float(raw_reads)
            reads_int = int(round(reads_float))
        except ValueError as exc:
            raise InvalidEdnaCsvError(
                f"Baris {row_idx}: nilai reads '{raw_reads}' bukan angka valid."
            ) from exc

        if reads_int < 0:
            raise InvalidEdnaCsvError(
                f"Baris {row_idx}: nilai reads tidak boleh negatif ({reads_int})."
            )

        if raw_sid not in station_meta:
            station_order.append(raw_sid)
            s_name = (
                (row.get(col_station_name) or "").strip()
                if col_station_name
                else raw_sid
            ) or raw_sid
            habitat = (
                (row.get(col_habitat) or "").strip()
                if col_habitat
                else "Tidak diketahui"
            ) or "Tidak diketahui"
            lat_val = 0.0
            lon_val = 0.0
            if col_lat and (row.get(col_lat) or "").strip():
                try:
                    lat_val = float(str(row.get(col_lat)).strip())
                except ValueError:
                    lat_val = 0.0
            if col_lon and (row.get(col_lon) or "").strip():
                try:
                    lon_val = float(str(row.get(col_lon)).strip())
                except ValueError:
                    lon_val = 0.0
            station_meta[raw_sid] = {
                "station_id": raw_sid,
                "station_name": s_name,
                "lat": round(lat_val, 5),
                "lon": round(lon_val, 5),
                "habitat": habitat,
            }

        station_taxa[raw_sid][raw_taxon] += reads_int
        overall_taxa[raw_taxon] += reads_int
        valid_rows += 1

    if valid_rows == 0 or not station_order:
        raise InvalidEdnaCsvError(
            "Tidak ada baris data eDNA valid yang dapat dianalisis."
        )

    stations_out: list[dict[str, Any]] = []
    total_reads_all = 0

    for sid in station_order:
        meta = station_meta[sid]
        taxa_counts = station_taxa[sid]
        st_total = sum(taxa_counts.values())
        total_reads_all += st_total

        richness, shannon_h, simpson_1_d, pielou_j = compute_alpha_diversity(
            list(taxa_counts.values())
        )

        sorted_comp = sorted(
            taxa_counts.items(), key=lambda kv: (-kv[1], kv[0])
        )
        dominant_taxon = sorted_comp[0][0] if sorted_comp else "-"
        composition = [
            {
                "taxon": t_name,
                "reads": int(cnt),
                "rel_abundance": round(cnt / st_total, 4) if st_total > 0 else 0.0,
            }
            for t_name, cnt in sorted_comp
            if cnt > 0
        ]

        stations_out.append(
            {
                "station_id": meta["station_id"],
                "station_name": meta["station_name"],
                "lat": meta["lat"],
                "lon": meta["lon"],
                "habitat": meta["habitat"],
                "total_reads": int(st_total),
                "richness": richness,
                "shannon_h": shannon_h,
                "simpson_1_d": simpson_1_d,
                "pielou_j": pielou_j,
                "dominant_taxon": dominant_taxon,
                "composition": composition,
            }
        )

    bc_matrix: list[list[float]] = []
    for sid_a in station_order:
        row_vals: list[float] = []
        for sid_b in station_order:
            if sid_a == sid_b:
                row_vals.append(0.0)
            else:
                row_vals.append(
                    compute_bray_curtis_pair(station_taxa[sid_a], station_taxa[sid_b])
                )
        bc_matrix.append(row_vals)

    top_taxa_overall = [
        {"taxon": t_name, "total_reads": int(cnt)}
        for t_name, cnt in sorted(
            overall_taxa.items(), key=lambda kv: (-kv[1], kv[0])
        )
        if cnt > 0
    ]

    return {
        "station_count": len(station_order),
        "total_reads": int(total_reads_all),
        "unique_taxa": len(top_taxa_overall),
        "stations": stations_out,
        "bray_curtis": {
            "station_ids": station_order,
            "matrix": bc_matrix,
        },
        "top_taxa_overall": top_taxa_overall,
    }
