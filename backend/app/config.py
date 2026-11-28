"""Central configuration for the bio.transbulent.id backend."""

from __future__ import annotations

import os
from pathlib import Path

APP_TITLE = "bio.transbulent.id — Indonesia Biodiversity & Bioinformatics API"
APP_VERSION = "1.0.0"
API_PREFIX = "/api/v1"

BACKEND_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("BIO_DATA_DIR", str(BACKEND_ROOT / "data"))).resolve()

OCCURRENCES_PARQUET = DATA_DIR / "indonesia_occurrences.parquet"
H3_DARKSPOT_PARQUET = DATA_DIR / "indonesia_h3_darkspot.parquet"
TAXA_JSON = DATA_DIR / "indonesia_taxa.json"
BIOGEOGRAPHY_GEOJSON = DATA_DIR / "biogeography_lines.geojson"
SAMPLE_EDNA_CSV = DATA_DIR / "sample_edna_bompon_progo.csv"

CORS_ALLOWED_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]
CORS_ORIGIN_REGEX = r"^https://([a-z0-9-]+\.)?transbulent\.id$"

GBIF_BASE_URL = "https://api.gbif.org/v1/occurrence/search"
GBIF_TIMEOUT_SECONDS = 4.5
GBIF_CACHE_TTL_SECONDS = 300.0
ENABLE_LIVE_GBIF = os.environ.get("ENABLE_LIVE_GBIF", "true").lower() not in {"0", "false", "no"}
