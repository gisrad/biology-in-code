"""Biodiversity Dark-Spot Radar endpoints."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from app.schemas.models import DarkSpotScoreResponse
from app.services.duckdb_store import store

router = APIRouter(prefix="/darkspot", tags=["Dark-Spot Radar"])


@router.get("/score", response_model=DarkSpotScoreResponse)
async def get_darkspot_score(
    res: int = Query(default=5, ge=4, le=6, description="H3 resolution (4, 5, or 6)"),
    realm: Optional[str] = Query(default=None, description="Sunda | Wallacea | Sahul"),
    limit: int = Query(default=20, ge=1, le=200),
) -> DarkSpotScoreResponse:
    try:
        data = store.get_darkspot_scores(res=res, realm=realm, limit=limit)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return DarkSpotScoreResponse(**data)
