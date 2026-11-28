/**
 * Indonesian Official Data Portals & Live Proxies:
 * - GET /api/v1/brin/datasets
 * - GET /api/v1/indonesia/publishers
 * - GET /api/v1/gbif/live
 */

import {
  type Env,
  cleanFilter,
  errorResponse,
  jsonResponse,
  parseIntClamp,
  safeJsonParse,
} from "../types.ts";

interface BrinDatasetRow {
  global_id: string;
  title: string;
  url: string;
  published_at: string | null;
  publisher: string | null;
  authors_json: string;
  subjects_json: string;
  description: string | null;
  category: string;
}

interface PublisherRow {
  org_key: string;
  title: string;
  city: string | null;
  num_datasets: number;
  homepage: string | null;
  gbif_url: string;
  datasets_json: string;
}

function getEdgeCache(): Cache | null {
  try {
    if (typeof caches !== "undefined" && "default" in caches) {
      return (caches as unknown as { default: Cache }).default;
    }
  } catch {
    // ignore outside Cloudflare Workers runtime
  }
  return null;
}

async function fetchJsonWithTimeout(
  urlStr: string,
  timeoutMs: number,
): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(urlStr, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "bio.transbulent.id/2.0 (+https://bio.transbulent.id)",
      },
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function formatBrinRow(row: BrinDatasetRow) {
  return {
    global_id: row.global_id,
    title: row.title,
    url: row.url,
    published_at: row.published_at,
    publisher: row.publisher,
    authors: safeJsonParse<string[]>(row.authors_json, []),
    subjects: safeJsonParse<string[]>(row.subjects_json, []),
    description: row.description,
    category: row.category,
  };
}

