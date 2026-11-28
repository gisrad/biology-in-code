"""Biopython FASTA validation, GC% computation, marker inference, and local Smith-Waterman matching."""

from __future__ import annotations

import io
import math
import re
from typing import Any, Optional

import httpx
from Bio import SeqIO
from Bio.Align import PairwiseAligner

VALID_IUPAC_DNA = set("ACGTRYSWKMBDHVN")
MIN_SEQ_LENGTH = 20
MAX_SEQ_LENGTH = 20000

MARKER_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("rbcL", re.compile(r"\brbcl\b", re.IGNORECASE)),
    ("matK", re.compile(r"\bmatk\b", re.IGNORECASE)),
    ("COI", re.compile(r"\b(coi|cox1|co1)\b", re.IGNORECASE)),
    ("ITS", re.compile(r"\b(its|its1|its2)\b", re.IGNORECASE)),
    ("16S", re.compile(r"\b16s\b", re.IGNORECASE)),
]


class InvalidFastaError(ValueError):
    """Raised when input FASTA fails structural or IUPAC validation."""


def parse_and_validate_fasta(fasta_text: str) -> tuple[str, str, str]:
    """Parse FASTA via Biopython SeqIO and strictly validate IUPAC DNA alphabet.

    Returns (sequence_id, header_description, clean_uppercase_sequence).
    """
    if not fasta_text or not fasta_text.strip():
        raise InvalidFastaError("Input FASTA kosong. Masukkan sekuens DNA dalam format FASTA.")

    stripped = fasta_text.strip()
    if stripped.startswith(">"):
        records = list(SeqIO.parse(io.StringIO(stripped), "fasta"))
        if not records:
            raise InvalidFastaError(
                "Format FASTA tidak valid: tidak ditemukan catatan sekuens."
            )
        rec = records[0]
        seq_id = rec.id.strip() or "query_sequence"
        header_desc = rec.description.strip()
        raw_seq = str(rec.seq)
    else:
        # Allow headerless raw nucleotide sequence only if all non-whitespace chars are IUPAC DNA
        seq_id = "query_sequence"
        header_desc = ""
        raw_seq = stripped

    clean_seq = re.sub(r"\s+", "", raw_seq).upper()
    if not clean_seq:
        raise InvalidFastaError("Sekuens FASTA kosong setelah header.")

    invalid_chars = sorted(set(clean_seq) - VALID_IUPAC_DNA)
    if invalid_chars:
        preview = ", ".join(invalid_chars[:8])
        raise InvalidFastaError(
            f"Sekuens mengandung karakter non-IUPAC DNA yang tidak valid: {preview}"
        )

    if len(clean_seq) < MIN_SEQ_LENGTH:
        raise InvalidFastaError(
            f"Panjang sekuens terlalu pendek ({len(clean_seq)} bp); minimal {MIN_SEQ_LENGTH} bp."
        )

    if len(clean_seq) > MAX_SEQ_LENGTH:
        raise InvalidFastaError(
            f"Panjang sekuens melebihi batas ({MAX_SEQ_LENGTH} bp)."
        )

    return seq_id, header_desc, clean_seq


def calculate_gc_content(seq: str) -> float:
    """Compute GC content percentage rounded to 2 decimal places."""
    if not seq:
        return 0.0
    upper = seq.upper()
    gc = upper.count("G") + upper.count("C")
    return round((gc / len(upper)) * 100.0, 2)


def infer_marker_from_header(header_text: str) -> Optional[str]:
    """Infer genetic barcode marker from FASTA header text if present."""
    if not header_text:
        return None
    for marker, pattern in MARKER_PATTERNS:
        if pattern.search(header_text):
            return marker
    return None


def _build_local_aligner() -> PairwiseAligner:
    aligner = PairwiseAligner()
    aligner.mode = "local"
    aligner.match_score = 2.0
    aligner.mismatch_score = -1.0
    aligner.open_gap_score = -3.0
    aligner.extend_gap_score = -1.0
    return aligner


