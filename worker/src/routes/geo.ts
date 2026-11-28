/**
 * Geospatial endpoints:
 * - GET /api/v1/occurrences
 * - GET /api/v1/h3/summary
 * - GET /api/v1/biogeography/turnover
 * - GET /api/v1/export/species.geojson
 */

import biogeographyGeoJson from "../data/biogeography_lines.json" with { type: "json" };
import {
  type Env,
  cleanFilter,
  errorResponse,
  jsonResponse,
  parseIntClamp,
  roundN,
  safeJsonParse,
} from "../types.ts";

const BIOREGION_ORDER = ["Sundaland", "Wallacea", "Sahul"] as const;
const BIOREGION_LABELS: Record<string, string> = {
  Sundaland: "Paparan Sunda (Sumatra, Jawa, Kalimantan, Bali)",
  Wallacea: "Wallacea (Sulawesi, Nusa Tenggara, Maluku)",
  Sahul: "Paparan Sahul (Papua, Raja Ampat, Kepulauan Aru)",
};

const BETA_FORMULA_NOTE =
  "Whittaker β_W = (γ / ᾱ) - 1 = 1 - 2a / (S1 + S2); Jaccard J = a / (S1 + S2 - a)";

interface OccurrenceJoinedRow {
  gbif_id: string;
  species_id: number;
  lat: number;
  lon: number;
  event_date: string | null;
  year: number | null;
  state_province: string | null;
  bioregion: string;
  institution_code: string | null;
  publishing_country: string | null;
  basis_of_record: string | null;
  recorded_by: string | null;
  occurrence_url: string;
  h3_r4: string;
  h3_r5: string;
  slug: string;
  scientific_name: string;
  common_name_id: string;
  kingdom: string;
  iucn_status: string;
  primary_photo_thumb: string;
  primary_photo_url: string;
}

