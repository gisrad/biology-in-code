"""Comprehensive pytest suite (>= 26 tests) for bio.transbulent.id FastAPI v2.0."""

from __future__ import annotations

import math
import sys
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402
from app.services.analysis_engine import (  # noqa: E402
    analyze_edna_csv,
    compute_gc_percent,
    compute_gc_window,
)
from app.services.sqlite_store import compute_whittaker_pair, store  # noqa: E402


@pytest.fixture(scope="module")
def client() -> TestClient:
    with TestClient(app) as tc:
        yield tc


# ---------------------------------------------------------------------------
# 1. Mathematical & Ecological Accuracy Unit Tests
# ---------------------------------------------------------------------------


def test_gc_percent_and_sliding_window_exact() -> None:
    assert compute_gc_percent("GGCCAAAA") == pytest.approx(50.0, abs=1e-2)
    win = compute_gc_window("G" * 25 + "A" * 25, win=25, step=10)
    assert len(win) == 3
    assert win[0]["start"] == 1
    assert win[0]["end"] == 25
    assert win[0]["gc"] == 100.0
    assert win[-1]["gc"] < 50.0


def test_whittaker_beta_and_jaccard_exact() -> None:
    s1 = {f"sp_{i}" for i in range(12)}
    s2 = {f"sp_{i}" for i in range(10, 20)}
    res = compute_whittaker_pair(s1, s2)
    assert res["shared_taxa"] == 2
    assert res["whittaker_beta"] == pytest.approx(1.0 - 4.0 / 22.0, abs=1e-3)
    assert res["jaccard_similarity"] == pytest.approx(2.0 / 20.0, abs=1e-3)


def test_edna_shannon_simpson_chao1_exact() -> None:
    # Equal abundance of 4 species: H'=ln(4), 1-D=0.75, J'=1.0, Chao1=4.0
    csv_eq = "species,reads\nSpA,25\nSpB,25\nSpC,25\nSpD,25\n"
    res = analyze_edna_csv(csv_eq, {})
    assert res["richness"] == 4
    assert res["shannon_h"] == pytest.approx(math.log(4), abs=1e-3)
    assert res["simpson_1_d"] == pytest.approx(0.75, abs=1e-4)
    assert res["pielou_j"] == pytest.approx(1.0, abs=1e-4)
    assert res["chao1"] == pytest.approx(4.0, abs=1e-2)

    # Singletons boost Chao1: 3 observed with f1=2, f2=0 -> 3 + 2*1 / (2*1) = 4.0
    csv_sing = "species,reads\nDom,100\nRare1,1\nRare2,1\n"
    res2 = analyze_edna_csv(csv_sing, {})
    assert res2["chao1"] == pytest.approx(4.0, abs=1e-2)


# ---------------------------------------------------------------------------
# 2. CORS & Legacy Coupling Removal
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "origin",
    [
        "https://bio.transbulent.id",
        "https://transbulent.id",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://127.0.0.1:8787",
    ],
)
def test_cors_allowed_origins(client: TestClient, origin: str) -> None:
    resp = client.options(
        "/api/v1/health",
        headers={"Origin": origin, "Access-Control-Request-Method": "GET"},
    )
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == origin


def test_cors_disallowed_origin_blocked(client: TestClient) -> None:
    resp = client.get("/api/v1/health", headers={"Origin": "https://evil.example.com"})
    assert resp.status_code == 200
    assert "access-control-allow-origin" not in resp.headers


@pytest.mark.parametrize("target", ["morpho", "drought", "wind"])
def test_legacy_coupling_routes_removed(client: TestClient, target: str) -> None:
    assert client.get(f"/api/v1/coupling/{target}").status_code == 404


# ---------------------------------------------------------------------------
# 3. Health & Strict Data Invariants
# ---------------------------------------------------------------------------


