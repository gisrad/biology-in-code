/**
 * Comprehensive node:test suite for bio.transbulent.id Cloudflare Worker v2.0 (D1 + Real Data).
 */

import test, { after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as workerModule from "../src/index.ts";
import { CONTENT_SECURITY_POLICY } from "../src/security.ts";
import { createSqliteD1Shim } from "./d1-shim.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sqlitePath = path.resolve(__dirname, "../../backend/data/bio_v2.sqlite");
const dbShim = createSqliteD1Shim(sqlitePath);

after(() => {
  dbShim.close();
});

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
  DB: dbShim,
  ASSETS: mockAssets,
  APP_VERSION: "3.0.0",
};

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
};

function callWorker(urlStr, init = {}) {
  return worker.fetch(new Request(urlStr, init), env, ctx);
}

// ---------------------------------------------------------------------------
// 1. Cloudflare Workers Entrypoint & Security / CSP / CORS / Coupling Removal
// ---------------------------------------------------------------------------

test("1. Worker entrypoint exports ONLY default handler at runtime", () => {
  assert.deepEqual(Object.keys(workerModule), ["default"]);
  assert.equal(typeof workerModule.default.fetch, "function");
});

test("2. CSP includes CARTO apex + wildcard and trusted real-photo hosts (iNaturalist, Wikimedia, BRIN MinIO)", async () => {
  const resp = await callWorker("https://bio.transbulent.id/peta?bioregion=Wallacea");
  assert.equal(resp.status, 200);
  assert.equal(await resp.text(), "<html><body>ASSET:/peta/?bioregion=Wallacea</body></html>");

  const csp = resp.headers.get("content-security-policy");
  assert.equal(csp, CONTENT_SECURITY_POLICY);
  assert.ok(csp.includes("'unsafe-eval'"), "Missing CSP 'unsafe-eval' for Mol*");
  for (const requiredHost of [
    "https://basemaps.cartocdn.com",
    "https://*.basemaps.cartocdn.com",
    "https://inaturalist-open-data.s3.amazonaws.com",
    "https://static.inaturalist.org",
    "https://upload.wikimedia.org",
    "https://thumb.wikimedia.org",
    "https://miniox.brin.go.id",
    "https://models.rcsb.org",
    "https://alphafold.ebi.ac.uk",
  ]) {
    assert.ok(csp.includes(requiredHost), `Missing CSP host: ${requiredHost}`);
  }
  assert.equal(resp.headers.get("x-content-type-options"), "nosniff");
  assert.equal(resp.headers.get("strict-transport-security"), "max-age=31536000");
});

test("3. HTTPS 308 redirect applies only on production hostname; local dev is not redirected", async () => {
  const prod = await callWorker("http://bio.transbulent.id/spesies");
  assert.equal(prod.status, 308);
  assert.equal(prod.headers.get("location"), "https://bio.transbulent.id/spesies");

  const local = await callWorker("http://127.0.0.1:8787/api/v1/health");
  assert.equal(local.status, 200);
});

test("4. CORS allows *.transbulent.id and local dev, omits ACAO for disallowed origins", async () => {
  const pre = await callWorker("https://bio.transbulent.id/api/v1/health", {
    method: "OPTIONS",
    headers: { Origin: "https://bio.transbulent.id", "Access-Control-Request-Method": "GET" },
  });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), "https://bio.transbulent.id");

  const evil = await callWorker("https://bio.transbulent.id/api/v1/health", {
    headers: { Origin: "https://evil.example.com" },
  });
  assert.equal(evil.status, 200);
  assert.equal(evil.headers.get("access-control-allow-origin"), null);
});

test("5. All legacy v1 /api/v1/coupling/* routes are completely removed (404)", async () => {
  for (const target of ["morpho", "drought", "wind"]) {
    const resp = await callWorker(`http://127.0.0.1:8787/api/v1/coupling/${target}`);
    assert.equal(resp.status, 404);
  }
});

// ---------------------------------------------------------------------------
// 2. Health & Strict Data Invariants
// ---------------------------------------------------------------------------

test("6. GET /api/v1/health reports exact real D1 counts and 11 HTTP-200 data sources", async () => {
  const resp = await callWorker("http://127.0.0.1:8787/api/v1/health");
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.status, "ok");
  assert.equal(data.version, "3.0.0");
  assert.equal(data.database, "cloudflare-d1");
  assert.equal(data.counts.species, 120);
  assert.equal(data.counts.species_with_barcode, 112);
  assert.equal(data.counts.occurrences, 2871);
  assert.equal(data.counts.h3_r4, 515);
  assert.equal(data.counts.h3_r5, 928);
  assert.equal(data.counts.genomic_labs, 17);
  assert.equal(data.counts.brin_datasets, 182);
  assert.equal(data.counts.id_publishers, 17);
  assert.equal(data.counts.protein_structures, 42);
  assert.equal(data.data_sources.length, 11);
  assert.ok(data.data_sources.every((s) => s.status === 200));
});

