/**
 * Curated & Live 3D Protein Structure Routes (RCSB PDB + UniProt/AlphaFold DB v6):
 * - GET /api/v1/structures
 * - GET /api/v1/structures/live?q=...
 * - GET /api/v1/structures/:id
 */

import {
  type Env,
  cleanFilter,
  errorResponse,
  jsonResponse,
  parseIntClamp,
  safeJsonParse,
} from "../types.ts";

interface StructureRow {
  id: string;
  species_id: number;
  slug: string;
  source_type: "PDB" | "ALPHAFOLD";
  relation_type: "BARCODE_GENE" | "SPECIES_PROTEIN";
  category: string;
  pdb_id: string | null;
  uniprot_acc: string | null;
  gene_name: string | null;
  protein_name: string;
  organism_name: string;
  method: string | null;
  resolution_angstrom: number | null;
  mean_plddt: number | null;
  length_aa: number;
  sequence_aa?: string | null;
  bcif_url: string;
  cif_url: string;
  pae_image_url: string | null;
  source_url: string;
  uniprot_url: string | null;
  pubmed_doi: string | null;
  domains_json: string;
  summary_id: string;
  summary_en: string;
  is_featured: number;
  sort_order: number;
  verified_at: string;
  common_name_id: string;
  common_name_en: string | null;
  scientific_name: string;
  kingdom: string;
  bioregion: string;
  primary_photo_url: string;
  primary_photo_thumb: string;
  species_gene: string | null;
  accession: string | null;
  accession_url: string | null;
}

interface StructureDomain {
  type: string;
  description: string;
  start: number;
  end: number;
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

async function fetchJsonTimeout(urlStr: string, timeoutMs: number): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(urlStr, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "bio.transbulent.id/3.0 (+https://bio.transbulent.id)",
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

async function resolveLatestAlphaFoldUrls(uniprotAcc: string): Promise<{
  bcifUrl?: string;
  cifUrl?: string;
  paeImageUrl?: string | null;
  globalMetricValue?: number | null;
} | null> {
  const cache = getEdgeCache();
  const cacheKey = new Request(`https://cache.bio.transbulent.id/afdb/${encodeURIComponent(uniprotAcc)}`);
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) {
      try {
        return (await hit.json()) as {
          bcifUrl?: string;
          cifUrl?: string;
          paeImageUrl?: string | null;
          globalMetricValue?: number | null;
        };
      } catch {
        // continue
      }
    }
  }

  const raw = (await fetchJsonTimeout(
    `https://alphafold.ebi.ac.uk/api/prediction/${encodeURIComponent(uniprotAcc)}`,
    2500,
  )) as Array<Record<string, unknown>> | null;
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const pred = raw[0];
  const resolved = {
    bcifUrl: typeof pred.bcifUrl === "string" ? pred.bcifUrl : undefined,
    cifUrl: typeof pred.cifUrl === "string" ? pred.cifUrl : undefined,
    paeImageUrl: typeof pred.paeImageUrl === "string" ? pred.paeImageUrl : null,
    globalMetricValue: typeof pred.globalMetricValue === "number" ? pred.globalMetricValue : null,
  };

  if (cache && resolved.bcifUrl) {
    await cache
      .put(
        cacheKey,
        new Response(JSON.stringify(resolved), {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=86400",
          },
        }),
      )
      .catch(() => {});
  }
  return resolved;
}