export async function handleOccurrences(url: URL, env: Env): Promise<Response> {
  const speciesSlug = cleanFilter(url.searchParams.get("species"));
  const kingdom = cleanFilter(url.searchParams.get("kingdom"));
  const bioregion = cleanFilter(url.searchParams.get("bioregion"));
  const bboxRaw = cleanFilter(url.searchParams.get("bbox"));
  const limit = parseIntClamp(url.searchParams.get("limit"), 500, 1, 1000);

  const clauses: string[] = [];
  const params: unknown[] = [];

  if (speciesSlug) {
    clauses.push(`s.slug = ?`);
    params.push(speciesSlug);
  }
  if (kingdom) {
    clauses.push(`LOWER(s.kingdom) = LOWER(?)`);
    params.push(kingdom);
  }
  if (bioregion) {
    clauses.push(`LOWER(o.bioregion) = LOWER(?)`);
    params.push(bioregion);
  }
  if (bboxRaw) {
    const parts = bboxRaw.split(",").map((s) => Number(s.trim()));
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
      return errorResponse(400, "Parameter 'bbox' harus berformat minLon,minLat,maxLon,maxLat.");
    }
    const [minLon, minLat, maxLon, maxLat] = parts;
    clauses.push(`o.lon >= ? AND o.lon <= ? AND o.lat >= ? AND o.lat <= ?`);
    params.push(minLon, maxLon, minLat, maxLat);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

  const [countRes, rowsRes] = await Promise.all([
    env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM occurrences o JOIN species s ON s.id = o.species_id ${whereSql}`,
    )
      .bind(...params)
      .first<{ cnt: number }>(),
    env.DB.prepare(
      `SELECT o.gbif_id, o.species_id, o.lat, o.lon, o.event_date, o.year, o.state_province,
              o.bioregion, o.institution_code, o.publishing_country, o.basis_of_record,
              o.recorded_by, o.occurrence_url, o.h3_r4, o.h3_r5,
              s.slug, s.scientific_name, s.common_name_id, s.kingdom, s.iucn_status,
              s.primary_photo_thumb, s.primary_photo_url
       FROM occurrences o
       JOIN species s ON s.id = o.species_id
       ${whereSql}
       ORDER BY o.year DESC, o.gbif_id ASC
       LIMIT ?`,
    )
      .bind(...params, limit)
      .all<OccurrenceJoinedRow>(),
  ]);

  const items = rowsRes.results ?? [];
  return jsonResponse({
    total: Number(countRes?.cnt ?? items.length),
    returned: items.length,
    items,
  });
}

interface H3Row {
  h3_index: string;
  resolution: number;
  center_lat: number;
  center_lon: number;
  occurrence_count: number;
  species_count: number;
  barcode_species_count: number;
  endemic_count: number;
  bioregion: string;
  gap_score: number;
  gap_tier: string;
}

export async function handleH3Summary(url: URL, env: Env): Promise<Response> {
  const resRaw = url.searchParams.get("resolution") ?? "5";
  const resolution = Number.parseInt(resRaw.trim(), 10);
  if (resolution !== 4 && resolution !== 5) {
    return errorResponse(400, "Parameter 'resolution' harus 4 atau 5.");
  }

  const bioregion = cleanFilter(url.searchParams.get("bioregion"));
  const limit = parseIntClamp(url.searchParams.get("limit"), 1000, 1, 2000);

  const clauses = [`resolution = ?`];
  const params: unknown[] = [resolution];
  if (bioregion) {
    clauses.push(`LOWER(bioregion) = LOWER(?)`);
    params.push(bioregion);
  }

  const whereSql = `WHERE ${clauses.join(" AND ")}`;

  const [aggRes, rowsRes] = await Promise.all([
    env.DB.prepare(
      `SELECT COUNT(*) AS total_cells,
              COALESCE(SUM(occurrence_count), 0) AS total_occurrences,
              COALESCE(MAX(occurrence_count), 0) AS max_occurrences,
              SUM(CASE WHEN gap_tier = 'Critical' THEN 1 ELSE 0 END) AS critical_count,
              SUM(CASE WHEN gap_tier = 'High' THEN 1 ELSE 0 END) AS high_count
       FROM h3_cells ${whereSql}`,
    )
      .bind(...params)
      .first<{
        total_cells: number;
        total_occurrences: number;
        max_occurrences: number;
        critical_count: number;
        high_count: number;
      }>(),
    env.DB.prepare(
      `SELECT h3_index, resolution, center_lat, center_lon, occurrence_count,
              species_count, barcode_species_count, endemic_count, bioregion,
              gap_score, gap_tier
       FROM h3_cells
       ${whereSql}
       ORDER BY gap_score DESC, occurrence_count ASC, h3_index ASC
       LIMIT ?`,
    )
      .bind(...params, limit)
      .all<H3Row>(),
  ]);

  const cells = rowsRes.results ?? [];
  const totalCells = Number(aggRes?.total_cells ?? cells.length);
  return jsonResponse({
    resolution,
    total: totalCells,
    total_cells: totalCells,
    total_occurrences: Number(aggRes?.total_occurrences ?? 0),
    max_occurrences: Number(aggRes?.max_occurrences ?? 0),
    critical_count: Number(aggRes?.critical_count ?? 0),
    high_count: Number(aggRes?.high_count ?? 0),
    cells,
  });
}

function computeWhittakerPair(setA: Set<string>, setB: Set<string>) {
  const s1 = setA.size;
  const s2 = setB.size;
  let shared = 0;
  for (const s of setA) {
    if (setB.has(s)) shared++;
  }
  const union = s1 + s2 - shared;
  if (s1 + s2 === 0 || union === 0) {
    return { whittaker_beta: 0, jaccard_similarity: 0, shared_species: 0 };
  }
  return {
    whittaker_beta: roundN(1 - (2 * shared) / (s1 + s2), 3),
    jaccard_similarity: roundN(shared / union, 3),
    shared_species: shared,
  };
}

export async function handleBiogeographyTurnover(env: Env): Promise<Response> {
  const [speciesRes, occRealmRes, h3GapRes] = await Promise.all([
    env.DB.prepare(`SELECT slug, bioregion, bioregions_json, endemic FROM species`).all<{
      slug: string;
      bioregion: string;
      bioregions_json: string;
      endemic: number;
    }>(),
    env.DB.prepare(`SELECT bioregion, COUNT(*) AS cnt FROM occurrences GROUP BY bioregion`).all<{
      bioregion: string;
      cnt: number;
    }>(),
    env.DB.prepare(
      `SELECT bioregion, AVG(gap_score) AS mean_gap FROM h3_cells WHERE resolution = 5 GROUP BY bioregion`,
    ).all<{ bioregion: string; mean_gap: number }>(),
  ]);

  const taxaByRealm = new Map<string, Set<string>>();
  const endemicByRealm = new Map<string, Set<string>>();
  for (const r of BIOREGION_ORDER) {
    taxaByRealm.set(r, new Set<string>());
    endemicByRealm.set(r, new Set<string>());
  }

  for (const sp of speciesRes.results ?? []) {
    const regions = safeJsonParse<string[]>(sp.bioregions_json, [sp.bioregion]);
    const uniqueRegions = regions.length > 0 ? regions : [sp.bioregion];
    for (const r of uniqueRegions) {
      const norm = r === "Sunda" ? "Sundaland" : r;
      if (!taxaByRealm.has(norm)) continue;
      taxaByRealm.get(norm)!.add(sp.slug);
      if (sp.endemic) endemicByRealm.get(norm)!.add(sp.slug);
    }
  }

  const occMap = new Map<string, number>();
  for (const r of occRealmRes.results ?? []) {
    occMap.set(r.bioregion, Number(r.cnt));
  }
  const gapMap = new Map<string, number>();
  for (const r of h3GapRes.results ?? []) {
    gapMap.set(r.bioregion, roundN(Number(r.mean_gap), 3));
  }

  const bioregions = BIOREGION_ORDER.map((name) => ({
    name,
    area_label: BIOREGION_LABELS[name],
    species_count: taxaByRealm.get(name)?.size ?? 0,
    endemic_count: endemicByRealm.get(name)?.size ?? 0,
    occurrence_count: occMap.get(name) ?? 0,
    mean_gap_score: gapMap.get(name) ?? 0,
  }));

  const pairs: ReadonlyArray<readonly [string, string]> = [
    ["Sundaland", "Wallacea"],
    ["Wallacea", "Sahul"],
    ["Sundaland", "Sahul"],
  ];

  const matrix = pairs.map(([left, right]) => {
    const metrics = computeWhittakerPair(
      taxaByRealm.get(left)!,
      taxaByRealm.get(right)!,
    );
    return {
      pair: `${left} ↔ ${right}`,
      left,
      right,
      whittaker_beta: metrics.whittaker_beta,
      jaccard_similarity: metrics.jaccard_similarity,
      shared_taxa: metrics.shared_species,
      shared_species: metrics.shared_species,
    };
  });

  // Normalize realm_key "Sunda" -> "Sundaland" in GeoJSON features for v2 consistency
  const normalizedGeoJson = {
    type: "FeatureCollection" as const,
    features: (biogeographyGeoJson.features as Array<Record<string, unknown>>).map((feat) => {
      const props = { ...(feat.properties as Record<string, unknown>) };
      if (props.realm_key === "Sunda") props.realm_key = "Sundaland";
      return { ...feat, properties: props };
    }),
  };

  return jsonResponse({
    formula_note: BETA_FORMULA_NOTE,
    regions: bioregions,
    bioregions,
    matrix,
    lines: normalizedGeoJson,
    geojson: normalizedGeoJson,
  });
}

export async function handleExportGeoJson(url: URL, env: Env): Promise<Response> {
  const speciesSlug = cleanFilter(url.searchParams.get("species"));
  const kingdom = cleanFilter(url.searchParams.get("kingdom"));
  const bioregion = cleanFilter(url.searchParams.get("bioregion"));
  const limit = parseIntClamp(url.searchParams.get("limit"), 1500, 1, 3000);

  const clauses: string[] = [];
  const params: unknown[] = [];

  if (speciesSlug) {
    clauses.push(`s.slug = ?`);
    params.push(speciesSlug);
  }
  if (kingdom) {
    clauses.push(`LOWER(s.kingdom) = LOWER(?)`);
    params.push(kingdom);
  }
  if (bioregion) {
    clauses.push(`LOWER(o.bioregion) = LOWER(?)`);
    params.push(bioregion);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const rowsRes = await env.DB.prepare(
    `SELECT o.gbif_id, o.lat, o.lon, o.event_date, o.year, o.state_province,
            o.bioregion, o.institution_code, o.basis_of_record, o.occurrence_url,
            s.slug, s.scientific_name, s.common_name_id, s.kingdom, s.iucn_status,
            s.accession, s.accession_url, s.primary_photo_url
     FROM occurrences o
     JOIN species s ON s.id = o.species_id
     ${whereSql}
     ORDER BY o.year DESC, o.gbif_id ASC
     LIMIT ?`,
  )
    .bind(...params, limit)
    .all<Record<string, unknown>>();

  const features = (rowsRes.results ?? []).map((row) => ({
    type: "Feature",
    id: String(row.gbif_id),
    geometry: {
      type: "Point",
      coordinates: [Number(row.lon), Number(row.lat)],
    },
    properties: {
      gbif_id: String(row.gbif_id),
      slug: row.slug,
      scientific_name: row.scientific_name,
      common_name_id: row.common_name_id,
      kingdom: row.kingdom,
      iucn_status: row.iucn_status,
      bioregion: row.bioregion,
      state_province: row.state_province,
      event_date: row.event_date,
      year: row.year,
      institution_code: row.institution_code,
      basis_of_record: row.basis_of_record,
      occurrence_url: row.occurrence_url,
      accession: row.accession,
      accession_url: row.accession_url,
      primary_photo_url: row.primary_photo_url,
    },
  }));

  return new Response(
    JSON.stringify({
      type: "FeatureCollection",
      features,
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/geo+json; charset=utf-8",
        "Cache-Control": "public, max-age=120",
      },
    },
  );
}
