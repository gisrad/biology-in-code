"""Spatial H3 hexagonal grid and Indonesian biogeography endpoints."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from app.schemas.models import BiogeographyResponse, H3GridResponse
from app.services.duckdb_store import store

router = APIRouter(prefix="/spatial", tags=["Spatial & Biogeography"])


@router.get("/h3-grid", response_model=H3GridResponse)
async def get_h3_grid(
    taxon_id: Optional[str] = Query(default=None),
    res: int = Query(default=5, ge=4, le=6, description="H3 resolution (4, 5, or 6)"),
    realm: Optional[str] = Query(default=None, description="Sunda | Wallacea | Sahul"),
    iucn: Optional[str] = Query(default=None, description="CR | EN | VU | NT | LC"),
    min_elev: Optional[int] = Query(default=None, ge=0, le=5000),
    max_elev: Optional[int] = Query(default=None, ge=0, le=5000),
    year_from: Optional[int] = Query(default=None, ge=1800, le=2100),
    year_to: Optional[int] = Query(default=None, ge=1800, le=2100),
) -> H3GridResponse:
    try:
        data = store.get_h3_grid(
            res=res,
            taxon_id=taxon_id,
            realm=realm,
            iucn=iucn,
            min_elev=min_elev,
            max_elev=max_elev,
            year_from=year_from,
            year_to=year_to,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return H3GridResponse(**data)


@router.get("/biogeography", response_model=BiogeographyResponse)
async def get_biogeography() -> BiogeographyResponse:
    try:
        data = store.get_biogeography()
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return BiogeographyResponse(**data)
