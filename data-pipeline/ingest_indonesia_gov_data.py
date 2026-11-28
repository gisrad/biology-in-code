"""Ingest live Indonesian government & institutional biodiversity registries for bio.transbulent.id v2.0.

Queries live endpoints (strictly HTTP 200 verified hosts, zero dead hosts):
  1. BRIN RIN Dataverse REST API (`https://data.brin.go.id/api/search`) -> >= 60 real datasets
  2. GBIF Indonesia Institutional Publishers (`https://api.gbif.org/v1/organization?country=ID`)
     + datasets (`https://api.gbif.org/v1/dataset/search?publishingCountry=ID`) -> all real ID publishers
  3. Verified Data Sources Registry (HTTP HEAD/GET verified live):
     BRIN RIN, ELSA BRIN, GBIF Indonesia, NCBI GenBank, iNaturalist,
     Pl@ntNet, BGSi Kemenkes, Satu Data KemenLH, Portal Data KKP.

Writes structured JSON cache to `data-pipeline/.cache/indonesia_gov_data.json`.
"""

from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

SCRIPT_DIR = Path(__file__).resolve().parent
CACHE_DIR = SCRIPT_DIR / ".cache"
OUT_CACHE = CACHE_DIR / "indonesia_gov_data.json"

UA = {"User-Agent": "bio.transbulent.id/2.0 (research biodiversity portal; https://bio.transbulent.id)"}

BRIN_QUERIES: list[tuple[str, str]] = [
    ("genom", "genomik"),
    ("DNA", "genomik"),
    ("barcoding", "genomik"),
    ("metagenomik", "genomik"),
    ("sekuensing", "genomik"),
    ("biodiversitas", "biodiversitas"),
    ("flora indonesia", "biodiversitas"),
    ("fauna indonesia", "biodiversitas"),
    ("keanekaragaman hayati", "biodiversitas"),
    ("spesies endemik", "biodiversitas"),
]

GENOMIK_KEYWORDS = (
    "genom", "dna", "rna", "barcod", "metagenom", "sekuens", "sequenc",
    "pcr", "rbcl", "matk", "coi", "16s", "its", "amplikon", "amplicon",
    "mikrobioma", "microbiome", "transkriptom", "transcriptom", "genetik",
    "genetic", "molekuler", "molecular", "filogeni", "phylogen", "snp",
)


def classify_brin_category(title: str, desc: str, subjects: list[str], default_cat: str) -> str:
    blob = f"{title} {desc} {' '.join(subjects)}".lower()
    if any(k in blob for k in GENOMIK_KEYWORDS):
        return "genomik"
    return "biodiversitas" if default_cat == "biodiversitas" else "genomik"


def fetch_brin_datasets(client: httpx.Client) -> list[dict[str, Any]]:
    """Query live BRIN RIN Dataverse REST API and deduplicate by global_id."""
    seen: dict[str, dict[str, Any]] = {}
    endpoint = "https://data.brin.go.id/api/search"

    for query, default_cat in BRIN_QUERIES:
        try:
            resp = client.get(
                endpoint,
                params={"q": query, "type": "dataset", "per_page": 25},
                timeout=20.0,
            )
            resp.raise_for_status()
            payload = resp.json()
            items = payload.get("data", {}).get("items", [])
        except Exception as exc:
            print(f"[warn] BRIN RIN query '{query}' failed: {exc}")
            continue

        for it in items:
            global_id = str(it.get("global_id") or "").strip()
            title = str(it.get("name") or "").strip()
            url = str(it.get("url") or "").strip()
            if not global_id or not title:
                continue
            if not url:
                url = f"https://data.brin.go.id/dataset.xhtml?persistentId={global_id}"
            if global_id in seen:
                continue

            authors = [str(a).strip() for a in (it.get("authors") or []) if str(a).strip()]
            subjects = [str(s).strip() for s in (it.get("subjects") or []) if str(s).strip()]
            desc = str(it.get("description") or "").strip()
            if len(desc) > 900:
                desc = desc[:897].rstrip() + "..."
            published_at = str(it.get("published_at") or it.get("createdAt") or "")[:10]
            publisher = str(it.get("name_of_dataverse") or it.get("publisher") or "BRIN RIN").strip()
            category = classify_brin_category(title, desc, subjects, default_cat)

            seen[global_id] = {
                "global_id": global_id,
                "title": title,
                "url": url,
                "published_at": published_at,
                "publisher": publisher,
                "authors_json": json.dumps(authors[:12], ensure_ascii=False),
                "subjects_json": json.dumps(subjects[:10], ensure_ascii=False),
                "description": desc,
                "category": category,
            }
        time.sleep(0.15)

    datasets = sorted(seen.values(), key=lambda x: (x["published_at"] or "", x["title"]), reverse=True)
    print(f"[brin-rin] Collected {len(datasets)} unique real datasets from data.brin.go.id")
    return datasets


