"""Comprehensive pytest suite for bio.transbulent.id FastAPI backend."""

from __future__ import annotations

import math
import sys
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Ensure backend/ is on sys.path when invoked from project root
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402
from app.services.duckdb_store import (  # noqa: E402
    compute_darkspot_score,
    compute_whittaker_and_jaccard,
    store,
)
from app.services.edna_engine import (  # noqa: E402
    compute_alpha_diversity,
    compute_bray_curtis_pair,
)


@pytest.fixture(scope="module")
def client() -> TestClient:
    with TestClient(app) as tc:
        yield tc


# ---------------------------------------------------------------------------
# 1. Mathematical & Ecological Unit Accuracy Tests
# ---------------------------------------------------------------------------


def test_darkspot_score_formula_exact() -> None:
    # D_i = (1 - ln(N_i + 1) / ln(N_max + 1)) * H_env_i
    n_i = 5
    n_max = 86
    h_env = 0.78
    expected = round((1.0 - math.log(n_i + 1) / math.log(n_max + 1)) * h_env, 4)
    assert compute_darkspot_score(n_i, n_max, h_env) == pytest.approx(expected, abs=1e-4)

    # Zero observations should yield exactly H_env
    assert compute_darkspot_score(0, n_max, 0.85) == pytest.approx(0.85, abs=1e-4)
    # N_i == N_max should yield 0.0
    assert compute_darkspot_score(n_max, n_max, 0.95) == pytest.approx(0.0, abs=1e-4)


def test_alpha_diversity_shannon_simpson_pielou_exact() -> None:
    # Equal abundance of 4 species: p_i = 0.25 -> H' = ln(4), 1-D = 0.75, J' = 1.0
    richness, h_val, simp, pielou = compute_alpha_diversity([25, 25, 25, 25])
    assert richness == 4
    assert h_val == pytest.approx(math.log(4), abs=1e-3)
    assert simp == pytest.approx(0.75, abs=1e-4)
    assert pielou == pytest.approx(1.0, abs=1e-4)

    # Skewed abundance [70, 20, 10]
    p = [0.7, 0.2, 0.1]
    expected_h = -sum(x * math.log(x) for x in p)
    expected_simp = 1.0 - sum(x * x for x in p)
    expected_j = expected_h / math.log(3)
    r2, h2, s2, j2 = compute_alpha_diversity([70, 20, 10])
    assert r2 == 3
    assert h2 == pytest.approx(expected_h, abs=1e-3)
    assert s2 == pytest.approx(expected_simp, abs=1e-3)
    assert j2 == pytest.approx(expected_j, abs=1e-3)

    # Edge case S = 1 (must NOT raise ZeroDivisionError)
    r1, h1, s1, j1 = compute_alpha_diversity([500])
    assert r1 == 1
    assert h1 == 0.0
    assert s1 == 0.0
    assert j1 == 0.0


def test_bray_curtis_dissimilarity_exact() -> None:
    a = {"TaxonA": 10, "TaxonB": 20, "TaxonC": 0}
    b = {"TaxonA": 10, "TaxonB": 0, "TaxonC": 30}
    # min sums = 10 + 0 + 0 = 10; total = 30 + 40 = 70; BC = 1 - 20/70 = 50/70 = 0.7143
    assert compute_bray_curtis_pair(a, b) == pytest.approx(50.0 / 70.0, abs=1e-4)
    assert compute_bray_curtis_pair(a, a) == 0.0
    assert compute_bray_curtis_pair(a, b) == compute_bray_curtis_pair(b, a)


def test_whittaker_and_jaccard_exact() -> None:
    s1 = {f"sp_{i}" for i in range(12)}
    s2 = {f"sp_{i}" for i in range(10, 20)}  # 10 species, 2 shared (sp_10, sp_11)
    w_beta, jaccard, shared = compute_whittaker_and_jaccard(s1, s2)
    assert shared == 2
    assert w_beta == pytest.approx(1.0 - (4.0 / 22.0), abs=1e-3)  # 0.818
    assert jaccard == pytest.approx(2.0 / 20.0, abs=1e-3)  # 0.100


# ---------------------------------------------------------------------------
# 2. CORS Tests
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "origin",
    [
        "https://drought.transbulent.id",
        "https://morpho.transbulent.id",
        "https://wind.transbulent.id",
        "https://bio.transbulent.id",
        "https://transbulent.id",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
)
def test_cors_allowed_origins(client: TestClient, origin: str) -> None:
    resp = client.options(
        "/api/v1/health",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
        },
    )
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == origin


