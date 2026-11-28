"""Bioinformatics DNA matching & eDNA community diversity analysis engines (v2.0 parity)."""

from __future__ import annotations

import csv
import io
import math
import re
from collections import defaultdict
from typing import Any

from app.config import SEQUENCING_REFERRAL

VALID_IUPAC_DNA = set("ACGTRYSWKMBDHVN")
TAXON_ALIASES = ("species", "taxon_name", "taxon", "scientific_name", "otu")
READS_ALIASES = ("reads", "count", "read_count", "abundance")


class InvalidInputError(ValueError):
    """Raised on invalid FASTA sequence or malformed eDNA CSV/TSV."""


def parse_dna_input(raw: str) -> tuple[str, str]:
    trimmed = (raw or "").strip()
    if not trimmed:
        raise InvalidInputError(
            "Sekuens DNA kosong. Masukkan FASTA atau sekuens nukleotida (minimal 30 bp)."
        )
    seq_id = "query_sequence"
    if trimmed.startswith(">"):
        lines = trimmed.splitlines()
        header = lines[0][1:].strip()
        seq_id = header.split()[0] if header.split() else "query_sequence"
        body_lines = []
        for ln in lines[1:]:
            if ln.strip().startswith(">"):
                break
            body_lines.append(ln)
        raw_seq = "".join(body_lines)
    else:
        raw_seq = trimmed

    upper = re.sub(r"\s+", "", raw_seq).upper()
    if set(upper) - VALID_IUPAC_DNA:
        raise InvalidInputError(
            "Sekuens mengandung karakter non-DNA yang tidak valid. Gunakan huruf ACGTN/IUPAC."
        )
    filtered = re.sub(r"[^ACGTN]", "N", upper)
    if len(filtered) < 30:
        raise InvalidInputError(
            f"Panjang sekuens terlalu pendek ({len(filtered)} bp); minimal 30 bp."
        )
    if len(filtered) > 20000:
        raise InvalidInputError("Panjang sekuens melebihi batas 20.000 bp.")
    return seq_id, filtered


def compute_gc_percent(seq: str) -> float:
    if not seq:
        return 0.0
    gc = seq.count("G") + seq.count("C")
    return round((gc / len(seq)) * 100.0, 2)


def compute_gc_window(seq: str, win: int = 25, step: int = 10) -> list[dict[str, Any]]:
    if len(seq) <= win:
        gc = compute_gc_percent(seq)
        return [{"start": 1, "end": len(seq), "gc": gc, "gc_percent": gc}]
    out: list[dict[str, Any]] = []
    for i in range(0, len(seq) - win + 1, step):
        gc = compute_gc_percent(seq[i : i + win])
        out.append({"start": i + 1, "end": i + win, "gc": gc, "gc_percent": gc})
    return out


def _kmer_set(seq: str, k: int = 6) -> set[str]:
    return {
        seq[i : i + k]
        for i in range(max(0, len(seq) - k + 1))
        if "N" not in seq[i : i + k]
    }


