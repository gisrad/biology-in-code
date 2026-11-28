"""Health, taxon search/detail, and DNA FASTA sequence matching endpoints."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from app.config import APP_VERSION
from app.schemas.models import (
    HealthResponse,
    SequenceMatchRequest,
    SequenceMatchResponse,
    TaxonDetailResponse,
    TaxonSearchResponse,
)
from app.services.duckdb_store import store
from app.services.gbif_client import gbif_client
from app.services.sequence_matcher import InvalidFastaError, match_fasta_sequence

router = APIRouter(tags=["Taxon & Bioinformatics"])


@router.get("/health", response_model=HealthResponse)
async def get_health() -> HealthResponse:
    stats = store.get_health_stats()
    return HealthResponse(
        status="ok" if stats["duckdb_ready"] else "degraded",
        duckdb_ready=stats["duckdb_ready"],
        total_occurrences=stats["total_occurrences"],
        total_taxa=stats["total_taxa"],
        h3_cells_r5=stats["h3_cells_r5"],
        provenance="curated_geoparquet",
        version=APP_VERSION,
    )


@router.get("/taxon/search", response_model=TaxonSearchResponse)
async def search_taxon(
    q: Optional[str] = Query(default=None, description="Search scientific/vernacular name, family, marker"),
    realm: Optional[str] = Query(default=None, description="Sunda | Wallacea | Sahul"),
    iucn: Optional[str] = Query(default=None, description="CR | EN | VU | NT | LC"),
    min_elev: Optional[int] = Query(default=None, ge=0, le=5000),
    max_elev: Optional[int] = Query(default=None, ge=0, le=5000),
    year_from: Optional[int] = Query(default=None, ge=1800, le=2100),
    year_to: Optional[int] = Query(default=None, ge=1800, le=2100),
    include_live_gbif: bool = Query(default=True),
) -> TaxonSearchResponse:
    try:
        result = store.search_taxa(
            q=q,
            realm=realm,
            iucn=iucn,
            min_elev=min_elev,
            max_elev=max_elev,
            year_from=year_from,
            year_to=year_to,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    live_count: int = 0
    provenance = "curated_geoparquet"
    if include_live_gbif:
        taxon_key: Optional[int] = None
        if len(result["items"]) == 1:
            taxon_key = int(result["items"][0]["gbif_taxon_key"])
        elif result["query"] and result["items"]:
            # Use exact query against GBIF Indonesia occurrences
            taxon_key = None
        fetched_count = await gbif_client.get_indonesia_occurrence_count(
            query=result["query"] or None,
            taxon_key=taxon_key,
        )
        if fetched_count is not None:
            live_count = fetched_count
            provenance = "hybrid_live_curated"

    return TaxonSearchResponse(
        query=result["query"],
        total_taxa=result["total_taxa"],
        total_occurrences=result["total_occurrences"],
        provenance=provenance,
        live_gbif_count=live_count,
        items=result["items"],
    )


@router.get("/taxon/{taxon_id}", response_model=TaxonDetailResponse)
async def get_taxon_detail(taxon_id: str) -> TaxonDetailResponse:
    try:
        detail = store.get_taxon_detail(taxon_id)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    if detail is None:
        raise HTTPException(
            status_code=404,
            detail=f"Taxon '{taxon_id}' tidak ditemukan pada atlas biodiversitas Indonesia.",
        )
    return TaxonDetailResponse(**detail)


@router.post("/sequence/match", response_model=SequenceMatchResponse)
async def match_sequence(payload: SequenceMatchRequest) -> SequenceMatchResponse:
    try:
        taxa_catalog = store.get_all_taxa()
        occ_counts = store.get_occurrence_counts_by_taxon()
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    try:
        result = await match_fasta_sequence(
            fasta_text=payload.fasta,
            taxa_catalog=taxa_catalog,
            occ_counts=occ_counts,
            include_live_lookup=payload.include_live_lookup,
            top_k=5,
        )
    except InvalidFastaError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    top_geojson = {"type": "FeatureCollection", "features": []}
    if result["matches"]:
        top_taxon_id = result["matches"][0]["taxon_id"]
        top_geojson = store.build_taxon_geojson(top_taxon_id)

    return SequenceMatchResponse(
        valid=result["valid"],
        sequence_id=result["sequence_id"],
        sequence_length=result["sequence_length"],
        gc_content_pct=result["gc_content_pct"],
        detected_marker=result["detected_marker"],
        provenance=result["provenance"],
        matches=result["matches"],
        top_taxon_geojson=top_geojson,
    )
