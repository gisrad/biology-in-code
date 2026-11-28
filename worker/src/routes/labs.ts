/**
 * GET /api/v1/labs & GET /api/v1/labs/:slug
 * Verified Indonesian, ASEAN, and Global Genomic Sequencing & DNA Barcoding Facilities.
 */

import {
  type Env,
  cleanFilter,
  errorResponse,
  jsonResponse,
  safeJsonParse,
} from "../types.ts";

interface LabRow {
  slug: string;
  name: string;
  short_name: string;
  region: string;
  org_type: string;
  city: string;
  country: string;
  address: string;
  lat: number;
  lon: number;
  maps_url: string;
  website_url: string;
  service_portal_url: string | null;
  news_reference_url: string | null;
  platforms_json: string;
  services_id: string;
  services_en: string;
  photo_url: string;
  photo_source_url: string;
  photo_attribution: string;
  photo_license: string;
  is_featured: number;
  sort_order: number;
}

function formatLab(row: LabRow) {
  return {
    slug: row.slug,
    name: row.name,
    short_name: row.short_name,
    region: row.region,
    org_type: row.org_type,
    city: row.city,
    country: row.country,
    address: row.address,
    lat: Number(row.lat),
    lon: Number(row.lon),
    maps_url: row.maps_url,
    website_url: row.website_url,
    service_portal_url: row.service_portal_url,
    news_reference_url: row.news_reference_url,
    platforms: safeJsonParse<string[]>(row.platforms_json, []),
    services_id: row.services_id,
    services_en: row.services_en,
    photo_url: row.photo_url,
    photo_source_url: row.photo_source_url,
    photo_attribution: row.photo_attribution,
    photo_license: row.photo_license,
    is_featured: Boolean(row.is_featured),
    sort_order: Number(row.sort_order),
  };
}

export async function handleListLabs(url: URL, env: Env): Promise<Response> {
  const region = cleanFilter(url.searchParams.get("region"));
  const q = cleanFilter(url.searchParams.get("q"));
  const platform = cleanFilter(url.searchParams.get("platform"));
  const orgType = cleanFilter(url.searchParams.get("org_type"));

  const clauses: string[] = [];
  const params: unknown[] = [];

  if (region) {
    clauses.push(`UPPER(region) = UPPER(?)`);
    params.push(region);
  }
  if (orgType) {
    clauses.push(`LOWER(org_type) = LOWER(?)`);
    params.push(orgType);
  }
  if (platform) {
    clauses.push(`LOWER(platforms_json) LIKE ?`);
    params.push(`%${platform.toLowerCase()}%`);
  }
  if (q) {
    const like = `%${q.toLowerCase()}%`;
    clauses.push(
      `(LOWER(name) LIKE ? OR LOWER(short_name) LIKE ? OR LOWER(city) LIKE ? ` +
        `OR LOWER(country) LIKE ? OR LOWER(address) LIKE ? OR LOWER(services_id) LIKE ? ` +
        `OR LOWER(services_en) LIKE ? OR LOWER(platforms_json) LIKE ?)`,
    );
    for (let i = 0; i < 8; i++) params.push(like);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const res = await env.DB.prepare(
    `SELECT * FROM genomic_labs ${whereSql} ORDER BY sort_order ASC, name ASC`,
  )
    .bind(...params)
    .all<LabRow>();

  const items = (res.results ?? []).map(formatLab);
  return jsonResponse({
    total: items.length,
    items,
  });
}

export async function handleGetLabDetail(
  slug: string,
  env: Env,
): Promise<Response> {
  const row = await env.DB.prepare(`SELECT * FROM genomic_labs WHERE slug = ?`)
    .bind(slug)
    .first<LabRow>();

  if (!row) {
    return errorResponse(404, `Laboratorium genom '${slug}' tidak ditemukan.`);
  }
  return jsonResponse(formatLab(row));
}
