/**
 * GET /api/v1/species & GET /api/v1/species/:slug
 */

import {
  type Env,
  cleanFilter,
  errorResponse,
  jsonResponse,
  parseIntClamp,
  safeJsonParse,
} from "../types.ts";

interface SpeciesRow {
  id: number;
  slug: string;
  gbif_usage_key: number;
  scientific_name: string;
  common_name_id: string;
  common_name_en: string | null;
  kingdom: string;
  phylum: string | null;
  class_name: string | null;
  order_name: string | null;
  family: string | null;
  genus: string | null;
  bioregion: string;
  bioregions_json: string;
  iucn_status: string;
  endemic: number;
  protected_ri: number;
  habit: string | null;
  organ_tags_json: string;
  gbif_id_count: number;
  occurrence_count: number;
  primary_photo_url: string;
  primary_photo_thumb: string;
  primary_photo_attribution: string | null;
  primary_photo_license: string | null;
  photos_json: string;
  has_barcode: number;
  accession: string | null;
  accession_url: string | null;
  gene: string | null;
  bp_length: number | null;
  gc_percent: number | null;
  definition?: string | null;
  sequence?: string | null;
  plantnet_url: string | null;
  gbif_species_url: string;
  inat_taxon_id: number | null;
  summary_id: string | null;
}

const SPECIES_LIST_COLS = `
  id, slug, gbif_usage_key, scientific_name, common_name_id, common_name_en,
  kingdom, phylum, class_name, order_name, family, genus,
  bioregion, bioregions_json, iucn_status, endemic, protected_ri,
  habit, organ_tags_json, gbif_id_count, occurrence_count,
  primary_photo_url, primary_photo_thumb, primary_photo_attribution, primary_photo_license,
  photos_json, has_barcode, accession, accession_url, gene, bp_length, gc_percent,
  plantnet_url, gbif_species_url, inat_taxon_id, summary_id
`;

function formatSpeciesCard(row: SpeciesRow, includeSequence: boolean) {
  const base = {
    id: Number(row.id),
    slug: row.slug,
    gbif_usage_key: Number(row.gbif_usage_key),
    scientific_name: row.scientific_name,
    common_name_id: row.common_name_id,
    common_name_en: row.common_name_en,
    kingdom: row.kingdom,
    phylum: row.phylum,
    class_name: row.class_name,
    order_name: row.order_name,
    family: row.family,
    genus: row.genus,
    bioregion: row.bioregion,
    bioregions: safeJsonParse<string[]>(row.bioregions_json, [row.bioregion]),
    iucn_status: row.iucn_status,
    endemic: Boolean(row.endemic),
    protected_ri: Boolean(row.protected_ri),
    habit: row.habit,
    organ_tags: safeJsonParse<string[]>(row.organ_tags_json, []),
    gbif_id_count: Number(row.gbif_id_count),
    occurrence_count: Number(row.occurrence_count),
    primary_photo_url: row.primary_photo_url,
    primary_photo_thumb: row.primary_photo_thumb,
    primary_photo_attribution: row.primary_photo_attribution,
    primary_photo_license: row.primary_photo_license,
    photos: safeJsonParse<Array<Record<string, unknown>>>(row.photos_json, []),
    has_barcode: Boolean(row.has_barcode),
    accession: row.accession,
    accession_url: row.accession_url,
    gene: row.gene,
    bp_length: row.bp_length !== null ? Number(row.bp_length) : null,
    gc_percent: row.gc_percent !== null ? Number(row.gc_percent) : null,
    plantnet_url: row.plantnet_url,
    gbif_species_url: row.gbif_species_url,
    inat_taxon_id: row.inat_taxon_id !== null ? Number(row.inat_taxon_id) : null,
    summary_id: row.summary_id,
  };

  if (!includeSequence) return base;
  return {
    ...base,
    definition: row.definition ?? null,
    sequence: row.sequence ?? null,
  };
}

function buildHonestCitations(row: SpeciesRow): { apa7: string; bibtex: string } {
  const url = `https://bio.transbulent.id/spesies?id=${row.slug}`;
  const barcodePart = row.accession
    ? `NCBI GenBank ${row.gene || "DNA"}: ${row.accession}`
    : "NCBI GenBank barcode unavailable";

  const apa7 =
    `bio.transbulent.id. (2026). ${row.scientific_name} (${row.common_name_id}) ` +
    `[GBIF UsageKey: ${row.gbif_usage_key}; ${barcodePart}] [Dataset]. ` +
    `Platform Biodiversitas & Bioinformatika Indonesia. ${url}`;

  const bibKey = row.slug.toLowerCase().replace(/[^a-z0-9_]/g, "_");
  const bibtex =
    `@misc{bio_transbulent_${bibKey}_2026,\n` +
    `  author       = {{bio.transbulent.id}},\n` +
    `  title        = {{${row.scientific_name}} (${row.common_name_id}) --- Indonesian Biodiversity Record},\n` +
    `  year         = {2026},\n` +
    `  howpublished = {\\url{${url}}},\n` +
    `  note         = {GBIF UsageKey: ${row.gbif_usage_key}; ${barcodePart}}\n` +
    `}`;
  return { apa7, bibtex };
}

