"""FastAPI entrypoint for bio.transbulent.id."""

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
from app.routers import coupling, darkspot, edna, search, spatial
from app.services.duckdb_store import store

logger = logging.getLogger("bio_transbulent")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    ready = store.initialize()
    if ready:
        stats = store.get_health_stats()
        logger.info(
            "DuckDB store initialized: %d occurrences, %d taxa, %d H3 R5 cells",
            stats["total_occurrences"],
            stats["total_taxa"],
            stats["h3_cells_r5"],
        )
    else:
        logger.warning(
            "Biodiversity data artifacts not found at %s during startup; lazy init enabled.",
            store.data_dir,
        )
    yield
    store.close()


app = FastAPI(
    title=APP_TITLE,
    version=APP_VERSION,
    description=(
        "Indonesian Biodiversity, Biogeography & Bioinformatics Research Platform API "
        "powered by DuckDB, GeoParquet, H3, and Biopython."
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

app.include_router(search.router, prefix=API_PREFIX)
app.include_router(spatial.router, prefix=API_PREFIX)
app.include_router(darkspot.router, prefix=API_PREFIX)
app.include_router(edna.router, prefix=API_PREFIX)
app.include_router(coupling.router, prefix=API_PREFIX)


@app.get("/", tags=["Root"])
async def root() -> dict[str, str]:
    return {
        "service": "bio.transbulent.id",
        "version": APP_VERSION,
        "health": f"{API_PREFIX}/health",
        "docs": "/docs",
    }