function formatStructure(row: StructureRow, includeSequence: boolean) {
  const out: Record<string, unknown> = {
    id: row.id,
    species_id: Number(row.species_id),
    slug: row.slug,
    source_type: row.source_type,
    relation_type: row.relation_type,
    category: row.category,
    pdb_id: row.pdb_id,
    uniprot_acc: row.uniprot_acc,
    gene_name: row.gene_name,
    protein_name: row.protein_name,
    organism_name: row.organism_name,
    method: row.method,
    resolution_angstrom: row.resolution_angstrom !== null ? Number(row.resolution_angstrom) : null,
    mean_plddt: row.mean_plddt !== null ? Number(row.mean_plddt) : null,
    length_aa: Number(row.length_aa),
    bcif_url: row.bcif_url,
    cif_url: row.cif_url,
    pae_image_url: row.pae_image_url,
    source_url: row.source_url,
    uniprot_url: row.uniprot_url,
    pubmed_doi: row.pubmed_doi,
    domains: safeJsonParse<StructureDomain[]>(row.domains_json, []),
    summary_id: row.summary_id,
    summary_en: row.summary_en,
    is_featured: Boolean(row.is_featured),
    sort_order: Number(row.sort_order),
    verified_at: row.verified_at,
    species: {
      slug: row.slug,
      scientific_name: row.scientific_name,
      common_name_id: row.common_name_id,
      common_name_en: row.common_name_en,
      kingdom: row.kingdom,
      bioregion: row.bioregion,
      primary_photo_url: row.primary_photo_url,
      primary_photo_thumb: row.primary_photo_thumb,
      gene: row.species_gene,
      accession: row.accession,
      accession_url: row.accession_url,
    },
  };
  if (includeSequence) {
    out.sequence_aa = row.sequence_aa ?? null;
  }
  return out;
}

