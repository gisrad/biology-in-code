/**
 * GET /api/v1/health — Live D1 counts, updated timestamp, and verified data sources registry.
 */

import { type Env, jsonResponse } from "../types.ts";

interface CountRow {
  species: number;
  species_with_barcode: number;
  occurrences: number;
  h3_r4: number;
  h3_r5: number;
  genomic_labs: number;
  brin_datasets: number;
  id_publishers: number;
  protein_structures: number;
}

interface DataSourceRow {
  id: string;
  name: string;
  region: string;
  api_type: string;
  endpoint_url: string;
  portal_url: string;
  license: string | null;
  status_code: number;
  verified_at: string;
  notes_id: string | null;
  notes_en: string | null;
}

export async function handleHealth(env: Env): Promise<Response> {
  const [countsRow, metaRow, sourcesRes] = await Promise.all([
    env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM species) AS species,
        (SELECT COUNT(*) FROM species WHERE has_barcode = 1) AS species_with_barcode,
        (SELECT COUNT(*) FROM occurrences) AS occurrences,
        (SELECT COUNT(*) FROM h3_cells WHERE resolution = 4) AS h3_r4,
        (SELECT COUNT(*) FROM h3_cells WHERE resolution = 5) AS h3_r5,
        (SELECT COUNT(*) FROM genomic_labs) AS genomic_labs,
        (SELECT COUNT(*) FROM brin_datasets) AS brin_datasets,
        (SELECT COUNT(*) FROM id_publishers) AS id_publishers,
        (SELECT COUNT(*) FROM protein_structures) AS protein_structures`,
    ).first<CountRow>(),
    env.DB.prepare(`SELECT value FROM meta WHERE key = ?`)
      .bind("updated_at")
      .first<{ value: string }>(),
    env.DB.prepare(
      `SELECT id, name, region, api_type, endpoint_url, portal_url, license, status_code, verified_at, notes_id, notes_en
       FROM data_sources
       ORDER BY CASE region WHEN 'ID' THEN 0 ELSE 1 END, id ASC`,
    ).all<DataSourceRow>(),
  ]);

  const counts = countsRow ?? {
    species: 0,
    species_with_barcode: 0,
    occurrences: 0,
    h3_r4: 0,
    h3_r5: 0,
    genomic_labs: 0,
    brin_datasets: 0,
    id_publishers: 0,
    protein_structures: 0,
  };

  const dataSources = (sourcesRes.results ?? []).map((src) => ({
    id: src.id,
    name: src.name,
    region: src.region,
    api_type: src.api_type,
    url: src.endpoint_url,
    endpoint_url: src.endpoint_url,
    portal_url: src.portal_url,
    license: src.license,
    status: src.status_code,
    status_code: src.status_code,
    verified_at: src.verified_at,
    notes_id: src.notes_id,
    notes_en: src.notes_en,
  }));

  return jsonResponse({
    status: "ok",
    version: env.APP_VERSION || "2.0.0",
    database: "cloudflare-d1",
    updated_at: metaRow?.value ?? null,
    counts: {
      species: Number(counts.species),
      species_with_barcode: Number(counts.species_with_barcode),
      occurrences: Number(counts.occurrences),
      h3_r4: Number(counts.h3_r4),
      h3_r5: Number(counts.h3_r5),
      genomic_labs: Number(counts.genomic_labs),
      brin_datasets: Number(counts.brin_datasets),
      id_publishers: Number(counts.id_publishers),
      protein_structures: Number(counts.protein_structures),
    },
    data_sources: dataSources,
  });
}