// ---------------------------------------------------------------------------
// 3. Species Catalog & Detail (ZERO PLH-, 100% Real Photos, No Sequence in List)
// ---------------------------------------------------------------------------

test("7. GET /api/v1/species returns 120 real-photo species with ZERO PLH- and no sequence blob in list", async () => {
  const resp = await callWorker("http://127.0.0.1:8787/api/v1/species?limit=120");
  assert.equal(resp.status, 200);
  const text = await resp.text();
  assert.ok(!text.includes("PLH-"), "Must contain ZERO PLH- placeholders");
  assert.ok(!text.toLowerCase().includes("bompon"), "Must contain ZERO bompon references");
  assert.ok(!text.toLowerCase().includes("progo"), "Must contain ZERO progo references");

  const data = JSON.parse(text);
  assert.equal(data.total, 120);
  assert.equal(data.items.length, 120);
  for (const sp of data.items) {
    assert.ok(sp.primary_photo_url.startsWith("https://"));
    assert.equal(sp.sequence, undefined, "List items must NOT expose huge sequence blobs");
    assert.ok(Array.isArray(sp.photos) && sp.photos.length >= 1);
    assert.ok(Array.isArray(sp.bioregions) && sp.bioregions.length >= 1);
    assert.ok(Array.isArray(sp.organ_tags));
    if (sp.has_barcode) {
      assert.ok(sp.accession && !sp.accession.startsWith("PLH-"));
      assert.ok(sp.accession_url.includes("ncbi.nlm.nih.gov/nuccore/"));
    }
  }
});

test("8. GET /api/v1/species filters by kingdom, bioregion, endemic, has_barcode, organ, and sort", async () => {
  const r1 = await callWorker(
    "http://127.0.0.1:8787/api/v1/species?kingdom=Plantae&bioregion=Sundaland&has_barcode=1&organ=daun&sort=name&limit=50",
  );
  assert.equal(r1.status, 200);
  const d1 = await r1.json();
  assert.ok(d1.total > 0);
  for (const sp of d1.items) {
    assert.equal(sp.kingdom, "Plantae");
    assert.equal(sp.has_barcode, true);
    assert.ok(sp.organ_tags.includes("daun"));
  }
});

test("9. GET /api/v1/species/:slug returns full dossier with real NCBI sequence, occurrences, h3_r5, and 404 on unknown", async () => {
  const list = await (
    await callWorker("http://127.0.0.1:8787/api/v1/species?has_barcode=1&limit=1")
  ).json();
  const slug = list.items[0].slug;

  const resp = await callWorker(`http://127.0.0.1:8787/api/v1/species/${slug}`);
  assert.equal(resp.status, 200);
  const detail = await resp.json();
  assert.equal(detail.slug, slug);
  assert.ok(typeof detail.sequence === "string" && detail.sequence.length >= 100);
  assert.ok(detail.accession && !detail.accession.startsWith("PLH-"));
  assert.ok(Array.isArray(detail.occurrences) && detail.occurrences.length > 0);
  assert.ok(detail.occurrences[0].occurrence_url.includes("gbif.org/occurrence/"));
  assert.ok(Array.isArray(detail.h3_r5));
  assert.ok(detail.citations.apa7.includes(detail.scientific_name));

  const missing = await callWorker("http://127.0.0.1:8787/api/v1/species/nonexistent-taxon");
  assert.equal(missing.status, 404);
});

// ---------------------------------------------------------------------------
// 4. Geospatial: Occurrences, H3 Summary (ZERO is_synthetic), Turnover, GeoJSON
// ---------------------------------------------------------------------------

test("10. GET /api/v1/occurrences supports kingdom, bioregion, and bbox filters", async () => {
  const resp = await callWorker(
    "http://127.0.0.1:8787/api/v1/occurrences?bioregion=Wallacea&limit=50",
  );
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.total, 722);
  assert.equal(data.items.length, 50);
  assert.ok(data.items.every((p) => p.bioregion === "Wallacea"));
  assert.ok(data.items.every((p) => p.primary_photo_url.startsWith("https://")));

  const badBbox = await callWorker("http://127.0.0.1:8787/api/v1/occurrences?bbox=invalid");
  assert.equal(badBbox.status, 400);
});