export async function handleListSpecies(url: URL, env: Env): Promise<Response> {
  const q = cleanFilter(url.searchParams.get("q"));
  const kingdom = cleanFilter(url.searchParams.get("kingdom"));
  const bioregion = cleanFilter(url.searchParams.get("bioregion"));
  const iucn = cleanFilter(url.searchParams.get("iucn"));
  const endemic = cleanFilter(url.searchParams.get("endemic"));
  const hasBarcode = cleanFilter(url.searchParams.get("has_barcode"));
  const organ = cleanFilter(url.searchParams.get("organ"));
  const habit = cleanFilter(url.searchParams.get("habit"));
  const sort = (url.searchParams.get("sort") || "occurrences").trim().toLowerCase();
  const limit = parseIntClamp(url.searchParams.get("limit"), 24, 1, 120);
  const offset = parseIntClamp(url.searchParams.get("offset"), 0, 0, 10000);

  const clauses: string[] = [];
  const params: unknown[] = [];

  if (q) {
    const like = `%${q.toLowerCase()}%`;
    clauses.push(
      `(LOWER(scientific_name) LIKE ? OR LOWER(common_name_id) LIKE ? OR LOWER(COALESCE(common_name_en, '')) LIKE ? ` +
        `OR LOWER(COALESCE(family, '')) LIKE ? OR LOWER(COALESCE(genus, '')) LIKE ? OR LOWER(slug) LIKE ? ` +
        `OR LOWER(COALESCE(accession, '')) LIKE ? OR LOWER(COALESCE(gene, '')) LIKE ? OR LOWER(COALESCE(summary_id, '')) LIKE ?)`,
    );
    for (let i = 0; i < 9; i++) params.push(like);
  }

  if (kingdom) {
    clauses.push(`LOWER(kingdom) = LOWER(?)`);
    params.push(kingdom);
  }

  if (bioregion) {
    clauses.push(`(LOWER(bioregion) = LOWER(?) OR LOWER(bioregions_json) LIKE ?)`);
    params.push(bioregion, `%"${bioregion.toLowerCase()}"%`);
  }

  if (iucn) {
    const statuses = iucn
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (statuses.length === 1) {
      clauses.push(`UPPER(iucn_status) = ?`);
      params.push(statuses[0]);
    } else if (statuses.length > 1) {
      clauses.push(`UPPER(iucn_status) IN (${statuses.map(() => "?").join(", ")})`);
      params.push(...statuses);
    }
  }

  if (endemic === "1" || endemic === "true") {
    clauses.push(`endemic = 1`);
  } else if (endemic === "0" || endemic === "false") {
    clauses.push(`endemic = 0`);
  }

  if (hasBarcode === "1" || hasBarcode === "true") {
    clauses.push(`has_barcode = 1`);
  } else if (hasBarcode === "0" || hasBarcode === "false") {
    clauses.push(`has_barcode = 0`);
  }

  if (organ) {
    clauses.push(`LOWER(organ_tags_json) LIKE ?`);
    params.push(`%"${organ.toLowerCase()}"%`);
  }

  if (habit) {
    clauses.push(`LOWER(COALESCE(habit, '')) LIKE ?`);
    params.push(`%${habit.toLowerCase()}%`);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

  let orderSql = `ORDER BY gbif_id_count DESC, occurrence_count DESC, scientific_name ASC`;
  if (sort === "name") {
    orderSql = `ORDER BY scientific_name ASC`;
  } else if (sort === "endemic") {
    orderSql = `ORDER BY endemic DESC, protected_ri DESC, gbif_id_count DESC, scientific_name ASC`;
  }

  const [countRes, listRes] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS cnt FROM species ${whereSql}`)
      .bind(...params)
      .first<{ cnt: number }>(),
    env.DB.prepare(
      `SELECT ${SPECIES_LIST_COLS} FROM species ${whereSql} ${orderSql} LIMIT ? OFFSET ?`,
    )
      .bind(...params, limit, offset)
      .all<SpeciesRow>(),
  ]);

  const items = (listRes.results ?? []).map((row) => formatSpeciesCard(row, false));

  return jsonResponse({
    total: Number(countRes?.cnt ?? items.length),
    limit,
    offset,
    items,
  });
}

export async function handleGetSpeciesDetail(
  slug: string,
  env: Env,
): Promise<Response> {
  const row = await env.DB.prepare(`SELECT * FROM species WHERE slug = ?`)
    .bind(slug)
    .first<SpeciesRow>();

  if (!row) {
    return errorResponse(404, `Spesies '${slug}' tidak ditemukan dalam katalog bio.transbulent.id.`);
  }

  const [occRes, h3Res] = await Promise.all([
    env.DB.prepare(
      `SELECT gbif_id, lat, lon, event_date, year, state_province, bioregion,
              institution_code, publishing_country, basis_of_record, recorded_by,
              occurrence_url, h3_r4, h3_r5
       FROM occurrences
       WHERE species_id = ?
       ORDER BY year DESC, gbif_id ASC
       LIMIT 25`,
    )
      .bind(row.id)
      .all<Record<string, unknown>>(),
    env.DB.prepare(
      `SELECT h.h3_index, h.resolution, h.center_lat, h.center_lon,
              h.occurrence_count, h.species_count, h.barcode_species_count,
              h.endemic_count, h.bioregion, h.gap_score, h.gap_tier
       FROM h3_cells h
       WHERE h.resolution = 5
         AND h.h3_index IN (SELECT DISTINCT h3_r5 FROM occurrences WHERE species_id = ?)
       ORDER BY h.occurrence_count DESC, h.gap_score DESC
       LIMIT 25`,
    )
      .bind(row.id)
      .all<Record<string, unknown>>(),
  ]);

  const full = formatSpeciesCard(row, true);
  return jsonResponse({
    ...full,
    occurrences: occRes.results ?? [],
    h3_r5: h3Res.results ?? [],
    citations: buildHonestCitations(row),
  });
}
