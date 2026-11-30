"""Async live upstream proxies for BRIN RIN Dataverse & GBIF Indonesia with TTL cache."""

from __future__ import annotations

import time
from typing import Any, Optional

import httpx

from app.config import UPSTREAM_CACHE_TTL_SECONDS, UPSTREAM_TIMEOUT_SECONDS


class LiveProxyClient:
    def __init__(self) -> None:
        self._cache: dict[str, tuple[float, Any]] = {}

    async def _get_json(self, url: str, params: dict[str, Any]) -> Optional[dict[str, Any]]:
        key = f"{url}|{sorted(params.items())}"
        now = time.monotonic()
        cached = self._cache.get(key)
        if cached and now < cached[0]:
            return cached[1]
        try:
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(UPSTREAM_TIMEOUT_SECONDS),
                headers={"User-Agent": "bio.transbulent.id/2.0 (+https://bio.transbulent.id)"},
            ) as client:
                resp = await client.get(url, params=params)
                if resp.status_code != 200:
                    return None
                data = resp.json()
                self._cache[key] = (now + UPSTREAM_CACHE_TTL_SECONDS, data)
                return data
        except Exception:
            return None

    async def search_brin_live(
        self, q: str, limit: int = 24, category: Optional[str] = None
    ) -> Optional[dict[str, Any]]:
        raw = await self._get_json(
            "https://data.brin.go.id/api/search",
            {"q": q, "type": "dataset", "per_page": limit},
        )
        if not raw or not isinstance(raw.get("data"), dict):
            return None
        items_raw = raw["data"].get("items")
        if not isinstance(items_raw, list):
            return None
        items = [
            {
                "global_id": str(it.get("global_id") or it.get("identifier") or ""),
                "title": str(it.get("name") or it.get("title") or "Untitled BRIN Dataset"),
                "url": str(it.get("url") or "https://data.brin.go.id"),
                "published_at": str(it["published_at"]) if it.get("published_at") else None,
                "publisher": str(it.get("name_of_dataverse") or "BRIN RIN"),
                "authors": [str(a) for a in (it.get("authors") or [])],
                "subjects": [str(s) for s in (it.get("subjects") or [])],
                "description": str(it["description"]) if it.get("description") else None,
                "category": category or "biodiversitas",
            }
            for it in items_raw
        ]
        return {
            "source": "live_brin_rin",
            "live": True,
            "query": q,
            "total": int(raw["data"].get("total_count") or len(items)),
            "items": items,
        }

    async def search_gbif_live(self, q: str, limit: int = 15) -> dict[str, Any]:
        raw = await self._get_json(
            "https://api.gbif.org/v1/occurrence/search",
            {"country": "ID", "q": q, "limit": limit},
        )
        if not raw or not isinstance(raw.get("results"), list):
            return {
                "query": q,
                "source": "gbif_unavailable",
                "total": 0,
                "total_gbif_count": 0,
                "items": [],
            }
        items = []
        for rec in raw["results"]:
            key = str(rec.get("key") or rec.get("gbifID") or "")
            media = rec.get("media") if isinstance(rec.get("media"), list) else []
            img = next(
                (
                    str(m.get("identifier"))
                    for m in media
                    if isinstance(m, dict)
                    and isinstance(m.get("identifier"), str)
                    and str(m.get("identifier")).startswith("http")
                ),
                None,
            )
            items.append(
                {
                    "gbif_id": key,
                    "scientific_name": str(rec.get("scientificName") or rec.get("species") or "Unknown"),
                    "species": str(rec["species"]) if rec.get("species") else None,
                    "kingdom": str(rec["kingdom"]) if rec.get("kingdom") else None,
                    "decimalLatitude": rec.get("decimalLatitude"),
                    "decimalLongitude": rec.get("decimalLongitude"),
                    "stateProvince": rec.get("stateProvince"),
                    "eventDate": rec.get("eventDate"),
                    "institutionCode": rec.get("institutionCode"),
                    "basisOfRecord": rec.get("basisOfRecord"),
                    "occurrence_url": f"https://www.gbif.org/occurrence/{key}" if key else "https://www.gbif.org",
                    "image_url": img,
                }
            )
        total = int(raw.get("count") or len(items))
        return {
            "query": q,
            "source": "live_gbif_api",
            "total": total,
            "total_gbif_count": total,
            "items": items,
        }

    async def search_structures_live(self, q: str) -> dict[str, Any]:
        import re
        trimmed = q.strip()
        items: list[dict[str, Any]] = []
        if re.fullmatch(r"[0-9][a-zA-Z0-9]{3}", trimmed):
            pdb_up = trimmed.upper()
            pdb_lo = trimmed.lower()
            entry = await self._get_json(f"https://data.rcsb.org/rest/v1/core/entry/{pdb_up}", {})
            if isinstance(entry, dict):
                res_list = (entry.get("rcsb_entry_info") or {}).get("resolution_combined") or []
                exptl = (entry.get("exptl") or [{}])[0]
                items.append(
                    {
                        "id": f"pdb-{pdb_lo}",
                        "source_type": "PDB",
                        "pdb_id": pdb_up,
                        "uniprot_acc": None,
                        "protein_name": (entry.get("struct") or {}).get("title") or f"PDB {pdb_up}",
                        "organism_name": "RCSB PDB Live Entry",
                        "method": exptl.get("method") or "Experimental",
                        "resolution_angstrom": float(res_list[0]) if res_list else None,
                        "mean_plddt": None,
                        "bcif_url": f"https://models.rcsb.org/v1/{pdb_lo}/full?encoding=bcif&copy_all_categories=false",
                        "cif_url": f"https://files.rcsb.org/download/{pdb_up}.cif",
                        "pae_image_url": None,
                        "source_url": f"https://www.rcsb.org/structure/{pdb_up}",
                    }
                )
        return {"query": trimmed, "source": "live_rcsb_alphafold", "total": len(items), "items": items}


live_proxy = LiveProxyClient()
