"""FastAPI v2.0 entrypoint for bio.transbulent.id (SQLite parity with Cloudflare Worker D1)."""

from __future__ import annotations

from contextlib import asynccontextmanager
import logging
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import (
    API_PREFIX,
    APP_TITLE,
    APP_VERSION,
    CORS_ALLOWED_ORIGINS,
    CORS_ORIGIN_REGEX,
)
from app.routers import v2
from app.services.sqlite_store import store

logger = logging.getLogger("bio_transbulent")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    ready = store.initialize()
    if ready:
        health = store.get_health()
        logger.info(
            "SQLite v2 store initialized: %d species, %d barcoded, %d occurrences, %d labs, %d BRIN datasets",
            health["counts"]["species"],
            health["counts"]["species_with_barcode"],
            health["counts"]["occurrences"],
            health["counts"]["genomic_labs"],
            health["counts"]["brin_datasets"],
        )
    else:
        logger.warning("SQLite database not found at %s", store.db_path)
    yield


app = FastAPI(
    title=APP_TITLE,
    version=APP_VERSION,
    description=(
        "Indonesian Biodiversity, Biogeography & Genomics Research Platform API v2.0 "
        "(100% real verifiable GBIF/NCBI/iNaturalist/BRIN data; parity with Cloudflare D1)."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ALLOWED_ORIGINS,
    allow_origin_regex=CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(v2.router, prefix=API_PREFIX)


@app.get("/", tags=["Root"])
async def root() -> dict[str, str]:
    return {
        "service": "bio.transbulent.id",
        "version": APP_VERSION,
        "health": f"{API_PREFIX}/health",
        "docs": "/docs",
    }
