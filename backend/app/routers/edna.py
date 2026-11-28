"""eDNA metabarcoding sample and community diversity profiler endpoints."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from app.schemas.models import (
    EdnaProfileRequest,
    EdnaProfileResponse,
    EdnaSampleResponse,
)
from app.services.duckdb_store import store
from app.services.edna_engine import InvalidEdnaCsvError, profile_edna_csv

router = APIRouter(prefix="/edna", tags=["eDNA Profiler"])


@router.get("/sample", response_model=EdnaSampleResponse)
async def get_edna_sample() -> EdnaSampleResponse:
    sample_path = store.sample_edna_path
    if not sample_path.exists():
        raise HTTPException(
            status_code=503,
            detail=f"File sampel eDNA tidak ditemukan: {sample_path.name}",
        )
    csv_text = sample_path.read_text(encoding="utf-8")
    return EdnaSampleResponse(
        filename=sample_path.name,
        csv_text=csv_text,
        description=(
            "Dataset sampel eDNA metabarcoding 8 stasiun sepanjang Sub-DAS Bompon "
            "hingga Sungai Progo (Jawa Tengah & DIY) untuk profil indeks Shannon (H'), "
            "Simpson (1-D), kemerataan Pielou (J'), dan disimilaritas Bray-Curtis."
        ),
    )


@router.post("/profile", response_model=EdnaProfileResponse)
async def profile_edna(request: Request) -> EdnaProfileResponse:
    content_type = request.headers.get("content-type", "").lower()
    csv_text: str = ""

    if "multipart/form-data" in content_type:
        form = await request.form()
        uploaded = form.get("file")
        if uploaded is not None and hasattr(uploaded, "read"):
            raw_bytes = await uploaded.read()
            try:
                csv_text = raw_bytes.decode("utf-8")
            except UnicodeDecodeError:
                csv_text = raw_bytes.decode("latin-1")
        elif "csv_text" in form:
            csv_text = str(form["csv_text"])
        else:
            raise HTTPException(
                status_code=422,
                detail="Multipart upload harus menyertakan field 'file' atau 'csv_text'.",
            )
    elif "application/json" in content_type:
        try:
            body = await request.json()
        except Exception as exc:
            raise HTTPException(
                status_code=422,
                detail="Payload JSON tidak valid.",
            ) from exc
        if not isinstance(body, dict) or not body.get("csv_text"):
            raise HTTPException(
                status_code=422,
                detail="Field JSON 'csv_text' wajib diisi.",
            )
        parsed_req = EdnaProfileRequest(csv_text=str(body["csv_text"]))
        csv_text = parsed_req.csv_text
    elif any(t in content_type for t in ("text/csv", "text/plain", "tab-separated-values")):
        raw_bytes = await request.body()
        csv_text = raw_bytes.decode("utf-8", errors="replace")
    else:
        # Attempt JSON parse as graceful fallback
        try:
            body = await request.json()
            if isinstance(body, dict) and body.get("csv_text"):
                csv_text = str(body["csv_text"])
        except Exception:
            pass
        if not csv_text:
            raise HTTPException(
                status_code=422,
                detail="Gunakan multipart/form-data (file) atau application/json ({'csv_text': '...'}).",
            )

    try:
        result = profile_edna_csv(csv_text)
    except InvalidEdnaCsvError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    return EdnaProfileResponse(**result)