def test_health_endpoint_exact_v3_counts(client: TestClient) -> None:
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["version"] == "3.0.0"
    assert data["database"] == "sqlite"
    assert data["counts"]["species"] == 120
    assert data["counts"]["species_with_barcode"] == 112
    assert data["counts"]["occurrences"] == 2871
    assert data["counts"]["h3_r4"] == 515
    assert data["counts"]["h3_r5"] == 928
    assert data["counts"]["genomic_labs"] == 17
    assert data["counts"]["brin_datasets"] == 182
    assert data["counts"]["id_publishers"] == 17
    assert data["counts"]["protein_structures"] == 42
    assert len(data["data_sources"]) == 11
    assert all(s["status"] == 200 for s in data["data_sources"])


# ---------------------------------------------------------------------------
# 4. Species Catalog & Detail Endpoints
# ---------------------------------------------------------------------------


def test_species_list_all_120_zero_plh_and_100pct_real_photos(client: TestClient) -> None:
    resp = client.get("/api/v1/species", params={"limit": 120})
    assert resp.status_code == 200
    raw = resp.text
    assert "PLH-" not in raw
    assert "bompon" not in raw.lower()
    assert "progo" not in raw.lower()

    data = resp.json()
    assert data["total"] == 120
    assert len(data["items"]) == 120
    for sp in data["items"]:
        assert sp["primary_photo_url"].startswith("https://")
        assert "sequence" not in sp
        assert len(sp["photos"]) >= 1
        if sp["has_barcode"]:
            assert sp["accession"] and not sp["accession"].startswith("PLH-")
            assert "ncbi.nlm.nih.gov/nuccore/" in sp["accession_url"]


def test_species_filters_kingdom_bioregion_organ_endemic_barcode(client: TestClient) -> None:
    r = client.get(
        "/api/v1/species",
        params={"kingdom": "Plantae", "bioregion": "Sundaland", "has_barcode": "1", "organ": "daun", "limit": 50},
    )
    assert r.status_code == 200
    d = r.json()
    assert d["total"] > 0
    for sp in d["items"]:
        assert sp["kingdom"] == "Plantae"
        assert sp["has_barcode"] is True
        assert "daun" in sp["organ_tags"]


def test_species_sql_injection_safety(client: TestClient) -> None:
    r = client.get("/api/v1/species", params={"q": "' OR '1'='1"})
    assert r.status_code == 200
    assert r.json()["total"] == 0


def test_species_detail_dossier_and_404(client: TestClient) -> None:
    first_slug = client.get("/api/v1/species", params={"has_barcode": "1", "limit": 1}).json()["items"][0]["slug"]
    resp = client.get(f"/api/v1/species/{first_slug}")
    assert resp.status_code == 200
    detail = resp.json()
    assert detail["slug"] == first_slug
    assert isinstance(detail["sequence"], str) and len(detail["sequence"]) >= 100
    assert detail["accession"] and not detail["accession"].startswith("PLH-")
    assert len(detail["occurrences"]) > 0
    assert "gbif.org/occurrence/" in detail["occurrences"][0]["occurrence_url"]
    assert isinstance(detail["h3_r5"], list)
    assert detail["scientific_name"] in detail["citations"]["apa7"]

    assert client.get("/api/v1/species/nonexistent-species-xyz").status_code == 404


# ---------------------------------------------------------------------------
# 5. Geospatial: Occurrences, H3 Summary, Biogeography Turnover, GeoJSON Export
# ---------------------------------------------------------------------------


def test_occurrences_filters_and_bad_bbox_400(client: TestClient) -> None:
    r = client.get("/api/v1/occurrences", params={"bioregion": "Wallacea", "limit": 40})
    assert r.status_code == 200
    d = r.json()
    assert d["total"] == 722
    assert len(d["items"]) == 40
    assert all(p["bioregion"] == "Wallacea" for p in d["items"])
    assert all(p["primary_photo_url"].startswith("https://") for p in d["items"])

    assert client.get("/api/v1/occurrences", params={"bbox": "not-a-bbox"}).status_code == 400


