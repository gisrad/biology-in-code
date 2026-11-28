/**
 * Comprehensive node:test suite for bio.transbulent.id Cloudflare Worker Edge API & Gateway.
 */

import test from "node:test";
import assert from "node:assert/strict";

import * as workerModule from "../src/index.ts";
import { CONTENT_SECURITY_POLICY } from "../src/security.ts";

const worker = workerModule.default;

const mockAssets = {
  async fetch(input) {
    const req = input instanceof Request ? input : new Request(input);
    const url = new URL(req.url);
    if (url.pathname === "/favicon.ico") {
      return new Response("Not Found", { status: 404 });
    }
    return new Response(`<html><body>ASSET:${url.pathname}${url.search}</body></html>`, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  },
};

const env = {
  ASSETS: mockAssets,
  APP_VERSION: "1.0.0",
};

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
};

function callWorker(urlStr, init = {}) {
  return worker.fetch(new Request(urlStr, init), env, ctx);
}

// ---------------------------------------------------------------------------
// 1. Entrypoint Export Compliance, HTTPS Redirect, Security/CSP & Static Assets
// ---------------------------------------------------------------------------

test("Worker entrypoint exports ONLY default handler at runtime (Cloudflare Workers validation)", () => {
  assert.deepEqual(Object.keys(workerModule), ["default"]);
  assert.equal(typeof workerModule.default.fetch, "function");
});

test("HTTPS 308 redirect applies only on production bio.transbulent.id", async () => {
  const prodHttp = await callWorker("http://bio.transbulent.id/explorer?mode=darkspot");
  assert.equal(prodHttp.status, 308);
  assert.equal(
    prodHttp.headers.get("location"),
    "https://bio.transbulent.id/explorer?mode=darkspot",
  );

  // Localhost must NOT redirect
  const localHttp = await callWorker("http://127.0.0.1:8787/api/v1/health");
  assert.equal(localHttp.status, 200);
});

test("Static asset routing normalizes /explorer and /metodologi with query string and strict CSP", async () => {
  const expResp = await callWorker("https://bio.transbulent.id/explorer?mode=darkspot");
  assert.equal(expResp.status, 200);
  const expBody = await expResp.text();
  assert.equal(expBody, "<html><body>ASSET:/explorer/?mode=darkspot</body></html>");
  assert.equal(expResp.headers.get("content-security-policy"), CONTENT_SECURITY_POLICY);
  assert.ok(
    CONTENT_SECURITY_POLICY.includes("https://basemaps.cartocdn.com"),
    "CSP must allow apex basemaps.cartocdn.com for CARTO style.json",
  );
  assert.ok(
    CONTENT_SECURITY_POLICY.includes("https://*.basemaps.cartocdn.com"),
    "CSP must allow wildcard *.basemaps.cartocdn.com for CARTO tiles/glyphs",
  );
  assert.equal(expResp.headers.get("x-content-type-options"), "nosniff");
  assert.equal(expResp.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.equal(
    expResp.headers.get("permissions-policy"),
    "geolocation=(), camera=(), microphone=()",
  );
  assert.equal(expResp.headers.get("strict-transport-security"), "max-age=31536000");

  const metoResp = await callWorker("https://bio.transbulent.id/metodologi");
  assert.equal(metoResp.status, 200);
  assert.equal(await metoResp.text(), "<html><body>ASSET:/metodologi/</body></html>");

  // /favicon.ico falls back to /icon.svg
  const favResp = await callWorker("https://bio.transbulent.id/favicon.ico");
  assert.equal(favResp.status, 200);
  assert.match(await favResp.text(), /ASSET:\/icon\.svg/);
});

// ---------------------------------------------------------------------------
// 2. CORS Rules (Allowed Subdomains + Local Dev vs Disallowed Origins)
// ---------------------------------------------------------------------------

test("CORS allows *.transbulent.id and local origins, omits ACAO for disallowed origins", async () => {
  const allowed = [
    "https://drought.transbulent.id",
    "https://morpho.transbulent.id",
    "https://wind.transbulent.id",
    "https://bio.transbulent.id",
    "https://transbulent.id",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:8787",
  ];

  for (const origin of allowed) {
    const pre = await callWorker("https://bio.transbulent.id/api/v1/health", {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "GET" },
    });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get("access-control-allow-origin"), origin);
  }

  const evil = await callWorker("https://bio.transbulent.id/api/v1/health", {
    headers: { Origin: "https://evil.example.com" },
  });
  assert.equal(evil.status, 200);
  assert.equal(evil.headers.get("access-control-allow-origin"), null);
});

