"""Central configuration for bio.transbulent.id FastAPI v2.0 (SQLite parity)."""

from __future__ import annotations

import os
from pathlib import Path

APP_TITLE = "bio.transbulent.id — Indonesia Biodiversity & Bioinformatics API v2.0"
APP_VERSION = "2.0.0"
API_PREFIX = "/api/v1"

BACKEND_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("BIO_DATA_DIR", str(BACKEND_ROOT / "data"))).resolve()

SQLITE_DB_PATH = DATA_DIR / "bio_v2.sqlite"
BIOGEOGRAPHY_GEOJSON = DATA_DIR / "biogeography_lines.geojson"

CORS_ALLOWED_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:8787",
    "https://127.0.0.1:8787",
]
CORS_ORIGIN_REGEX = r"^https://([a-z0-9-]+\.)?transbulent\.id$"

UPSTREAM_TIMEOUT_SECONDS = 4.5
UPSTREAM_CACHE_TTL_SECONDS = 300.0

SEQUENCING_REFERRAL = {
    "title": "Laboratorium Sekuensing Genom BRIN — KST Soekarno Cibinong (ELSA BRIN)",
    "text": "Belum memiliki sekuens FASTA? Ajukan layanan sekuensing sampel fisik di ELSA BRIN (Lab Sekuensing Genom BRIN Cibinong).",
    "elsa_url": "https://elsa.brin.go.id",
    "lab_slug": "brin-cibinong-elsa",
    "lab_name": "Laboratorium Sekuensing Genom BRIN — KST Soekarno Cibinong (ELSA BRIN)",
    "portal_url": "https://elsa.brin.go.id",
    "news_url": "https://brin.go.id/news/119138/lab-sekuensing-brin-dukung-riset-berbasis-data-genom",
    "directory_path": "/layanan-genom",
    "note_id": "Belum memiliki sekuens FASTA? Ajukan layanan sekuensing sampel fisik di ELSA BRIN (Lab Sekuensing Genom BRIN Cibinong).",
    "note_en": "Do not have a FASTA sequence yet? Submit physical specimens to ELSA BRIN (BRIN Genome Sequencing Laboratory, Cibinong).",
}