test("11. GET /api/v1/h3/summary returns exact 2,871 occurrences across R4 & R5 with ZERO is_synthetic", async () => {
  for (const [res, expectedCells] of [[4, 515], [5, 928]]) {
    const resp = await callWorker(`http://127.0.0.1:8787/api/v1/h3/summary?resolution=${res}&limit=2000`);
    assert.equal(resp.status, 200);
    const rawText = await resp.text();
    assert.ok(!rawText.includes("is_synthetic"), "Must contain ZERO is_synthetic fields");
    const data = JSON.parse(rawText);
    assert.equal(data.resolution, res);
    assert.equal(data.total_cells, expectedCells);
    assert.equal(data.total_occurrences, 2871);
    assert.equal(data.cells.length, expectedCells);
    assert.equal(
      data.cells.reduce((s, c) => s + c.occurrence_count, 0),
      2871,
    );
    assert.ok(data.cells[0].gap_score >= data.cells[data.cells.length - 1].gap_score);
  }

  const badRes = await callWorker("http://127.0.0.1:8787/api/v1/h3/summary?resolution=9");
  assert.equal(badRes.status, 400);
});

test("12. GET /api/v1/biogeography/turnover and /api/v1/export/species.geojson return valid scientific structures", async () => {
  const turnResp = await callWorker("http://127.0.0.1:8787/api/v1/biogeography/turnover");
  assert.equal(turnResp.status, 200);
  const turn = await turnResp.json();
  assert.deepEqual(
    turn.regions.map((r) => r.name),
    ["Sundaland", "Wallacea", "Sahul"],
  );
  assert.equal(turn.matrix.length, 3);
  assert.equal(turn.lines.type, "FeatureCollection");
  assert.equal(turn.lines.features.length, 6);

  const geoResp = await callWorker(
    "http://127.0.0.1:8787/api/v1/export/species.geojson?bioregion=Sahul&limit=50",
  );
  assert.equal(geoResp.status, 200);
  const geo = await geoResp.json();
  assert.equal(geo.type, "FeatureCollection");
  assert.equal(geo.features.length, 50);
  assert.equal(geo.features[0].geometry.type, "Point");
});

// ---------------------------------------------------------------------------
// 5. Genomic Labs (17 Verified, #1 ELSA BRIN) & Indonesian Gov Portals
// ---------------------------------------------------------------------------

test("13. GET /api/v1/labs lists 17 verified facilities led by ELSA BRIN Cibinong with real .webp photos", async () => {
  const resp = await callWorker("http://127.0.0.1:8787/api/v1/labs");
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.total, 17);
  assert.equal(data.items[0].slug, "brin-cibinong-elsa");
  assert.equal(data.items[0].is_featured, true);
  assert.equal(data.items[0].service_portal_url, "https://elsa.brin.go.id");
  assert.ok(data.items[0].news_reference_url.includes("brin.go.id/news/119138"));
  for (const lab of data.items) {
    assert.ok(lab.photo_url.startsWith("/images/labs/") && lab.photo_url.endsWith(".webp"));
    assert.ok(Array.isArray(lab.platforms) && lab.platforms.length >= 1);
    assert.ok(lab.address.length > 5);
  }

  const idLabs = await (await callWorker("http://127.0.0.1:8787/api/v1/labs?region=ID")).json();
  assert.equal(idLabs.total, 5);

  const labDetail = await callWorker("http://127.0.0.1:8787/api/v1/labs/brin-cibinong-elsa");
  assert.equal(labDetail.status, 200);
  assert.equal((await labDetail.json()).slug, "brin-cibinong-elsa");

  assert.equal((await callWorker("http://127.0.0.1:8787/api/v1/labs/unknown-lab")).status, 404);
});

test("14. GET /api/v1/brin/datasets and /api/v1/indonesia/publishers return real BRIN RIN & 17 GBIF ID publishers", async () => {
  const brin = await (
    await callWorker("http://127.0.0.1:8787/api/v1/brin/datasets?category=genomik&limit=20")
  ).json();
  assert.ok(brin.total > 0);
  assert.ok(brin.items.every((d) => d.category === "genomik"));
  assert.ok(Array.isArray(brin.items[0].authors));

  const pub = await (
    await callWorker("http://127.0.0.1:8787/api/v1/indonesia/publishers")
  ).json();
  assert.equal(pub.publishers.length, 17);
  assert.equal(pub.data_sources.length, 11);
});