def _score_alignment(
    aligner: PairwiseAligner,
    query_seq: str,
    ref_seq: str,
    db_total_bp: int,
) -> tuple[float, float, float]:
    """Run local Smith-Waterman alignment and return (identity_pct, bit_score, e_value)."""
    alignments = aligner.align(query_seq, ref_seq)
    if len(alignments) == 0:
        return 0.0, 0.0, 10.0

    best = alignments[0]
    raw_score = float(best.score)

    q_blocks, r_blocks = best.aligned
    exact_matches = 0
    for (qs, qe), (rs, re_) in zip(q_blocks, r_blocks):
        seg_len = min(qe - qs, re_ - rs)
        for idx in range(seg_len):
            if query_seq[qs + idx] == ref_seq[rs + idx]:
                exact_matches += 1

    denom = max(1, min(len(query_seq), len(ref_seq)))
    identity_pct = round(min(100.0, (exact_matches / denom) * 100.0), 2)

    # Karlin-Altschul BLAST-like bit score & E-value approximation (+2/-1 DNA matrix)
    lam = 0.625
    k_param = 0.41
    bit_score = max(0.0, (lam * raw_score - math.log(k_param)) / math.log(2.0))
    search_space = max(1.0, float(len(query_seq)) * float(max(db_total_bp, len(ref_seq))))
    if bit_score > 600.0:
        e_val = 1e-180
    else:
        e_val = search_space * (2.0 ** (-bit_score))
    e_val = max(1e-180, min(10.0, e_val))
    # Clean scientific rounding
    e_val_rounded = float(f"{e_val:.2e}")
    return identity_pct, round(bit_score, 1), e_val_rounded


async def _try_live_ncbi_ping(accession_id: str) -> bool:
    """Optional lightweight NCBI E-utilities availability probe with graceful fallback."""
    url = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi"
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(3.0)) as client:
            resp = await client.get(
                url,
                params={"db": "nuccore", "id": accession_id, "retmode": "json"},
            )
            return resp.status_code == 200
    except Exception:
        return False


async def match_fasta_sequence(
    fasta_text: str,
    taxa_catalog: list[dict[str, Any]],
    occ_counts: dict[str, int],
    include_live_lookup: bool = False,
    top_k: int = 5,
) -> dict[str, Any]:
    """Validate FASTA and align locally against Indonesia reference DNA barcode library."""
    seq_id, header_desc, clean_seq = parse_and_validate_fasta(fasta_text)
    gc_pct = calculate_gc_content(clean_seq)
    inferred_marker = infer_marker_from_header(f"{seq_id} {header_desc}")

    aligner = _build_local_aligner()
    db_total_bp = sum(len(str(t.get("reference_sequence", ""))) for t in taxa_catalog)

    scored_hits: list[dict[str, Any]] = []
    for taxon in taxa_catalog:
        ref_seq = str(taxon.get("reference_sequence", "")).strip().upper()
        if not ref_seq:
            continue
        identity_pct, bit_score, e_val = _score_alignment(
            aligner, clean_seq, ref_seq, db_total_bp
        )
        realms = taxon.get("realms") or ["Sunda"]
        scored_hits.append(
            {
                "taxon_id": taxon["taxon_id"],
                "scientific_name": taxon["scientific_name"],
                "vernacular_name": taxon["vernacular_name"],
                "identity_pct": identity_pct,
                "e_value": e_val,
                "bit_score": bit_score,
                "marker_gene": taxon["marker_gene"],
                "accession_id": taxon["accession_id"],
                "bold_bin": taxon["bold_bin"],
                "iucn_status": taxon["iucn_status"],
                "realm": str(realms[0]),
                "occurrence_count": int(occ_counts.get(taxon["taxon_id"], 0)),
            }
        )

    scored_hits.sort(
        key=lambda h: (-h["identity_pct"], -h["bit_score"], h["e_value"])
    )
    top_hits = scored_hits[:top_k]

    detected_marker = inferred_marker or (
        top_hits[0]["marker_gene"] if top_hits else "rbcL"
    )

    provenance = "curated_barcode_library"
    if include_live_lookup and top_hits:
        live_ok = await _try_live_ncbi_ping(top_hits[0]["accession_id"])
        if live_ok:
            provenance = "hybrid_live_barcode"

    return {
        "valid": True,
        "sequence_id": seq_id,
        "sequence_length": len(clean_seq),
        "gc_content_pct": gc_pct,
        "detected_marker": detected_marker,
        "provenance": provenance,
        "matches": top_hits,
    }