def _kmer_jaccard(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    inter = len(a & b)
    union = len(a) + len(b) - inter
    return inter / union if union > 0 else 0.0


def _align_sliding_overlap(query: str, ref: str) -> dict[str, Any]:
    m, n = len(query), len(ref)
    min_overlap = min(30, m, n)

    ref_kmers: dict[str, list[int]] = defaultdict(list)
    for j in range(max(0, n - 5)):
        km = ref[j : j + 6]
        if len(ref_kmers[km]) < 8:
            ref_kmers[km].append(j)

    offset_votes: dict[int, int] = defaultdict(int)
    for i in range(max(0, m - 5)):
        hits = ref_kmers.get(query[i : i + 6])
        if hits:
            for j in hits:
                offset_votes[j - i] += 1

    candidate_offsets = [
        off for off, _ in sorted(offset_votes.items(), key=lambda kv: -kv[1])[:12]
    ] or [0]

    best_score = -1.0
    best_matches = 0
    best_overlap = 0
    best_q_start = 0
    best_r_start = 0

    for off in candidate_offsets:
        q_start = max(0, -off)
        r_start = max(0, off)
        overlap = min(m - q_start, n - r_start)
        if overlap < min_overlap:
            continue
        matches = sum(
            1
            for k in range(overlap)
            if query[q_start + k] == ref[r_start + k]
        )
        score = (matches / overlap) * min(overlap, min(m, n))
        if score > best_score:
            best_score = score
            best_matches = matches
            best_overlap = overlap
            best_q_start = q_start
            best_r_start = r_start

    if best_overlap == 0:
        overlap = min(m, n)
        best_matches = sum(1 for k in range(overlap) if query[k] == ref[k])
        best_overlap = overlap
        best_q_start = 0
        best_r_start = 0

    identity_pct = round((best_matches / max(1, best_overlap)) * 100.0, 2)
    disp_len = min(120, best_overlap)
    q_seg = query[best_q_start : best_q_start + disp_len]
    r_seg = ref[best_r_start : best_r_start + disp_len]
    match_line = "".join("|" if q_seg[k] == r_seg[k] else "." for k in range(disp_len))

    return {
        "identity_pct": identity_pct,
        "overlap_bp": best_overlap,
        "alignment": {
            "query_aligned": q_seg,
            "match_line": match_line,
            "ref_aligned": r_seg,
            "start_query": best_q_start + 1,
            "start_ref": best_r_start + 1,
        },
    }


def match_dna_sequence(
    raw_sequence: str, barcoded_species: list[dict[str, Any]]
) -> dict[str, Any]:
    seq_id, clean_seq = parse_dna_input(raw_sequence)
    q_kmers = _kmer_set(clean_seq, 6)

    prefiltered = sorted(
        (
            (sp, _kmer_jaccard(q_kmers, _kmer_set(sp["sequence"].upper(), 6)))
            for sp in barcoded_species
        ),
        key=lambda item: -item[1],
    )[:16]

    matches = []
    for sp, jacc in prefiltered:
        aln = _align_sliding_overlap(clean_seq, sp["sequence"].upper())
        matches.append(
            {
                "slug": sp["slug"],
                "scientific_name": sp["scientific_name"],
                "common_name_id": sp["common_name_id"],
                "kingdom": sp["kingdom"],
                "bioregion": sp["bioregion"],
                "iucn_status": sp["iucn_status"],
                "primary_photo_url": sp["primary_photo_url"],
                "primary_photo_thumb": sp["primary_photo_thumb"],
                "accession": sp["accession"],
                "accession_url": sp["accession_url"],
                "gene": sp["gene"],
                "ref_bp_length": sp["bp_length"],
                "identity_pct": aln["identity_pct"],
                "overlap_bp": aln["overlap_bp"],
                "kmer_jaccard": round(jacc, 4),
                "alignment": aln["alignment"],
            }
        )

    matches.sort(key=lambda m: (-m["identity_pct"], -m["overlap_bp"]))
    return {
        "sequence_id": seq_id,
        "sequence_length": len(clean_seq),
        "bp_length": len(clean_seq),
        "gc_percent": compute_gc_percent(clean_seq),
        "gc_window": compute_gc_window(clean_seq, 25, 10),
        "reference_barcodes_searched": len(barcoded_species),
        "matches": matches[:5],
        "sequencing_referral": SEQUENCING_REFERRAL,
    }


def _detect_delimiter(text: str) -> str:
    first = next((ln for ln in text.splitlines() if ln.strip()), "")
    best, best_cnt = ",", 0
    for d in ("\t", ",", ";", "|"):
        cnt = first.count(d)
        if cnt > best_cnt:
            best, best_cnt = d, cnt
    return best


def analyze_edna_csv(
    csv_text: str, species_lookup: dict[str, dict[str, Any]]
) -> dict[str, Any]:
    cleaned = (csv_text or "").lstrip("\ufeff").strip()
    if not cleaned:
        raise InvalidInputError(
            "Konten CSV/TSV kosong. Gunakan format: species,reads."
        )

    delim = _detect_delimiter(cleaned)
    reader = csv.DictReader(io.StringIO(cleaned), delimiter=delim)
    if not reader.fieldnames:
        raise InvalidInputError("Header CSV/TSV tidak ditemukan.")

    field_map = {
        name.strip().lower(): name
        for name in reader.fieldnames
        if name is not None and name.strip()
    }
    col_taxon = next((field_map[a] for a in TAXON_ALIASES if a in field_map), None)
    col_reads = next((field_map[a] for a in READS_ALIASES if a in field_map), None)
    if not col_taxon or not col_reads:
        raise InvalidInputError(
            "Kolom wajib tidak ditemukan. Sertakan kolom 'species' (atau 'taxon') dan 'reads' (atau 'count')."
        )

    taxon_reads: dict[str, int] = defaultdict(int)
    for row_idx, row in enumerate(reader, start=2):
        t_name = (row.get(col_taxon) or "").strip()
        r_raw = (row.get(col_reads) or "").strip()
        if not t_name and not r_raw:
            continue
        if not t_name:
            raise InvalidInputError(f"Baris {row_idx}: nama spesies/takson kosong.")
        try:
            r_val = float(r_raw)
        except ValueError as exc:
            raise InvalidInputError(
                f"Baris {row_idx}: nilai reads '{r_raw}' tidak valid."
            ) from exc
        r_int = int(round(r_val))
        if r_int < 0:
            raise InvalidInputError(
                f"Baris {row_idx}: nilai reads tidak boleh negatif ({r_int})."
            )
        taxon_reads[t_name] += r_int

    entries = sorted(
        [(t, cnt) for t, cnt in taxon_reads.items() if cnt > 0],
        key=lambda kv: (-kv[1], kv[0]),
    )
    if not entries:
        raise InvalidInputError("Tidak ada baris eDNA dengan reads > 0.")

    total_reads = sum(cnt for _, cnt in entries)
    richness = len(entries)
    shannon_h = 0.0
    sum_p2 = 0.0
    singletons = 0
    doubletons = 0

    for _, cnt in entries:
        p = cnt / total_reads
        shannon_h -= p * math.log(p)
        sum_p2 += p * p
        if cnt == 1:
            singletons += 1
        elif cnt == 2:
            doubletons += 1

    simpson_1_d = 1.0 - sum_p2
    pielou_j = shannon_h / math.log(richness) if richness > 1 else 0.0
    chao1 = richness + (
        (singletons * (singletons - 1)) / (2.0 * (doubletons + 1))
        if singletons > 0
        else 0.0
    )

    matched_count = 0
    unmatched: list[str] = []
    taxa = []
    for t_name, cnt in entries:
        hit = species_lookup.get(t_name.lower())
        if hit:
            matched_count += 1
        else:
            unmatched.append(t_name)
        taxa.append(
            {
                "taxon": t_name,
                "taxon_name": t_name,
                "reads": cnt,
                "rel_abundance": round(cnt / total_reads, 4),
                "matched": hit is not None,
                "slug": hit["slug"] if hit else None,
                "scientific_name": hit["scientific_name"] if hit else t_name,
                "common_name_id": hit["common_name_id"] if hit else None,
                "kingdom": hit["kingdom"] if hit else None,
                "bioregion": hit["bioregion"] if hit else None,
                "accession": hit["accession"] if hit else None,
                "accession_url": hit["accession_url"] if hit else None,
                "primary_photo_thumb": hit["primary_photo_thumb"] if hit else None,
                "primary_photo_url": hit["primary_photo_url"] if hit else None,
            }
        )

    rank_abundance = [
        {"rank": idx + 1, "taxon": t_name, "reads": cnt}
        for idx, (t_name, cnt) in enumerate(entries)
    ]

    indices = {
        "shannon_h": round(max(0.0, shannon_h), 4),
        "simpson_1_d": round(max(0.0, min(1.0, simpson_1_d)), 4),
        "pielou_j": round(max(0.0, min(1.0, pielou_j)), 4),
        "chao1": round(chao1, 2),
    }

    return {
        "total_reads": total_reads,
        "richness": richness,
        "matched": matched_count,
        "matched_catalog_count": matched_count,
        "unmatched": unmatched,
        "indices": indices,
        **indices,
        "taxa": taxa,
        "rank_abundance": rank_abundance,
        "sequencing_referral": SEQUENCING_REFERRAL,
    }