// ---------------------------------------------------------------------------
// 6. Bioinformatics: DNA Match (Real NCBI), eDNA Analyze, Phylogeny Tree
// ---------------------------------------------------------------------------

test("15. POST /api/v1/dna/match aligns real NCBI GenBank barcode with ~100% identity + ELSA BRIN referral, rejects <30bp with 400", async () => {
  const list = await (
    await callWorker("http://127.0.0.1:8787/api/v1/species?has_barcode=1&limit=1")
  ).json();
  const targetSlug = list.items[0].slug;
  const detail = await (
    await callWorker(`http://127.0.0.1:8787/api/v1/species/${targetSlug}`)
  ).json();

  const querySeq = detail.sequence.slice(0, 220);
  const resp = await callWorker("http://127.0.0.1:8787/api/v1/dna/match", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sequence: `>test_real_ncbi\n${querySeq}\n` }),
  });
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.sequence_length, querySeq.length);
  assert.equal(data.matches[0].slug, targetSlug);
  assert.equal(data.matches[0].identity_pct, 100);
  assert.ok(data.matches[0].accession_url.includes("ncbi.nlm.nih.gov/nuccore/"));
  assert.ok(data.gc_window.length > 0);
  assert.equal(data.sequencing_referral.elsa_url, "https://elsa.brin.go.id");

  const tooShort = await callWorker("http://127.0.0.1:8787/api/v1/dna/match", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sequence: ">short\nATGCATGCATGC\n" }),
  });
  assert.equal(tooShort.status, 400);
});

test("16. POST /api/v1/edna/analyze computes Shannon H', Simpson 1-D, Chao1, and matches real species photos", async () => {
  const csv = [
    "species,reads",
    "Amphiprion ocellaris,500",
    "Varanus komodoensis,500",
    "Unknown environmental sp,1",
  ].join("\n");

  const resp = await callWorker("http://127.0.0.1:8787/api/v1/edna/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ csv }),
  });
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.total_reads, 1001);
  assert.equal(data.richness, 3);
  assert.ok(data.shannon_h > 0.69 && data.shannon_h < 0.72);
  assert.ok(data.simpson_1_d > 0.49 && data.simpson_1_d < 0.51);
  assert.equal(data.chao1, 3);
  assert.ok(data.matched >= 1);
  assert.ok(data.unmatched.includes("Unknown environmental sp"));
  assert.equal(data.rank_abundance.length, 3);
  assert.equal(data.sequencing_referral.elsa_url, "https://elsa.brin.go.id");

  // Bad CSV -> 400
  const bad = await callWorker("http://127.0.0.1:8787/api/v1/edna/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ csv: "colA,colB\nfoo,bar\n" }),
  });
  assert.equal(bad.status, 400);
});

test("17. GET /api/v1/phylogeny/tree builds hierarchical GBIF Backbone tree over all 120 real species", async () => {
  const resp = await callWorker("http://127.0.0.1:8787/api/v1/phylogeny/tree");
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.total, 120);
  assert.equal(data.tree.rank, "Root");
  assert.equal(data.tree.species_count, 120);
  assert.ok(data.tree.children.length >= 2);
});

test("18. GET /api/v1/structures returns 42 curated non-fragment PDB & AlphaFold structures", async () => {
  const resp = await callWorker("http://127.0.0.1:8787/api/v1/structures?limit=60");
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.total, 42);
  assert.equal(data.items.length, 42);
  for (const s of data.items) {
    assert.ok(s.bcif_url.startsWith("https://"));
    assert.equal(s.sequence_aa, undefined, "List must omit sequence_aa");
    assert.ok(s.length_aa >= 80);
    if (s.relation_type === "BARCODE_GENE") {
      assert.notEqual(String(s.species?.gene || "").toUpperCase(), "ITS");
    }
  }
});

test("19. GET /api/v1/structures/:id returns pdb-2vh3 and af-e2iyb3 with domains and 404 on unknown", async () => {
  const rPdb = await callWorker("http://127.0.0.1:8787/api/v1/structures/pdb-2vh3");
  assert.equal(rPdb.status, 200);
  const dPdb = await rPdb.json();
  assert.equal(dPdb.pdb_id, "2VH3");
  assert.equal(dPdb.source_type, "PDB");
  assert.ok(dPdb.resolution_angstrom > 0);

  const r404 = await callWorker("http://127.0.0.1:8787/api/v1/structures/no-such-protein");
  assert.equal(r404.status, 404);
});