// ---------------------------------------------------------------------------
// 3. Health, Taxon Search & Detail, PLH- Prefix Checks, 404 Handling
// ---------------------------------------------------------------------------

test("GET /api/v1/health returns exact edge baseline stats", async () => {
  const resp = await callWorker("http://127.0.0.1:8787/api/v1/health");
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.status, "ok");
  assert.equal(data.duckdb_ready, true);
  assert.equal(data.total_occurrences, 2400);
  assert.equal(data.total_taxa, 24);
  assert.equal(data.h3_cells_r5, 509);
  assert.equal(data.provenance, "curated_geoparquet");
  assert.equal(data.version, "1.0.0");
});

test("GET /api/v1/taxon/search verifies all 24 taxa carry PLH- / PLH-BOLD: prefixes and filters work", async () => {
  const allResp = await callWorker(
    "http://127.0.0.1:8787/api/v1/taxon/search?include_live_gbif=false",
  );
  assert.equal(allResp.status, 200);
  const allData = await allResp.json();
  assert.equal(allData.total_taxa, 24);
  assert.equal(allData.total_occurrences, 2400);
  assert.equal(allData.provenance, "curated_geoparquet");
  for (const item of allData.items) {
    assert.ok(item.accession_id.startsWith("PLH-"), `Expected PLH- on ${item.taxon_id}`);
    assert.ok(item.bold_bin.startsWith("PLH-BOLD:"), `Expected PLH-BOLD: on ${item.taxon_id}`);
  }

  const shoreaResp = await callWorker(
    "http://127.0.0.1:8787/api/v1/taxon/search?q=Shorea&realm=Sunda&include_live_gbif=false",
  );
  assert.equal(shoreaResp.status, 200);
  const shorea = await shoreaResp.json();
  assert.equal(shorea.query, "Shorea");
  assert.equal(shorea.total_taxa, 1);
  assert.equal(shorea.items[0].taxon_id, "shorea-leprosula");
});

test("GET /api/v1/taxon/{taxon_id} returns histogram, traits, honest citations, GeoJSON, and 404 on unknown", async () => {
  const resp = await callWorker("http://127.0.0.1:8787/api/v1/taxon/shorea-leprosula");
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.taxon.taxon_id, "shorea-leprosula");
  assert.ok(data.taxon.accession_id.startsWith("PLH-"));
  assert.ok(data.taxon.bold_bin.startsWith("PLH-BOLD:"));
  assert.equal(data.elevation_histogram.length, 5);
  assert.equal(data.elevation_histogram[0].bin_label, "0–250 m");
  assert.ok(data.traits && data.traits.root_depth_cm > 0);
  assert.match(data.citations.apa7, /placeholder/i);
  assert.match(data.citations.bibtex, /@misc\{/);
  assert.equal(data.geojson.type, "FeatureCollection");
  assert.ok(data.geojson.features.length > 0);

  // Corrected Indonesian taxa exist; old slugs 404
  for (const slug of ["panthera-tigris-sumatrae", "nepenthes-bicalcarata", "dendrolagus-mbaiso"]) {
    const okResp = await callWorker(`http://127.0.0.1:8787/api/v1/taxon/${slug}`);
    assert.equal(okResp.status, 200);
  }
  const notFound = await callWorker("http://127.0.0.1:8787/api/v1/taxon/does-not-exist");
  assert.equal(notFound.status, 404);
});

// ---------------------------------------------------------------------------
// 4. POST /api/v1/sequence/match (Self-Match, 5%-Mutated Match, Invalid 422)
// ---------------------------------------------------------------------------