def fetch_gbif_id_publishers(client: httpx.Client) -> list[dict[str, Any]]:
    """Query live GBIF Indonesia institutional publishers and their published datasets."""
    org_resp = client.get(
        "https://api.gbif.org/v1/organization",
        params={"country": "ID", "limit": 50},
        timeout=20.0,
    )
    org_resp.raise_for_status()
    orgs = org_resp.json().get("results", [])

    ds_resp = client.get(
        "https://api.gbif.org/v1/dataset/search",
        params={"publishingCountry": "ID", "limit": 100},
        timeout=20.0,
    )
    ds_resp.raise_for_status()
    ds_results = ds_resp.json().get("results", [])

    datasets_by_org: dict[str, list[dict[str, Any]]] = {}
    for ds in ds_results:
        org_key = str(ds.get("publishingOrganizationKey") or "")
        if not org_key:
            continue
        datasets_by_org.setdefault(org_key, []).append(
            {
                "key": str(ds.get("key") or ""),
                "title": str(ds.get("title") or "").strip(),
                "type": str(ds.get("type") or "OCCURRENCE"),
                "record_count": int(ds.get("recordCount") or 0),
                "url": f"https://www.gbif.org/dataset/{ds.get('key')}",
            }
        )

    publishers: list[dict[str, Any]] = []
    for org in orgs:
        org_key = str(org.get("key") or "").strip()
        title = str(org.get("title") or "").strip()
        if not org_key or not title:
            continue
        homepage_list = org.get("homepage") or []
        homepage = str(homepage_list[0]).strip() if homepage_list else None
        city = str(org.get("city") or org.get("province") or "Indonesia").strip()
        org_datasets = datasets_by_org.get(org_key, [])
        num_datasets = max(int(org.get("numPublishedDatasets") or 0), len(org_datasets))

        publishers.append(
            {
                "org_key": org_key,
                "title": title,
                "city": city,
                "num_datasets": num_datasets,
                "homepage": homepage,
                "gbif_url": f"https://www.gbif.org/publisher/{org_key}",
                "datasets_json": json.dumps(org_datasets[:15], ensure_ascii=False),
            }
        )

    publishers.sort(key=lambda x: (-x["num_datasets"], x["title"]))
    print(f"[gbif-id] Collected {len(publishers)} real Indonesian institutional publishers")
    return publishers