export async function handleBrinDatasets(url: URL, env: Env): Promise<Response> {
  const q = cleanFilter(url.searchParams.get("q"));
  const category = cleanFilter(url.searchParams.get("category"));
  const live = url.searchParams.get("live") === "1" || url.searchParams.get("live") === "true";
  const limit = parseIntClamp(url.searchParams.get("limit"), 24, 1, 100);
  const offset = parseIntClamp(url.searchParams.get("offset"), 0, 0, 5000);

  if (live && q) {
    const upstreamUrl =
      `https://data.brin.go.id/api/search?q=${encodeURIComponent(q)}&type=dataset&per_page=${limit}`;
    const cache = getEdgeCache();
    const cacheKey = new Request(`https://cache.bio.transbulent.id/brin?u=${encodeURIComponent(upstreamUrl)}`);

    if (cache) {
      const hit = await cache.match(cacheKey);
      if (hit) return hit;
    }

    const raw = (await fetchJsonWithTimeout(upstreamUrl, 4500)) as {
      data?: { total_count?: number; items?: Array<Record<string, unknown>> };
    } | null;

    if (raw && raw.data && Array.isArray(raw.data.items)) {
      const items = raw.data.items.map((it) => ({
        global_id: String(it.global_id ?? it.identifier ?? ""),
        title: String(it.name ?? it.title ?? "Untitled BRIN Dataset"),
        url: String(it.url ?? "https://data.brin.go.id"),
        published_at: it.published_at ? String(it.published_at) : null,
        publisher: it.name_of_dataverse ? String(it.name_of_dataverse) : "BRIN RIN",
        authors: Array.isArray(it.authors) ? it.authors.map(String) : [],
        subjects: Array.isArray(it.subjects) ? it.subjects.map(String) : [],
        description: it.description ? String(it.description) : null,
        category: category || "biodiversitas",
      }));

      const resp = jsonResponse(
        {
          source: "live_brin_rin",
          live: true,
          query: q,
          total: Number(raw.data.total_count ?? items.length),
          items,
        },
        200,
        "public, max-age=300",
      );
      if (cache) {
        await cache.put(cacheKey, resp.clone());
      }
      return resp;
    }
    // Fall through gracefully to D1 fallback when upstream fails/times out
  }

  const clauses: string[] = [];
  const params: unknown[] = [];

  if (category) {
    clauses.push(`LOWER(category) = LOWER(?)`);
    params.push(category);
  }
  if (q) {
    const like = `%${q.toLowerCase()}%`;
    clauses.push(
      `(LOWER(title) LIKE ? OR LOWER(COALESCE(description, '')) LIKE ? ` +
        `OR LOWER(authors_json) LIKE ? OR LOWER(subjects_json) LIKE ? OR LOWER(global_id) LIKE ?)`,
    );
    for (let i = 0; i < 5; i++) params.push(like);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const [countRes, rowsRes] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS cnt FROM brin_datasets ${whereSql}`)
      .bind(...params)
      .first<{ cnt: number }>(),
    env.DB.prepare(
      `SELECT * FROM brin_datasets ${whereSql} ORDER BY published_at DESC, title ASC LIMIT ? OFFSET ?`,
    )
      .bind(...params, limit, offset)
      .all<BrinDatasetRow>(),
  ]);

  const items = (rowsRes.results ?? []).map(formatBrinRow);
  return jsonResponse({
    source: live && q ? "d1_fallback_brin_rin" : "d1_curated_brin_rin",
    live: false,
    query: q || "",
    total: Number(countRes?.cnt ?? items.length),
    limit,
    offset,
    items,
  });
}

export async function handleIndonesiaPublishers(env: Env): Promise<Response> {
  const [pubRes, srcRes] = await Promise.all([
    env.DB.prepare(`SELECT * FROM id_publishers ORDER BY num_datasets DESC, title ASC`).all<PublisherRow>(),
    env.DB.prepare(
      `SELECT id, name, region, api_type, endpoint_url, portal_url, license, status_code, verified_at, notes_id, notes_en
       FROM data_sources
       ORDER BY CASE region WHEN 'ID' THEN 0 ELSE 1 END, id ASC`,
    ).all<Record<string, unknown>>(),
  ]);

  const publishers = (pubRes.results ?? []).map((p) => ({
    org_key: p.org_key,
    title: p.title,
    city: p.city,
    num_datasets: Number(p.num_datasets),
    homepage: p.homepage,
    gbif_url: p.gbif_url,
    datasets: safeJsonParse<Array<Record<string, unknown>>>(p.datasets_json, []),
  }));

  const dataSources = (srcRes.results ?? []).map((src) => ({
    ...src,
    url: src.endpoint_url,
    status: src.status_code,
  }));

  return jsonResponse({
    total_publishers: publishers.length,
    publishers,
    data_sources: dataSources,
  });
}

export async function handleGbifLive(url: URL): Promise<Response> {
  const q = cleanFilter(url.searchParams.get("q"));
  if (!q) {
    return errorResponse(400, "Parameter 'q' wajib diisi untuk pencarian langsung GBIF Indonesia.");
  }
  const limit = parseIntClamp(url.searchParams.get("limit"), 15, 1, 30);

  const upstreamUrl =
    `https://api.gbif.org/v1/occurrence/search?country=ID&q=${encodeURIComponent(q)}&limit=${limit}`;
  const cache = getEdgeCache();
  const cacheKey = new Request(`https://cache.bio.transbulent.id/gbif?u=${encodeURIComponent(upstreamUrl)}`);

  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  const raw = (await fetchJsonWithTimeout(upstreamUrl, 4500)) as {
    count?: number;
    results?: Array<Record<string, unknown>>;
  } | null;

  if (!raw || !Array.isArray(raw.results)) {
    return jsonResponse(
      {
        query: q,
        source: "gbif_unavailable",
        total: 0,
        total_gbif_count: 0,
        items: [],
      },
      200,
      "no-store",
    );
  }

  const items = raw.results.map((rec) => {
    const key = String(rec.key ?? rec.gbifID ?? "");
    const media = Array.isArray(rec.media) ? (rec.media as Array<Record<string, unknown>>) : [];
    const stillImg = media.find(
      (m) => typeof m.identifier === "string" && String(m.identifier).startsWith("http"),
    );
    return {
      gbif_id: key,
      scientific_name: String(rec.scientificName ?? rec.species ?? "Unknown"),
      species: rec.species ? String(rec.species) : null,
      kingdom: rec.kingdom ? String(rec.kingdom) : null,
      decimalLatitude:
        typeof rec.decimalLatitude === "number" ? rec.decimalLatitude : null,
      decimalLongitude:
        typeof rec.decimalLongitude === "number" ? rec.decimalLongitude : null,
      stateProvince: rec.stateProvince ? String(rec.stateProvince) : null,
      eventDate: rec.eventDate ? String(rec.eventDate) : null,
      institutionCode: rec.institutionCode ? String(rec.institutionCode) : null,
      basisOfRecord: rec.basisOfRecord ? String(rec.basisOfRecord) : null,
      occurrence_url: key ? `https://www.gbif.org/occurrence/${key}` : "https://www.gbif.org",
      image_url: stillImg ? String(stillImg.identifier) : null,
    };
  });

  const totalCount = Number(raw.count ?? items.length);
  const resp = jsonResponse(
    {
      query: q,
      source: "live_gbif_api",
      total: totalCount,
      total_gbif_count: totalCount,
      items,
    },
    200,
    "public, max-age=300",
  );

  if (cache) {
    await cache.put(cacheKey, resp.clone());
  }
  return resp;
}