test("POST /api/v1/sequence/match resolves 100% self-match, 5%-mutated match, and rejects invalid FASTA with 422", async () => {
  const detail = await (
    await callWorker("http://127.0.0.1:8787/api/v1/taxon/shorea-leprosula")
  ).json();
  const refSeq = detail.taxon.reference_sequence;

  // 100% exact self-match
  const selfResp = await callWorker("http://127.0.0.1:8787/api/v1/sequence/match", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fasta: `>sample_meranti_rbcL\n${refSeq}\n`, include_live_lookup: false }),
  });
  assert.equal(selfResp.status, 200);
  const selfData = await selfResp.json();
  assert.equal(selfData.valid, true);
  assert.equal(selfData.sequence_id, "sample_meranti_rbcL");
  assert.equal(selfData.sequence_length, refSeq.length);
  assert.equal(selfData.detected_marker, "rbcL");
  assert.equal(selfData.matches[0].taxon_id, "shorea-leprosula");
  assert.equal(selfData.matches[0].identity_pct, 100);
  assert.ok(selfData.matches.every((m) => m.accession_id.startsWith("PLH-")));
  assert.ok(selfData.matches.every((m) => m.bold_bin.startsWith("PLH-BOLD:")));
  assert.equal(selfData.top_taxon_geojson.type, "FeatureCollection");
  assert.ok(selfData.top_taxon_geojson.features.length > 0);

  // 5%-mutated sequence still resolves to Shorea leprosula
  const bases = ["A", "C", "G", "T"];
  const mutated = refSeq
    .split("")
    .map((ch, i) => (i % 20 === 5 ? bases[(bases.indexOf(ch) + 1) % 4] : ch))
    .join("");
  const mutResp = await callWorker("http://127.0.0.1:8787/api/v1/sequence/match", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fasta: `>mutated_5pct\n${mutated}\n`, include_live_lookup: false }),
  });
  assert.equal(mutResp.status, 200);
  const mutData = await mutResp.json();
  assert.equal(mutData.matches[0].taxon_id, "shorea-leprosula");
  assert.ok(mutData.matches[0].identity_pct >= 90);

  // Invalid FASTA -> 422
  const badChars = await callWorker("http://127.0.0.1:8787/api/v1/sequence/match", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fasta: ">bad\nATGCTAG12345XYZ!\n" }),
  });
  assert.equal(badChars.status, 422);

  const tooShort = await callWorker("http://127.0.0.1:8787/api/v1/sequence/match", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fasta: ">short\nATGCATGC\n" }),
  });
  assert.equal(tooShort.status, 422);
});

// ---------------------------------------------------------------------------
// 5. Spatial H3 Grid, Biogeography, Dark-Spot Radar
// ---------------------------------------------------------------------------

test("GET /api/v1/spatial/h3-grid returns exact 2400 observations at R4/R5/R6, is_synthetic, filtered dynamic grid, and 422 on bad res", async () => {
  for (const res of [4, 5, 6]) {
    const resp = await callWorker(`http://127.0.0.1:8787/api/v1/spatial/h3-grid?res=${res}`);
    assert.equal(resp.status, 200);
    const data = await resp.json();
    assert.equal(data.resolution, res);
    assert.equal(data.total_observations, 2400);
    assert.equal(data.cells.length, data.total_cells);
    const synCells = data.cells.filter((c) => c.is_synthetic);
    assert.ok(synCells.length > 0);
    assert.ok(synCells.every((c) => c.observation_count === 0));
    assert.equal(
      data.cells.reduce((s, c) => s + c.observation_count, 0),
      2400,
    );
  }

  // Dynamic filtered H3 grid
  const filtResp = await callWorker(
    "http://127.0.0.1:8787/api/v1/spatial/h3-grid?res=5&taxon_id=shorea-leprosula",
  );
  assert.equal(filtResp.status, 200);
  const filt = await filtResp.json();
  assert.ok(filt.total_cells > 0);
  assert.ok(filt.total_observations > 0);
  assert.ok(filt.cells.every((c) => c.is_synthetic === false));

  // Bad resolution -> 422
  const badRes = await callWorker("http://127.0.0.1:8787/api/v1/spatial/h3-grid?res=9");
  assert.equal(badRes.status, 422);
});

test("GET /api/v1/spatial/biogeography and /api/v1/darkspot/score match schema & formulas", async () => {
  const bioResp = await callWorker("http://127.0.0.1:8787/api/v1/spatial/biogeography");
  assert.equal(bioResp.status, 200);
  const bio = await bioResp.json();
  assert.equal(bio.geojson.type, "FeatureCollection");
  assert.equal(bio.geojson.features.length, 6);
  assert.deepEqual(
    bio.realms.map((r) => r.name),
    ["Sunda", "Wallacea", "Sahul"],
  );
  assert.equal(bio.beta_diversity.matrix.length, 3);
  for (const row of bio.beta_diversity.matrix) {
    assert.ok(row.whittaker_beta >= 0 && row.whittaker_beta <= 1);
    assert.ok(row.jaccard_similarity >= 0 && row.jaccard_similarity <= 1);
  }

  const dsResp = await callWorker("http://127.0.0.1:8787/api/v1/darkspot/score?res=5&limit=15");
  assert.equal(dsResp.status, 200);
  const ds = await dsResp.json();
  assert.equal(ds.resolution, 5);
  assert.equal(ds.top_priorities.length, 15);
  assert.ok(ds.top_priorities.every((c) => typeof c.is_synthetic === "boolean"));
  for (let i = 1; i < ds.top_priorities.length; i++) {
    assert.ok(ds.top_priorities[i - 1].darkspot_score >= ds.top_priorities[i].darkspot_score);
  }
});