def verify_data_sources(client: httpx.Client) -> list[dict[str, Any]]:
    """Verify HTTP status for authoritative open biodiversity & Indonesian government portals."""
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    candidates: list[dict[str, Any]] = [
        {
            "id": "brin-rin",
            "name": "BRIN Repositori Ilmiah Nasional (RIN)",
            "region": "ID",
            "api_type": "OPEN_JSON_API",
            "endpoint_url": "https://data.brin.go.id/api/search?q=biodiversitas&type=dataset&per_page=1",
            "portal_url": "https://data.brin.go.id",
            "license": "CC-BY / CC0 (per dataset)",
            "notes_id": "API Dataverse terbuka resmi Badan Riset dan Inovasi Nasional (BRIN) untuk dataset genomik, barcoding, dan biodiversitas Indonesia.",
            "notes_en": "Official open Dataverse API of Indonesia's National Research and Innovation Agency (BRIN) for genomic and biodiversity datasets.",
        },
        {
            "id": "elsa-brin",
            "name": "ELSA BRIN — Layanan Sains & Sekuensing Genom",
            "region": "ID",
            "api_type": "SERVICE_PORTAL",
            "endpoint_url": "https://elsa.brin.go.id",
            "portal_url": "https://elsa.brin.go.id",
            "license": "Layanan Publik BRIN",
            "notes_id": "Portal pemesanan layanan laboratorium sekuensing DNA/WGS, PCR, dan karakterisasi genomik KST Soekarno Cibinong.",
            "notes_en": "Official BRIN e-Science service portal for DNA/WGS sequencing and genomic laboratory booking at KST Soekarno Cibinong.",
        },
        {
            "id": "gbif-indonesia",
            "name": "GBIF Indonesia (Global Biodiversity Information Facility)",
            "region": "GLOBAL",
            "api_type": "OPEN_JSON_API",
            "endpoint_url": "https://api.gbif.org/v1/occurrence/search?country=ID&limit=1",
            "portal_url": "https://www.gbif.org/country/ID/summary",
            "license": "CC0 / CC-BY 4.0",
            "notes_id": "Agregasi rekaman observasi georeferensi dan penerbit institusi Indonesia (BRIN, UGM, UI, ITB, dan mitra konservasi).",
            "notes_en": "Georeferenced biodiversity occurrence API and Indonesian institutional publisher directory.",
        },
        {
            "id": "ncbi-genbank",
            "name": "NCBI GenBank (E-utilities)",
            "region": "GLOBAL",
            "api_type": "OPEN_FASTA_API",
            "endpoint_url": "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=nuccore&term=Shorea+leprosula&retmode=json&retmax=1",
            "portal_url": "https://www.ncbi.nlm.nih.gov/genbank/",
            "license": "Public Domain (INSDC)",
            "notes_id": "Basis data sekuens nukleotida resmi INSDC untuk barkode rbcL, matK, ITS, COI, 16S, dan cytb dengan tautan aksesi langsung.",
            "notes_en": "Authoritative INSDC nucleotide database supplying verified DNA barcode accessions and FASTA sequences.",
        },
        {
            "id": "inaturalist",
            "name": "iNaturalist Research-Grade & Taxa API",
            "region": "GLOBAL",
            "api_type": "OPEN_JSON_API",
            "endpoint_url": "https://api.inaturalist.org/v1/taxa?q=Shorea+leprosula&locale=id&per_page=1",
            "portal_url": "https://www.inaturalist.org/places/indonesia",
            "license": "CC0 / CC-BY / CC-BY-NC (per foto)",
            "notes_id": "Sumber foto spesimen terverifikasi dan nama vernakular bahasa Indonesia untuk spesies flora dan fauna Nusantara.",
            "notes_en": "Verified species photography and Indonesian vernacular taxonomy via the iNaturalist API.",
        },
        {
            "id": "plantnet",
            "name": "Pl@ntNet Flora",
            "region": "ASEAN",
            "api_type": "REFERENCE_PORTAL",
            "endpoint_url": "https://identify.plantnet.org/id/k-world-flora/species",
            "portal_url": "https://identify.plantnet.org/id/k-world-flora/species",
            "license": "CC-BY-SA",
            "notes_id": "Referensi determinasi morfologi organ tumbuhan (daun, bunga, buah, kulit batang) untuk kawasan floristik Nusantara.",
            "notes_en": "Organ-based botanical identification reference covering the Indonesian and tropical floristic region.",
        },
        {
            "id": "bgsi-kemenkes",
            "name": "BGSi — Biomedical & Genome Science Initiative (Kemenkes RI)",
            "region": "ID",
            "api_type": "GOV_PORTAL",
            "endpoint_url": "https://bgsi.kemkes.go.id",
            "portal_url": "https://bgsi.kemkes.go.id",
            "license": "Kementerian Kesehatan RI",
            "notes_id": "Inisiatif genomik nasional Kementerian Kesehatan RI untuk penguatan jejaring sekuensing klinis dan biobank Indonesia.",
            "notes_en": "Indonesian Ministry of Health national biomedical and genome sequencing initiative.",
        },
        {
            "id": "satudata-kemenlh",
            "name": "Satu Data Lingkungan Hidup (KemenLH / BPLH)",
            "region": "ID",
            "api_type": "GOV_PORTAL",
            "endpoint_url": "https://satudata.kemenlh.go.id",
            "portal_url": "https://satudata.kemenlh.go.id",
            "license": "Satu Data Indonesia",
            "notes_id": "Portal resmi data lingkungan hidup dan keanekaragaman hayati Kementerian Lingkungan Hidup Republik Indonesia.",
            "notes_en": "Official Indonesian Ministry of Environment open environmental and biodiversity data portal.",
        },
        {
            "id": "portaldata-kkp",
            "name": "Portal Data KKP (Kementerian Kelautan dan Perikanan)",
            "region": "ID",
            "api_type": "GOV_PORTAL",
            "endpoint_url": "https://portaldata.kkp.go.id",
            "portal_url": "https://portaldata.kkp.go.id",
            "license": "Satu Data Indonesia",
            "notes_id": "Portal resmi data sumber daya kelautan, konservasi perairan, dan biota laut Kementerian Kelautan dan Perikanan RI.",
            "notes_en": "Official Indonesian Ministry of Marine Affairs and Fisheries data portal for marine biodiversity.",
        },
    ]

    verified: list[dict[str, Any]] = []
    for src in candidates:
        status = 0
        for check_url in (src["endpoint_url"], src["portal_url"]):
            try:
                r = client.get(check_url, timeout=15.0, follow_redirects=True)
                status = r.status_code
                if 200 <= status < 400:
                    status = 200
                    break
            except Exception as exc:
                print(f"[warn] check {src['id']} ({check_url}): {exc}")
        if status == 200:
            verified.append(
                {
                    "id": src["id"],
                    "name": src["name"],
                    "region": src["region"],
                    "api_type": src["api_type"],
                    "endpoint_url": src["endpoint_url"].split("?")[0],
                    "portal_url": src["portal_url"],
                    "license": src["license"],
                    "status_code": 200,
                    "verified_at": now_iso,
                    "notes_id": src["notes_id"],
                    "notes_en": src["notes_en"],
                }
            )
            print(f"[source-ok] {src['id']} -> HTTP 200")
        else:
            print(f"[source-drop] {src['id']} -> HTTP {status} (dropped)")

    return verified


def main() -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    with httpx.Client(headers=UA, follow_redirects=True) as client:
        brin_datasets = fetch_brin_datasets(client)
        id_publishers = fetch_gbif_id_publishers(client)
        data_sources = verify_data_sources(client)

    out = {
        "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "brin_datasets": brin_datasets,
        "id_publishers": id_publishers,
        "data_sources": data_sources,
    }
    OUT_CACHE.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"[ingest_indonesia_gov_data] Wrote {OUT_CACHE} | "
        f"brin_datasets={len(brin_datasets)} id_publishers={len(id_publishers)} data_sources={len(data_sources)}"
    )


if __name__ == "__main__":
    main()
