"""FastAPI v2.0 router — 100% parity with Cloudflare Worker D1 routes."""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import JSONResponse

from app.services.analysis_engine import (
    InvalidInputError,
    analyze_edna_csv,
    match_dna_sequence,
)
from app.services.live_proxy import live_proxy
from app.services.sqlite_store import store

router = APIRouter(tags=["bio.transbulent.id v2.0"])


@router.get("/health")
async def get_health() -> dict[str, Any]:
    return store.get_health()


@router.get("/species")
async def list_species(
    q: Optional[str] = Query(default=None),
    kingdom: Optional[str] = Query(default=None),
    bioregion: Optional[str] = Query(default=None),
    iucn: Optional[str] = Query(default=None),
    endemic: Optional[str] = Query(default=None),
    has_barcode: Optional[str] = Query(default=None),
    organ: Optional[str] = Query(default=None),
    habit: Optional[str] = Query(default=None),
    sort: str = Query(default="occurrences"),
    limit: int = Query(default=24, ge=1, le=120),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    return store.list_species(
        q=q,
        kingdom=kingdom,
        bioregion=bioregion,
        iucn=iucn,
        endemic=endemic,
        has_barcode=has_barcode,
        organ=organ,
        habit=habit,
        sort=sort,
        limit=limit,
        offset=offset,
    )


@router.get("/species/{slug}")
async def get_species_detail(slug: str) -> dict[str, Any]:
    detail = store.get_species_detail(slug)
    if detail is None:
        raise HTTPException(
            status_code=404,
            detail=f"Spesies '{slug}' tidak ditemukan dalam katalog bio.transbulent.id.",
        )
    return detail


@router.get("/occurrences")
async def list_occurrences(
    species: Optional[str] = Query(default=None),
    kingdom: Optional[str] = Query(default=None),
    bioregion: Optional[str] = Query(default=None),
    bbox: Optional[str] = Query(default=None),
    limit: int = Query(default=500, ge=1, le=1000),
) -> dict[str, Any]:
    try:
        return store.list_occurrences(
            species=species,
            kingdom=kingdom,
            bioregion=bioregion,
            bbox=bbox,
            limit=limit,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/h3/summary")
async def get_h3_summary(
    resolution: int = Query(default=5),
    bioregion: Optional[str] = Query(default=None),
    limit: int = Query(default=1000, ge=1, le=2000),
) -> dict[str, Any]:
    try:
        return store.get_h3_summary(resolution=resolution, bioregion=bioregion, limit=limit)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/biogeography/turnover")
async def get_biogeography_turnover() -> dict[str, Any]:
    return store.get_biogeography_turnover()


@router.get("/export/species.geojson")
async def export_species_geojson(
    species: Optional[str] = Query(default=None),
    kingdom: Optional[str] = Query(default=None),
    bioregion: Optional[str] = Query(default=None),
    limit: int = Query(default=1500, ge=1, le=3000),
) -> JSONResponse:
    fc = store.export_species_geojson(
        species=species, kingdom=kingdom, bioregion=bioregion, limit=limit
    )
    return JSONResponse(content=fc, media_type="application/geo+json; charset=utf-8")


@router.get("/labs")
async def list_labs(
    region: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    platform: Optional[str] = Query(default=None),
    org_type: Optional[str] = Query(default=None),
) -> dict[str, Any]:
    return store.list_labs(region=region, q=q, platform=platform, org_type=org_type)


@router.get("/labs/{slug}")
async def get_lab_detail(slug: str) -> dict[str, Any]:
    lab = store.get_lab_detail(slug)
    if lab is None:
        raise HTTPException(
            status_code=404,
            detail=f"Laboratorium genom '{slug}' tidak ditemukan.",
        )
    return lab


@router.get("/brin/datasets")
async def list_brin_datasets(
    q: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    live: int = Query(default=0),
    limit: int = Query(default=24, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    if live == 1 and q and q.strip():
        live_res = await live_proxy.search_brin_live(q.strip(), limit=limit, category=category)
        if live_res is not None:
            return live_res
        return store.list_brin_datasets(
            q=q, category=category, limit=limit, offset=offset, source_label="sqlite_fallback_brin_rin"
        )
    return store.list_brin_datasets(q=q, category=category, limit=limit, offset=offset)


@router.get("/indonesia/publishers")
async def get_indonesia_publishers() -> dict[str, Any]:
    return store.get_indonesia_publishers()


@router.get("/gbif/live")
async def search_gbif_live(
    q: Optional[str] = Query(default=None),
    limit: int = Query(default=15, ge=1, le=30),
) -> dict[str, Any]:
    if not q or not q.strip():
        raise HTTPException(
            status_code=400,
            detail="Parameter 'q' wajib diisi untuk pencarian langsung GBIF Indonesia.",
        )
    return await live_proxy.search_gbif_live(q.strip(), limit=limit)


@router.post("/dna/match")
async def match_dna(request: Request) -> dict[str, Any]:
    try:
        body = await request.json()
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Payload JSON tidak valid.") from exc

    raw_seq = None
    if isinstance(body, dict):
        raw_seq = body.get("sequence") or body.get("fasta")
    if not isinstance(raw_seq, str):
        raise HTTPException(
            status_code=400,
            detail="Field JSON 'sequence' wajib berupa string FASTA atau DNA.",
        )
    try:
        return match_dna_sequence(raw_seq, store.get_barcoded_species())
    except InvalidInputError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/edna/analyze")
async def analyze_edna(request: Request) -> dict[str, Any]:
    content_type = (request.headers.get("content-type") or "").lower()
    csv_text = ""

    if "multipart/form-data" in content_type:
        form = await request.form()
        uploaded = form.get("file")
        if uploaded is not None and hasattr(uploaded, "read"):
            raw_bytes = await uploaded.read()
            csv_text = raw_bytes.decode("utf-8", errors="replace")
        elif "csv" in form:
            csv_text = str(form["csv"])
        elif "csv_text" in form:
            csv_text = str(form["csv_text"])
    elif "application/json" in content_type:
        try:
            body = await request.json()
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Payload JSON tidak valid.") from exc
        if isinstance(body, dict):
            csv_text = str(body.get("csv") or body.get("csv_text") or "")
    else:
        raw_bytes = await request.body()
        csv_text = raw_bytes.decode("utf-8", errors="replace")

    try:
        return analyze_edna_csv(csv_text, store.get_species_lookup_map())
    except InvalidInputError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/phylogeny/tree")
async def get_phylogeny_tree(
    kingdom: Optional[str] = Query(default=None),
    bioregion: Optional[str] = Query(default=None),
    has_barcode: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
) -> dict[str, Any]:
    return store.get_phylogeny_tree(
        kingdom=kingdom, bioregion=bioregion, has_barcode=has_barcode, q=q
    )


@router.get("/structures")
async def list_structures(
    species: Optional[str] = Query(default=None),
    source_type: Optional[str] = Query(default=None),
    relation_type: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    featured: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    limit: int = Query(default=48, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    return store.list_structures(
        species=species,
        source_type=source_type,
        relation_type=relation_type,
        category=category,
        featured=featured,
        q=q,
        limit=limit,
        offset=offset,
    )


@router.get("/structures/live")
async def search_structures_live(q: Optional[str] = Query(default=None)) -> dict[str, Any]:
    if not q or not q.strip():
        raise HTTPException(
            status_code=400,
            detail="Parameter 'q' wajib diisi (PDB ID, UniProt ID, atau nama protein/spesies).",
        )
    return await live_proxy.search_structures_live(q.strip())


@router.get("/structures/{struct_id}")
async def get_structure_detail(struct_id: str) -> dict[str, Any]:
    detail = store.get_structure_detail(struct_id)
    if detail is None:
        raise HTTPException(
            status_code=404,
            detail=f"Struktur protein '{struct_id}' tidak ditemukan.",
        )
    return detail