def test_h3_summary_r4_and_r5_exact_2871_zero_synthetic(client: TestClient) -> None:
    for res, expected_cells in ((4, 515), (5, 928)):
        resp = client.get("/api/v1/h3/summary", params={"resolution": res, "limit": 2000})
        assert resp.status_code == 200
        assert "is_synthetic" not in resp.text
        data = resp.json()
        assert data["resolution"] == res
        assert data["total_cells"] == expected_cells
        assert data["total_occurrences"] == 2871
        assert len(data["cells"]) == expected_cells
        assert sum(c["occurrence_count"] for c in data["cells"]) == 2871
        assert data["cells"][0]["gap_score"] >= data["cells"][-1]["gap_score"]

    assert client.get("/api/v1/h3/summary", params={"resolution": 9}).status_code == 400


def test_biogeography_turnover_and_geojson_export(client: TestClient) -> None:
    turn = client.get("/api/v1/biogeography/turnover").json()
    assert [r["name"] for r in turn["regions"]] == ["Sundaland", "Wallacea", "Sahul"]
    assert len(turn["matrix"]) == 3
    assert turn["lines"]["type"] == "FeatureCollection"
    assert len(turn["lines"]["features"]) == 6

    geo = client.get("/api/v1/export/species.geojson", params={"bioregion": "Sahul", "limit": 60})
    assert geo.status_code == 200
    fc = geo.json()
    assert fc["type"] == "FeatureCollection"
    assert len(fc["features"]) == 60
    assert fc["features"][0]["geometry"]["type"] == "Point"


# ---------------------------------------------------------------------------
# 6. Genomic Labs Directory (17 Verified, #1 ELSA BRIN) & Indonesian Portals
# ---------------------------------------------------------------------------


def test_genomic_labs_17_verified_with_elsa_brin_featured(client: TestClient) -> None:
    resp = client.get("/api/v1/labs")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 17
    first = data["items"][0]
    assert first["slug"] == "brin-cibinong-elsa"
    assert first["is_featured"] is True
    assert first["service_portal_url"] == "https://elsa.brin.go.id"
    assert "brin.go.id/news/119138" in first["news_reference_url"]
    for lab in data["items"]:
        assert lab["photo_url"].startswith("/images/labs/") and lab["photo_url"].endswith(".webp")
        assert len(lab["platforms"]) >= 1
        assert len(lab["address"]) > 5

    assert client.get("/api/v1/labs", params={"region": "ID"}).json()["total"] == 5
    assert client.get("/api/v1/labs", params={"region": "ASEAN"}).json()["total"] == 5
    assert client.get("/api/v1/labs", params={"region": "GLOBAL"}).json()["total"] == 7
    assert client.get("/api/v1/labs/brin-cibinong-elsa").status_code == 200
    assert client.get("/api/v1/labs/nonexistent-lab").status_code == 404


def test_brin_datasets_and_indonesia_publishers(client: TestClient) -> None:
    brin = client.get("/api/v1/brin/datasets", params={"category": "genomik", "limit": 20}).json()
    assert brin["total"] > 0
    assert all(d["category"] == "genomik" for d in brin["items"])
    assert isinstance(brin["items"][0]["authors"], list)

    pubs = client.get("/api/v1/indonesia/publishers").json()
    assert pubs["total_publishers"] == 17
    assert len(pubs["publishers"]) == 17
    assert len(pubs["data_sources"]) == 11


def test_gbif_live_requires_query(client: TestClient) -> None:
    assert client.get("/api/v1/gbif/live").status_code == 400


# ---------------------------------------------------------------------------
# 7. Bioinformatics: DNA Match (Real NCBI), eDNA Analyze, Phylogeny Tree
# ---------------------------------------------------------------------------