// ---------------------------------------------------------------------------
// 6. eDNA Sample & Profile (JSON, Multipart, TSV, S=1 Edge Case, 422 Errors)
// ---------------------------------------------------------------------------

test("GET /api/v1/edna/sample and POST /api/v1/edna/profile handle JSON, multipart, TSV, and 422 errors", async () => {
  const sampleResp = await callWorker("http://127.0.0.1:8787/api/v1/edna/sample");
  assert.equal(sampleResp.status, 200);
  const sample = await sampleResp.json();
  assert.equal(sample.filename, "sample_edna_bompon_progo.csv");

  // JSON upload
  const jsonResp = await callWorker("http://127.0.0.1:8787/api/v1/edna/profile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ csv_text: sample.csv_text }),
  });
  assert.equal(jsonResp.status, 200);
  const pdata = await jsonResp.json();
  assert.equal(pdata.station_count, 8);
  assert.ok(pdata.total_reads > 0);
  const bc = pdata.bray_curtis;
  for (let i = 0; i < bc.station_ids.length; i++) {
    assert.equal(bc.matrix[i][i], 0);
    for (let j = 0; j < bc.station_ids.length; j++) {
      assert.equal(bc.matrix[i][j], bc.matrix[j][i]);
    }
  }

  // Multipart form-data upload
  const fd = new FormData();
  fd.append("file", new File([sample.csv_text], "bompon.csv", { type: "text/csv" }));
  const mpResp = await callWorker("http://127.0.0.1:8787/api/v1/edna/profile", {
    method: "POST",
    body: fd,
  });
  assert.equal(mpResp.status, 200);
  const mpData = await mpResp.json();
  assert.equal(mpData.total_reads, pdata.total_reads);

  // TSV with single-species station (S=1 -> Pielou J'=0.0 safely) & exact equal-abundance J'=1.0
  const tsv =
    "station_id\tstation_name\tlat\tlon\thabitat\ttaxon_name\treads\n" +
    "S1\tHulu\t-7.53\t110.07\tHutan\tShorea leprosula\t1000\n" +
    "S2\tHilir\t-7.60\t110.12\tSungai\tShorea leprosula\t500\n" +
    "S2\tHilir\t-7.60\t110.12\tSungai\tRhizophora mucronata\t500\n";
  const tsvResp = await callWorker("http://127.0.0.1:8787/api/v1/edna/profile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ csv_text: tsv }),
  });
  assert.equal(tsvResp.status, 200);
  const tData = await tsvResp.json();
  assert.equal(tData.stations[0].richness, 1);
  assert.equal(tData.stations[0].pielou_j, 0);
  assert.equal(tData.stations[1].pielou_j, 1);
  assert.equal(tData.stations[1].simpson_1_d, 0.5);
  assert.ok(Math.abs(tData.stations[1].shannon_h - Math.log(2)) < 0.001);

  // Malformed CSV -> 422
  const badCsv = await callWorker("http://127.0.0.1:8787/api/v1/edna/profile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ csv_text: "foo,bar\n1,2\n" }),
  });
  assert.equal(badCsv.status, 422);
});

// ---------------------------------------------------------------------------
// 7. Cross-Subdomain Coupling Endpoints (morpho / drought / wind)
// ---------------------------------------------------------------------------

test("GET /api/v1/coupling/{morpho,drought,wind} returns valid coupling nodes & GeoJSON", async () => {
  for (const [domain, target] of [
    ["morpho", "morpho.transbulent.id"],
    ["drought", "drought.transbulent.id"],
    ["wind", "wind.transbulent.id"],
  ]) {
    const resp = await callWorker(`http://127.0.0.1:8787/api/v1/coupling/${domain}`);
    assert.equal(resp.status, 200);
    const data = await resp.json();
    assert.equal(data.source_subdomain, "bio.transbulent.id");
    assert.equal(data.target_subdomain, target);
    assert.ok(data.total_nodes > 0);
    assert.equal(data.nodes.length, data.total_nodes);
    assert.equal(data.geojson.type, "FeatureCollection");

    const sundaResp = await callWorker(
      `http://127.0.0.1:8787/api/v1/coupling/${domain}?realm=Sunda`,
    );
    assert.equal(sundaResp.status, 200);
    const sunda = await sundaResp.json();
    assert.ok(sunda.nodes.every((n) => n.realm === "Sunda"));
  }
});