export async function handleListStructures(url: URL, env: Env): Promise<Response> {
  const speciesSlug = cleanFilter(url.searchParams.get("species"));
  const sourceType = cleanFilter(url.searchParams.get("source_type"));
  const relationType = cleanFilter(url.searchParams.get("relation_type"));
  const category = cleanFilter(url.searchParams.get("category"));
  const featured = cleanFilter(url.searchParams.get("featured"));
  const q = cleanFilter(url.searchParams.get("q"));
  const limit = parseIntClamp(url.searchParams.get("limit"), 48, 1, 100);
  const offset = parseIntClamp(url.searchParams.get("offset"), 0, 0, 1000);

  const clauses: string[] = [];
  const params: unknown[] = [];

  if (speciesSlug) {
    clauses.push("LOWER(p.slug) = LOWER(?)");
    params.push(speciesSlug);
  }
  if (sourceType) {
    clauses.push("UPPER(p.source_type) = UPPER(?)");
    params.push(sourceType);
  }
  if (relationType) {
    clauses.push("UPPER(p.relation_type) = UPPER(?)");
    params.push(relationType);
  }
  if (category) {
    clauses.push("UPPER(p.category) = UPPER(?)");
    params.push(category);
  }
  if (featured === "1" || featured === "true") {
    clauses.push("p.is_featured = 1");
  }
  if (q) {
    const like = `%${q.toLowerCase()}%`;
    clauses.push(
      "(LOWER(p.protein_name) LIKE ? OR LOWER(p.organism_name) LIKE ? OR LOWER(s.common_name_id) LIKE ? OR LOWER(COALESCE(p.pdb_id, '')) LIKE ? OR LOWER(COALESCE(p.uniprot_acc, '')) LIKE ? OR LOWER(COALESCE(p.gene_name, '')) LIKE ?)",
    );
    params.push(like, like, like, like, like, like);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

  const countRow = await env.DB.prepare(
    `SELECT COUNT(*) AS cnt
     FROM protein_structures p
     JOIN species s ON s.id = p.species_id
     ${whereSql}`,
  )
    .bind(...params)
    .first<{ cnt: number }>();

  const rowsRes = await env.DB.prepare(
    `SELECT p.id, p.species_id, p.slug, p.source_type, p.relation_type, p.category,
            p.pdb_id, p.uniprot_acc, p.gene_name, p.protein_name, p.organism_name,
            p.method, p.resolution_angstrom, p.mean_plddt, p.length_aa,
            p.bcif_url, p.cif_url, p.pae_image_url, p.source_url, p.uniprot_url,
            p.pubmed_doi, p.domains_json, p.summary_id, p.summary_en,
            p.is_featured, p.sort_order, p.verified_at,
            s.common_name_id, s.common_name_en, s.scientific_name, s.kingdom, s.bioregion,
            s.primary_photo_url, s.primary_photo_thumb, s.gene AS species_gene,
            s.accession, s.accession_url
     FROM protein_structures p
     JOIN species s ON s.id = p.species_id
     ${whereSql}
     ORDER BY p.is_featured DESC, p.sort_order ASC, p.id ASC
     LIMIT ? OFFSET ?`,
  )
    .bind(...params, limit, offset)
    .all<StructureRow>();

  return jsonResponse({
    total: Number(countRow?.cnt ?? 0),
    items: (rowsRes.results ?? []).map((r) => formatStructure(r, false)),
  });
}

export async function handleGetStructureDetail(id: string, env: Env): Promise<Response> {
  const row = await env.DB.prepare(
    `SELECT p.*, s.common_name_id, s.common_name_en, s.scientific_name, s.kingdom, s.bioregion,
            s.primary_photo_url, s.primary_photo_thumb, s.gene AS species_gene,
            s.accession, s.accession_url
     FROM protein_structures p
     JOIN species s ON s.id = p.species_id
     WHERE LOWER(p.id) = LOWER(?)
     LIMIT 1`,
  )
    .bind(id.trim())
    .first<StructureRow>();

  if (!row) {
    return errorResponse(404, `Struktur protein '${id}' tidak ditemukan.`);
  }

  let dynamicResolved = false;
  if (row.source_type === "ALPHAFOLD" && row.uniprot_acc) {
    const latest = await resolveLatestAlphaFoldUrls(row.uniprot_acc);
    if (latest?.bcifUrl) {
      row.bcif_url = latest.bcifUrl;
      dynamicResolved = true;
    }
    if (latest?.cifUrl) {
      row.cif_url = latest.cifUrl;
    }
    if (latest?.paeImageUrl !== undefined) {
      row.pae_image_url = latest.paeImageUrl;
    }
    if (latest?.globalMetricValue !== undefined && latest.globalMetricValue !== null) {
      row.mean_plddt = Math.round(latest.globalMetricValue * 100) / 100;
    }
  }

  return jsonResponse({
    ...formatStructure(row, true),
    url_resolution: dynamicResolved ? "live_afdb_edge_cached" : "d1_snapshot",
  });
}

export async function handleStructuresLive(url: URL): Promise<Response> {
  const q = cleanFilter(url.searchParams.get("q"));
  if (!q) {
    return errorResponse(400, "Parameter 'q' wajib diisi (PDB ID, UniProt ID, atau nama protein/spesies).");
  }

  const cache = getEdgeCache();
  const cacheKey = new Request(`https://cache.bio.transbulent.id/struct-live?q=${encodeURIComponent(q.toLowerCase())}`);
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  const trimmed = q.trim();
  const items: Array<Record<string, unknown>> = [];

  // 1. Direct 4-char PDB ID lookup
  if (/^[0-9][a-z0-9]{3}$/i.test(trimmed)) {
    const pdbUp = trimmed.toUpperCase();
    const pdbLo = trimmed.toLowerCase();
    const entry = (await fetchJsonTimeout(
      `https://data.rcsb.org/rest/v1/core/entry/${pdbUp}`,
      3500,
    )) as Record<string, unknown> | null;
    if (entry) {
      const structObj = (entry.struct as Record<string, unknown> | undefined) ?? {};
      const exptl = (Array.isArray(entry.exptl) ? entry.exptl[0] : {}) as Record<string, unknown>;
      const info = (entry.rcsb_entry_info as Record<string, unknown> | undefined) ?? {};
      const resArr = Array.isArray(info.resolution_combined) ? info.resolution_combined : [];
      items.push({
        id: `pdb-${pdbLo}`,
        source_type: "PDB",
        pdb_id: pdbUp,
        uniprot_acc: null,
        protein_name: String(structObj.title ?? `PDB ${pdbUp}`),
        organism_name: "RCSB PDB Live Entry",
        method: exptl.method ? String(exptl.method) : "Experimental",
        resolution_angstrom: resArr.length ? Number(resArr[0]) : null,
        mean_plddt: null,
        bcif_url: `https://models.rcsb.org/v1/${pdbLo}/full?encoding=bcif&copy_all_categories=false`,
        cif_url: `https://files.rcsb.org/download/${pdbUp}.cif`,
        pae_image_url: null,
        source_url: `https://www.rcsb.org/structure/${pdbUp}`,
      });
    }
  }

  // 2. Direct UniProt accession lookup -> AlphaFold DB
  if (/^[A-NR-Z0-9]{6,10}$/i.test(trimmed) && items.length === 0) {
    const up = trimmed.toUpperCase();
    const af = await resolveLatestAlphaFoldUrls(up);
    if (af?.bcifUrl) {
      const uni = (await fetchJsonTimeout(
        `https://rest.uniprot.org/uniprotkb/${up}.json`,
        3000,
      )) as Record<string, unknown> | null;
      const org = ((uni?.organism as Record<string, unknown> | undefined)?.scientificName as string) || "UniProt Entry";
      const desc = uni?.proteinDescription as Record<string, unknown> | undefined;
      const recName = ((desc?.recommendedName as Record<string, unknown> | undefined)?.fullName as Record<string, unknown> | undefined)?.value;
      items.push({
        id: `af-${up.toLowerCase()}`,
        source_type: "ALPHAFOLD",
        pdb_id: null,
        uniprot_acc: up,
        protein_name: typeof recName === "string" ? recName : `AlphaFold ${up}`,
        organism_name: org,
        method: "AlphaFold DB",
        resolution_angstrom: null,
        mean_plddt: af.globalMetricValue ?? null,
        bcif_url: af.bcifUrl,
        cif_url: af.cifUrl ?? af.bcifUrl.replace(".bcif", ".cif"),
        pae_image_url: af.paeImageUrl ?? null,
        source_url: `https://alphafold.ebi.ac.uk/entry/${up}`,
      });
    }
  }

  // 3. Keyword search on UniProt + AlphaFold DB
  if (items.length === 0) {
    const searchUrl =
      `https://rest.uniprot.org/uniprotkb/search?query=${encodeURIComponent(`${trimmed} AND database:alphafolddb`)}&fields=accession,protein_name,organism_name,length&size=8&format=json`;
    const uRes = (await fetchJsonTimeout(searchUrl, 4000)) as { results?: Array<Record<string, unknown>> } | null;
    const hits = uRes?.results ?? [];
    for (const h of hits.slice(0, 6)) {
      const acc = String(h.primaryAccession ?? "");
      if (!acc) continue;
      const af = await resolveLatestAlphaFoldUrls(acc);
      if (!af?.bcifUrl) continue;
      const desc = h.proteinDescription as Record<string, unknown> | undefined;
      const rec = ((desc?.recommendedName as Record<string, unknown> | undefined)?.fullName as Record<string, unknown> | undefined)?.value;
      const subArr = Array.isArray(desc?.submissionNames) ? (desc?.submissionNames as Array<Record<string, unknown>>) : [];
      const sub = (subArr[0]?.fullName as Record<string, unknown> | undefined)?.value;
      const pname = typeof rec === "string" ? rec : typeof sub === "string" ? sub : `UniProt ${acc}`;
      const org = ((h.organism as Record<string, unknown> | undefined)?.scientificName as string) || "Unknown organism";
      items.push({
        id: `af-${acc.toLowerCase()}`,
        source_type: "ALPHAFOLD",
        pdb_id: null,
        uniprot_acc: acc,
        protein_name: pname,
        organism_name: org,
        method: "AlphaFold DB",
        resolution_angstrom: null,
        mean_plddt: af.globalMetricValue ?? null,
        bcif_url: af.bcifUrl,
        cif_url: af.cifUrl ?? af.bcifUrl.replace(".bcif", ".cif"),
        pae_image_url: af.paeImageUrl ?? null,
        source_url: `https://alphafold.ebi.ac.uk/entry/${acc}`,
      });
    }
  }

  const resp = jsonResponse({
    query: trimmed,
    source: "live_rcsb_alphafold",
    total: items.length,
    items,
  });
  if (cache && items.length > 0) {
    await cache
      .put(
        cacheKey,
        new Response(resp.clone().body, {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=300",
          },
        }),
      )
      .catch(() => {});
  }
  return resp;
}
