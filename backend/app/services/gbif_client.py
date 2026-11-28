"""Async GBIF Occurrence API client with TTL caching and graceful offline fallback."""

from __future__ import annotations

import time
from typing import Optional

import httpx

from app.config import (
    ENABLE_LIVE_GBIF,
    GBIF_BASE_URL,
    GBIF_CACHE_TTL_SECONDS,
    GBIF_TIMEOUT_SECONDS,
)


class GBIFClient:
    """Async GBIF client querying country=ID occurrences with 4.5s timeout and TTL cache."""

    def __init__(
        self,
        timeout_seconds: float = GBIF_TIMEOUT_SECONDS,
        cache_ttl_seconds: float = GBIF_CACHE_TTL_SECONDS,
        enabled: bool = ENABLE_LIVE_GBIF,
    ) -> None:
        self.timeout_seconds = timeout_seconds
        self.cache_ttl_seconds = cache_ttl_seconds
        self.enabled = enabled
        self._cache: dict[tuple[str, Optional[int]], tuple[float, Optional[int]]] = {}

    def clear_cache(self) -> None:
        self._cache.clear()

    async def get_indonesia_occurrence_count(
        self,
        query: Optional[str] = None,
        taxon_key: Optional[int] = None,
    ) -> Optional[int]:
        """Query live GBIF occurrence count in Indonesia (country=ID), returning None on failure."""
        if not self.enabled:
            return None

        cache_key = ((query or "").strip().lower(), taxon_key)
        now = time.monotonic()
        cached = self._cache.get(cache_key)
        if cached is not None:
            expires_at, cached_val = cached
            if now < expires_at:
                return cached_val

        params: dict[str, str | int] = {"country": "ID", "limit": 0}
        if taxon_key is not None:
            params["taxonKey"] = int(taxon_key)
        elif query and query.strip():
            params["q"] = query.strip()

        try:
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(self.timeout_seconds),
                headers={"User-Agent": "bio.transbulent.id/1.0 (+https://bio.transbulent.id)"},
            ) as client:
                resp = await client.get(GBIF_BASE_URL, params=params)
                if resp.status_code != 200:
                    self._cache[cache_key] = (now + 60.0, None)
                    return None
                payload = resp.json()
                count = payload.get("count")
                result = int(count) if isinstance(count, (int, float)) else None
                self._cache[cache_key] = (now + self.cache_ttl_seconds, result)
                return result
        except Exception:
            # Graceful fallback when offline, timed out, or rate-limited
            self._cache[cache_key] = (now + 30.0, None)
            return None


gbif_client = GBIFClient()
