"""Cross-subdomain ecological coupling endpoints for morpho/drought/wind.transbulent.id."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from app.schemas.models import CouplingResponse
from app.services.duckdb_store import store

router = APIRouter(prefix="/coupling", tags=["Cross-Subdomain Coupling"])


@router.get("/morpho", response_model=CouplingResponse)
async def get_morpho_coupling(
    realm: Optional[str] = Query(default=None, description="Sunda | Wallacea | Sahul"),
) -> CouplingResponse:
    try:
        data = store.get_morpho_coupling(realm=realm)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return CouplingResponse(**data)


@router.get("/drought", response_model=CouplingResponse)
async def get_drought_coupling(
    realm: Optional[str] = Query(default=None, description="Sunda | Wallacea | Sahul"),
) -> CouplingResponse:
    try:
        data = store.get_drought_coupling(realm=realm)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return CouplingResponse(**data)


@router.get("/wind", response_model=CouplingResponse)
async def get_wind_coupling(
    realm: Optional[str] = Query(default=None, description="Sunda | Wallacea | Sahul"),
) -> CouplingResponse:
    try:
        data = store.get_wind_coupling(realm=realm)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return CouplingResponse(**data)