def test_cors_disallowed_origin(client: TestClient) -> None:
    resp = client.get(
        "/api/v1/health",
        headers={"Origin": "https://malicious-example.com"},
    )
    assert resp.status_code == 200
    assert "access-control-allow-origin" not in resp.headers


# ---------------------------------------------------------------------------
# 3. Core API Endpoint Tests
# ---------------------------------------------------------------------------


def test_health_endpoint(client: TestClient) -> None:
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["duckdb_ready"] is True
    assert data["total_occurrences"] >= 1000
    assert data["total_taxa"] >= 20
    assert data["h3_cells_r5"] > 0
    assert data["provenance"] == "curated_geoparquet"
    assert data["version"] == "1.0.0"


def test_taxon_search_and_sql_injection_safety(client: TestClient) -> None:
    resp = client.get("/api/v1/taxon/search", params={"q": "Shorea", "include_live_gbif": "false"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["query"] == "Shorea"
    assert data["total_taxa"] >= 1
    assert data["provenance"] == "curated_geoparquet"
    assert any(item["taxon_id"] == "shorea-leprosula" for item in data["items"])
    for item in data["items"]:
        assert item["accession_id"].startswith("PLH-")
        assert item["bold_bin"].startswith("PLH-BOLD:")

    # Full search: all 24 curated offline baseline taxa carry explicit PLH- / PLH-BOLD: prefixes
    resp_all = client.get("/api/v1/taxon/search", params={"include_live_gbif": "false"})
    assert resp_all.status_code == 200
    all_items = resp_all.json()["items"]
    assert len(all_items) == 24
    assert all(item["accession_id"].startswith("PLH-") for item in all_items)
    assert all(item["bold_bin"].startswith("PLH-BOLD:") for item in all_items)

    # Realm & IUCN filter
    resp_wallacea = client.get(
        "/api/v1/taxon/search",
        params={"realm": "Wallacea", "include_live_gbif": "false"},
    )
    assert resp_wallacea.status_code == 200
    w_data = resp_wallacea.json()
    assert w_data["total_taxa"] >= 1
    for item in w_data["items"]:
        assert "Wallacea" in item["realms"]

    # Parameterized SQL injection guard check
    resp_sqli = client.get(
        "/api/v1/taxon/search",
        params={"q": "' OR '1'='1", "include_live_gbif": "false"},
    )
    assert resp_sqli.status_code == 200
    assert resp_sqli.json()["total_taxa"] == 0


def test_taxon_detail_and_not_found(client: TestClient) -> None:
    resp = client.get("/api/v1/taxon/shorea-leprosula")
    assert resp.status_code == 200
    data = resp.json()
    assert data["taxon"]["taxon_id"] == "shorea-leprosula"
    assert data["taxon"]["scientific_name"] == "Shorea leprosula"
    assert data["taxon"]["accession_id"].startswith("PLH-")
    assert data["taxon"]["bold_bin"].startswith("PLH-BOLD:")
    assert len(data["taxon"]["reference_sequence"]) >= 180
    assert data["occurrence_count"] > 0
    assert len(data["elevation_histogram"]) == 5
    assert data["elevation_histogram"][0]["bin_label"] == "0–250 m"
    assert data["traits"] is not None
    assert data["traits"]["root_depth_cm"] is not None
    assert "Shorea leprosula" in data["citations"]["apa7"]
    assert "@misc{" in data["citations"]["bibtex"]
    assert data["geojson"]["type"] == "FeatureCollection"
    assert len(data["geojson"]["features"]) > 0

    resp_404 = client.get("/api/v1/taxon/nonexistent-taxon-slug")
    assert resp_404.status_code == 404


def test_sequence_match_valid_and_invalid_422(client: TestClient) -> None:
    # Fetch authentic reference sequence for Shorea leprosula
    detail = client.get("/api/v1/taxon/shorea-leprosula").json()
    ref_seq = detail["taxon"]["reference_sequence"]
    fasta = f">sample_meranti_rbcL\n{ref_seq}\n"

    resp = client.post(
        "/api/v1/sequence/match",
        json={"fasta": fasta, "include_live_lookup": False},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["valid"] is True
    assert data["sequence_id"] == "sample_meranti_rbcL"
    assert data["sequence_length"] == len(ref_seq)
    assert 0.0 <= data["gc_content_pct"] <= 100.0
    assert data["detected_marker"] == "rbcL"
    assert len(data["matches"]) >= 1
    assert data["matches"][0]["taxon_id"] == "shorea-leprosula"
    assert data["matches"][0]["identity_pct"] >= 99.0
    assert all(m["accession_id"].startswith("PLH-") for m in data["matches"])
    assert all(m["bold_bin"].startswith("PLH-BOLD:") for m in data["matches"])
    assert data["top_taxon_geojson"]["type"] == "FeatureCollection"
    assert len(data["top_taxon_geojson"]["features"]) > 0

    # Invalid FASTA: non-IUPAC characters -> 422
    bad_chars = client.post(
        "/api/v1/sequence/match",
        json={"fasta": ">bad_seq\nATGCTAGCTAG12345XYZ!@#\n"},
    )
    assert bad_chars.status_code == 422

    # Invalid FASTA: too short -> 422
    too_short = client.post(
        "/api/v1/sequence/match",
        json={"fasta": ">short\nATGCATGC\n"},
    )
    assert too_short.status_code == 422

    # Invalid FASTA: empty after header -> 422
    empty_seq = client.post(
        "/api/v1/sequence/match",
        json={"fasta": ">empty_only\n   \n"},
    )
    assert empty_seq.status_code == 422


def test_corrected_indonesian_taxa_present(client: TestClient) -> None:
    # QA F2: corrected native Indonesian taxa must exist; out-of-range/extinct slugs must 404
    for slug in (
        "panthera-tigris-sumatrae",
        "nepenthes-bicalcarata",
        "dendrolagus-mbaiso",
    ):
        resp = client.get(f"/api/v1/taxon/{slug}")
        assert resp.status_code == 200
        assert resp.json()["occurrence_count"] > 0

    for old_slug in (
        "panthera-tigris-sondaica",
        "nepenthes-rajah",
        "dendrolagus-goodfellowi",
    ):
        assert client.get(f"/api/v1/taxon/{old_slug}").status_code == 404


def test_spatial_h3_grid_and_biogeography(client: TestClient) -> None:
    for res in (4, 5, 6):
        resp = client.get("/api/v1/spatial/h3-grid", params={"res": res})
        assert resp.status_code == 200
        data = resp.json()
        assert data["resolution"] == res
        assert data["total_cells"] > 0
        assert len(data["cells"]) == data["total_cells"]
        # QA F3: real occurrence total must match exact 2,400 across R4, R5, R6
        assert data["total_observations"] == 2400
        # QA F4: is_synthetic boolean present; synthetic cells carry 0 observations
        assert all(isinstance(c["is_synthetic"], bool) for c in data["cells"])
        synthetic_cells = [c for c in data["cells"] if c["is_synthetic"]]
        real_cells = [c for c in data["cells"] if not c["is_synthetic"]]
        assert len(synthetic_cells) > 0
        assert len(real_cells) > 0
        assert all(c["observation_count"] == 0 for c in synthetic_cells)
        assert sum(c["observation_count"] for c in data["cells"]) == 2400

    # Filtered by taxon_id
    resp_filtered = client.get(
        "/api/v1/spatial/h3-grid",
        params={"res": 5, "taxon_id": "shorea-leprosula"},
    )
    assert resp_filtered.status_code == 200
    f_data = resp_filtered.json()
    assert f_data["total_cells"] > 0
    assert f_data["total_observations"] > 0
    assert all(c["is_synthetic"] is False for c in f_data["cells"])

    # Invalid H3 resolution -> 422
    assert client.get("/api/v1/spatial/h3-grid", params={"res": 9}).status_code == 422

    # Biogeography endpoint
    bio_resp = client.get("/api/v1/spatial/biogeography")
    assert bio_resp.status_code == 200
    bio = bio_resp.json()
    assert bio["geojson"]["type"] == "FeatureCollection"
    assert len(bio["geojson"]["features"]) >= 6
    realm_names = [r["name"] for r in bio["realms"]]
    assert realm_names == ["Sunda", "Wallacea", "Sahul"]
    assert len(bio["beta_diversity"]["matrix"]) == 3
    for pair in bio["beta_diversity"]["matrix"]:
        assert 0.0 <= pair["whittaker_beta"] <= 1.0
        assert 0.0 <= pair["jaccard_similarity"] <= 1.0


def test_darkspot_score_endpoint(client: TestClient) -> None:
    resp = client.get("/api/v1/darkspot/score", params={"res": 5, "limit": 15})
    assert resp.status_code == 200
    data = resp.json()
    assert data["resolution"] == 5
    assert data["n_max"] > 0
    assert data["total_cells"] > 0
    assert len(data["top_priorities"]) <= 15
    assert len(data["top_priorities"]) > 0
    assert all(isinstance(c["is_synthetic"], bool) for c in data["top_priorities"])
    # Verify descending order
    scores = [c["darkspot_score"] for c in data["top_priorities"]]
    assert scores == sorted(scores, reverse=True)


def test_edna_sample_and_profile_json_multipart_tsv_and_errors(client: TestClient) -> None:
    sample_resp = client.get("/api/v1/edna/sample")
    assert sample_resp.status_code == 200
    sample = sample_resp.json()
    assert sample["filename"] == "sample_edna_bompon_progo.csv"
    assert "station_id" in sample["csv_text"]

    # Profile via JSON
    prof_json = client.post(
        "/api/v1/edna/profile",
        json={"csv_text": sample["csv_text"]},
    )
    assert prof_json.status_code == 200
    pdata = prof_json.json()
    assert pdata["station_count"] >= 8
    assert pdata["total_reads"] > 0
    assert pdata["unique_taxa"] > 0
    bc = pdata["bray_curtis"]
    n_st = len(bc["station_ids"])
    assert n_st == pdata["station_count"]
    for i in range(n_st):
        assert bc["matrix"][i][i] == 0.0
        for j in range(n_st):
            assert bc["matrix"][i][j] == pytest.approx(bc["matrix"][j][i], abs=1e-4)
            assert 0.0 <= bc["matrix"][i][j] <= 1.0

    # Profile via multipart file upload
    prof_mp = client.post(
        "/api/v1/edna/profile",
        files={"file": ("bompon.csv", sample["csv_text"].encode("utf-8"), "text/csv")},
    )
    assert prof_mp.status_code == 200
    assert prof_mp.json()["total_reads"] == pdata["total_reads"]

    # Profile via TSV with single-species station (S=1 -> Pielou J' safe)
    tsv_text = (
        "station_id\tstation_name\tlat\tlon\thabitat\ttaxon_name\treads\n"
        "S1\tHulu\t-7.53\t110.07\tHutan\tShorea leprosula\t1000\n"
        "S2\tHilir\t-7.60\t110.12\tSungai\tShorea leprosula\t500\n"
        "S2\tHilir\t-7.60\t110.12\tSungai\tRhizophora mucronata\t500\n"
    )
    prof_tsv = client.post("/api/v1/edna/profile", json={"csv_text": tsv_text})
    assert prof_tsv.status_code == 200
    tdata = prof_tsv.json()
    assert tdata["stations"][0]["richness"] == 1
    assert tdata["stations"][0]["pielou_j"] == 0.0
    assert tdata["stations"][1]["pielou_j"] == pytest.approx(1.0, abs=1e-4)

    # Invalid CSV (missing required columns) -> 422
    bad_csv = client.post(
        "/api/v1/edna/profile",
        json={"csv_text": "foo,bar\n1,2\n"},
    )
    assert bad_csv.status_code == 422

    # Invalid CSV (non-numeric reads) -> 422
    bad_reads = client.post(
        "/api/v1/edna/profile",
        json={"csv_text": "station_id,taxon_name,reads\nS1,Shorea leprosula,not_a_number\n"},
    )
    assert bad_reads.status_code == 422


def test_cross_subdomain_coupling_endpoints(client: TestClient) -> None:
    for domain, target in (
        ("morpho", "morpho.transbulent.id"),
        ("drought", "drought.transbulent.id"),
        ("wind", "wind.transbulent.id"),
    ):
        resp = client.get(f"/api/v1/coupling/{domain}")
        assert resp.status_code == 200
        data = resp.json()
        assert data["source_subdomain"] == "bio.transbulent.id"
        assert data["target_subdomain"] == target
        assert data["total_nodes"] > 0
        assert len(data["nodes"]) == data["total_nodes"]
        assert data["geojson"]["type"] == "FeatureCollection"

        # Test realm filtering
        resp_realm = client.get(f"/api/v1/coupling/{domain}", params={"realm": "Sunda"})
        assert resp_realm.status_code == 200
        for node in resp_realm.json()["nodes"]:
            assert node["realm"] == "Sunda"


# ---------------------------------------------------------------------------
# 4. DuckDB Performance Latency Check (< 100 ms)
# ---------------------------------------------------------------------------


def test_duckdb_query_latency_under_100ms(client: TestClient) -> None:
    # Warm up once
    store.ensure_ready()

    checks = [
        ("search_taxa", lambda: store.search_taxa(q="Shorea", realm="Sunda")),
        ("h3_grid_r5", lambda: store.get_h3_grid(res=5)),
        ("darkspot_r5", lambda: store.get_darkspot_scores(res=5, limit=20)),
        ("biogeography", lambda: store.get_biogeography()),
    ]
    for name, fn in checks:
        t0 = time.perf_counter()
        fn()
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        assert elapsed_ms < 100.0, f"DuckDB query '{name}' took {elapsed_ms:.2f} ms (>= 100 ms)"