def test_dna_match_real_ncbi_barcode_and_invalid_400(client: TestClient) -> None:
    slug = client.get("/api/v1/species", params={"has_barcode": "1", "limit": 1}).json()["items"][0]["slug"]
    detail = client.get(f"/api/v1/species/{slug}").json()
    query_seq = detail["sequence"][:220]

    resp = client.post("/api/v1/dna/match", json={"sequence": f">real_query\n{query_seq}\n"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["sequence_length"] == len(query_seq)
    assert data["matches"][0]["slug"] == slug
    assert data["matches"][0]["identity_pct"] == 100.0
    assert "ncbi.nlm.nih.gov/nuccore/" in data["matches"][0]["accession_url"]
    assert len(data["gc_window"]) > 0
    assert data["sequencing_referral"]["elsa_url"] == "https://elsa.brin.go.id"

    assert client.post("/api/v1/dna/match", json={"sequence": ">too_short\nATGCATGC\n"}).status_code == 400
    assert client.post("/api/v1/dna/match", json={"sequence": ">bad\nATGCTAG12345XYZ!\n"}).status_code == 400


def test_edna_analyze_json_multipart_tsv_and_errors(client: TestClient) -> None:
    csv_text = (
        "species,reads\n"
        "Amphiprion ocellaris,500\n"
        "Varanus komodoensis,500\n"
        "Unmatched sp,1\n"
    )
    r_json = client.post("/api/v1/edna/analyze", json={"csv": csv_text})
    assert r_json.status_code == 200
    d = r_json.json()
    assert d["total_reads"] == 1001
    assert d["richness"] == 3
    assert d["matched"] >= 1
    assert "Unmatched sp" in d["unmatched"]
    assert d["sequencing_referral"]["elsa_url"] == "https://elsa.brin.go.id"

    r_mp = client.post(
        "/api/v1/edna/analyze",
        files={"file": ("sample.csv", csv_text.encode("utf-8"), "text/csv")},
    )
    assert r_mp.status_code == 200
    assert r_mp.json()["total_reads"] == 1001

    tsv = "taxon\tcount\nAmphiprion ocellaris\t400\nVaranus komodoensis\t400\n"
    r_tsv = client.post("/api/v1/edna/analyze", json={"csv": tsv})
    assert r_tsv.status_code == 200
    assert r_tsv.json()["simpson_1_d"] == pytest.approx(0.5, abs=1e-4)

    assert client.post("/api/v1/edna/analyze", json={"csv": "foo,bar\n1,2\n"}).status_code == 400


def test_phylogeny_tree_all_120_species_and_filters(client: TestClient) -> None:
    all_tree = client.get("/api/v1/phylogeny/tree").json()
    assert all_tree["total"] == 120
    assert all_tree["tree"]["rank"] == "Root"
    assert all_tree["tree"]["species_count"] == 120

    plant_tree = client.get("/api/v1/phylogeny/tree", params={"kingdom": "Plantae"}).json()
    assert plant_tree["total"] == 60


# ---------------------------------------------------------------------------
# 8. SQLite Analytical Performance (< 50 ms)
# ---------------------------------------------------------------------------


def test_sqlite_query_latency_under_50ms(client: TestClient) -> None:
    checks = [
        ("health", lambda: store.get_health()),
        ("species_list", lambda: store.list_species(kingdom="Plantae", limit=24)),
        ("h3_r5", lambda: store.get_h3_summary(resolution=5)),
        ("turnover", lambda: store.get_biogeography_turnover()),
        ("labs", lambda: store.list_labs()),
        ("phylogeny", lambda: store.get_phylogeny_tree()),
        ("structures", lambda: store.list_structures(limit=48)),
    ]
    for name, fn in checks:
        t0 = time.perf_counter()
        fn()
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        assert elapsed_ms < 50.0, f"SQLite query '{name}' took {elapsed_ms:.2f} ms (>= 50 ms)"


def test_structures_endpoints_real_curated_integrity(client: TestClient) -> None:
    resp = client.get("/api/v1/structures", params={"limit": 60})
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 42
    assert len(data["items"]) == 42
    for st in data["items"]:
        assert st["length_aa"] >= 80
        assert "sequence_aa" not in st
        assert st["bcif_url"].startswith("https://")
        if st["relation_type"] == "BARCODE_GENE":
            assert (st["species"].get("gene") or "").upper() != "ITS"

    d_resp = client.get("/api/v1/structures/af-e2iyb3")
    assert d_resp.status_code == 200
    d = d_resp.json()
    assert d["uniprot_acc"] == "E2IYB3"
    assert d["source_type"] == "ALPHAFOLD"
    assert len(d["domains"]) >= 1
    assert client.get("/api/v1/structures/missing-id").status_code == 404
