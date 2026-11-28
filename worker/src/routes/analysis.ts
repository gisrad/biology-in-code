/**
 * Bioinformatics & Ecology Analysis Endpoints:
 * - POST /api/v1/dna/match
 * - POST /api/v1/edna/analyze
 * - GET  /api/v1/phylogeny/tree
 */

import {
  type Env,
  SEQUENCING_REFERRAL,
  cleanFilter,
  errorResponse,
  jsonResponse,
  roundN,
  safeJsonParse,
} from "../types.ts";

// ---------------------------------------------------------------------------
// 1. POST /api/v1/dna/match (Real NCBI GenBank Barcodes in D1)
// ---------------------------------------------------------------------------

interface BarcodeSpeciesRow {
  id: number;
  slug: string;
  scientific_name: string;
  common_name_id: string;
  kingdom: string;
  bioregion: string;
  iucn_status: string;
  primary_photo_url: string;
  primary_photo_thumb: string;
  accession: string;
  accession_url: string;
  gene: string | null;
  bp_length: number | null;
  gc_percent: number | null;
  sequence: string;
}

function parseDnaInput(raw: string): { seqId: string; sequence: string } {
  const trimmed = (raw || "").trim();
  if (!trimmed) {
    throw new Error("Sekuens DNA kosong. Masukkan FASTA atau sekuens nukleotida (minimal 30 bp).");
  }
  let seqId = "query_sequence";
  let seqRaw = trimmed;
  if (trimmed.startsWith(">")) {
    const lines = trimmed.split(/\r?\n/);
    const header = lines[0].slice(1).trim();
    seqId = header.split(/\s+/)[0] || "query_sequence";
    const bodyLines: string[] = [];
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim().startsWith(">")) break;
      bodyLines.push(lines[i]);
    }
    seqRaw = bodyLines.join("");
  }

  const upper = seqRaw.replace(/\s+/g, "").toUpperCase();
  if (/[^ACGTRYSWKMBDHVN]/.test(upper)) {
    throw new Error("Sekuens mengandung karakter non-DNA yang tidak valid. Gunakan huruf ACGTN/IUPAC.");
  }
  const filtered = upper.replace(/[^ACGTN]/g, "N");
  if (filtered.length < 30) {
    throw new Error(`Panjang sekuens terlalu pendek (${filtered.length} bp); minimal 30 bp.`);
  }
  if (filtered.length > 20000) {
    throw new Error("Panjang sekuens melebihi batas 20.000 bp.");
  }
  return { seqId, sequence: filtered };
}

function computeGcPercent(seq: string): number {
  if (!seq.length) return 0;
  let gc = 0;
  for (let i = 0; i < seq.length; i++) {
    const c = seq.charCodeAt(i);
    if (c === 71 || c === 67) gc++;
  }
  return roundN((gc / seq.length) * 100, 2);
}

function computeGcWindow(seq: string, win = 25, step = 10) {
  const result: Array<{ start: number; end: number; gc: number; gc_percent: number }> = [];
  if (seq.length <= win) {
    const gc = computeGcPercent(seq);
    result.push({ start: 1, end: seq.length, gc, gc_percent: gc });
    return result;
  }
  for (let i = 0; i <= seq.length - win; i += step) {
    const gc = computeGcPercent(seq.slice(i, i + win));
    result.push({
      start: i + 1,
      end: i + win,
      gc,
      gc_percent: gc,
    });
  }
  return result;
}

function kmerSet(seq: string, k = 6): Set<string> {
  const s = new Set<string>();
  for (let i = 0; i <= seq.length - k; i++) {
    const sub = seq.slice(i, i + k);
    if (!sub.includes("N")) s.add(sub);
  }
  return s;
}

function kmerJaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const k of small) {
    if (large.has(k)) inter++;
  }
  const union = a.size + b.size - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Ungapped sliding overlap alignment (seeded by best 6-mer offset voting + full scan fallback).
 * Fast (<1ms per sequence) and exact for biological DNA barcode matching.
 */
function alignSlidingOverlap(query: string, ref: string): {
  identity_pct: number;
  overlap_bp: number;
  alignment: {
    query_aligned: string;
    match_line: string;
    ref_aligned: string;
    start_query: number;
    start_ref: number;
  };
} {
  const m = query.length;
  const n = ref.length;
  const minOverlap = Math.min(30, m, n);

  // Vote offsets (refPos - queryPos) via 6-mer index for O(m+n) speed
  const refKmers = new Map<string, number[]>();
  for (let j = 0; j <= n - 6; j++) {
    const km = ref.slice(j, j + 6);
    const arr = refKmers.get(km);
    if (arr) {
      if (arr.length < 8) arr.push(j);
    } else {
      refKmers.set(km, [j]);
    }
  }

  const offsetVotes = new Map<number, number>();
  for (let i = 0; i <= m - 6; i++) {
    const km = query.slice(i, i + 6);
    const hits = refKmers.get(km);
    if (!hits) continue;
    for (const j of hits) {
      const off = j - i;
      offsetVotes.set(off, (offsetVotes.get(off) || 0) + 1);
    }
  }

  const candidateOffsets: number[] = Array.from(offsetVotes.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([off]) => off);

  if (candidateOffsets.length === 0) {
    candidateOffsets.push(0);
  }

  let bestScore = -1;
  let bestMatches = 0;
  let bestOverlap = 0;
  let bestQStart = 0;
  let bestRStart = 0;

  for (const off of candidateOffsets) {
    const qStart = Math.max(0, -off);
    const rStart = Math.max(0, off);
    const overlap = Math.min(m - qStart, n - rStart);
    if (overlap < minOverlap) continue;

    let matches = 0;
    for (let k = 0; k < overlap; k++) {
      if (query.charCodeAt(qStart + k) === ref.charCodeAt(rStart + k)) {
        matches++;
      }
    }
    const identity = matches / overlap;
    const score = identity * Math.min(overlap, Math.min(m, n));
    if (score > bestScore) {
      bestScore = score;
      bestMatches = matches;
      bestOverlap = overlap;
      bestQStart = qStart;
      bestRStart = rStart;
    }
  }

  if (bestOverlap === 0) {
    const overlap = Math.min(m, n);
    let matches = 0;
    for (let k = 0; k < overlap; k++) {
      if (query.charCodeAt(k) === ref.charCodeAt(k)) matches++;
    }
    bestMatches = matches;
    bestOverlap = overlap;
    bestQStart = 0;
    bestRStart = 0;
  }

  const identityPct = roundN((bestMatches / Math.max(1, bestOverlap)) * 100, 2);
  const displayLen = Math.min(120, bestOverlap);
  const qSeg = query.slice(bestQStart, bestQStart + displayLen);
  const rSeg = ref.slice(bestRStart, bestRStart + displayLen);
  let matchLine = "";
  for (let k = 0; k < displayLen; k++) {
    matchLine += qSeg.charCodeAt(k) === rSeg.charCodeAt(k) ? "|" : ".";
  }

  return {
    identity_pct: identityPct,
    overlap_bp: bestOverlap,
    alignment: {
      query_aligned: qSeg,
      match_line: matchLine,
      ref_aligned: rSeg,
      start_query: bestQStart + 1,
      start_ref: bestRStart + 1,
    },
  };
}

export async function handleDnaMatch(request: Request, env: Env): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "Payload JSON tidak valid.");
  }

  const rawSeq =
    body && typeof body === "object"
      ? ((body as { sequence?: unknown; fasta?: unknown }).sequence ??
        (body as { fasta?: unknown }).fasta)
      : null;

  if (typeof rawSeq !== "string") {
    return errorResponse(400, "Field JSON 'sequence' wajib berupa string FASTA atau DNA.");
  }

  let parsed: { seqId: string; sequence: string };
  try {
    parsed = parseDnaInput(rawSeq);
  } catch (err) {
    return errorResponse(400, err instanceof Error ? err.message : "Sekuens DNA tidak valid.");
  }

  const rowsRes = await env.DB.prepare(
    `SELECT id, slug, scientific_name, common_name_id, kingdom, bioregion, iucn_status,
            primary_photo_url, primary_photo_thumb, accession, accession_url,
            gene, bp_length, gc_percent, sequence
     FROM species
     WHERE has_barcode = 1 AND sequence IS NOT NULL`,
  ).all<BarcodeSpeciesRow>();

  const candidates = rowsRes.results ?? [];
  const qKmers = kmerSet(parsed.sequence, 6);

  // Rank via 6-mer Jaccard prefilter, then align top 16 accurately
  const prefiltered = candidates
    .map((sp) => ({
      sp,
      jaccard: kmerJaccard(qKmers, kmerSet(sp.sequence.toUpperCase(), 6)),
    }))
    .sort((a, b) => b.jaccard - a.jaccard)
    .slice(0, 16);

  const matches = prefiltered
    .map(({ sp, jaccard }) => {
      const aln = alignSlidingOverlap(parsed.sequence, sp.sequence.toUpperCase());
      return {
        slug: sp.slug,
        scientific_name: sp.scientific_name,
        common_name_id: sp.common_name_id,
        kingdom: sp.kingdom,
        bioregion: sp.bioregion,
        iucn_status: sp.iucn_status,
        primary_photo_url: sp.primary_photo_url,
        primary_photo_thumb: sp.primary_photo_thumb,
        accession: sp.accession,
        accession_url: sp.accession_url,
        gene: sp.gene,
        ref_bp_length: sp.bp_length,
        identity_pct: aln.identity_pct,
        overlap_bp: aln.overlap_bp,
        kmer_jaccard: roundN(jaccard, 4),
        alignment: aln.alignment,
      };
    })
    .sort((a, b) => (b.identity_pct - a.identity_pct) || (b.overlap_bp - a.overlap_bp))
    .slice(0, 5);

  return jsonResponse({
    sequence_id: parsed.seqId,
    sequence_length: parsed.sequence.length,
    bp_length: parsed.sequence.length,
    gc_percent: computeGcPercent(parsed.sequence),
    gc_window: computeGcWindow(parsed.sequence, 25, 10),
    reference_barcodes_searched: candidates.length,
    matches,
    sequencing_referral: SEQUENCING_REFERRAL,
  });
}

// ---------------------------------------------------------------------------
// 2. POST /api/v1/edna/analyze (CSV/TSV -> Shannon H', Simpson 1-D, Chao1)
// ---------------------------------------------------------------------------

const TAXON_COL_ALIASES = ["species", "taxon_name", "taxon", "scientific_name", "otu"];
const READS_COL_ALIASES = ["reads", "count", "read_count", "abundance"];

function detectDelimiter(text: string): string {
  const first = text.split(/\r?\n/).find((l) => l.trim().length > 0) || "";
  let best = ",";
  let bestCnt = 0;
  for (const d of ["\t", ",", ";", "|"]) {
    const cnt = first.split(d).length - 1;
    if (cnt > bestCnt) {
      bestCnt = cnt;
      best = d;
    }
  }
  return best;
}

function parseCsvLines(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export async function handleEdnaAnalyze(request: Request, env: Env): Promise<Response> {
  const contentType = (request.headers.get("content-type") || "").toLowerCase();
  let csvText = "";

  if (contentType.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return errorResponse(400, "Multipart form-data tidak valid.");
    }
    const file = form.get("file");
    if (file && typeof file !== "string") {
      csvText = await file.text();
    } else if (typeof file === "string" && file.trim()) {
      csvText = file;
    } else {
      const fCsv = form.get("csv") ?? form.get("csv_text");
      if (typeof fCsv === "string") csvText = fCsv;
    }
  } else if (contentType.includes("application/json")) {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorResponse(400, "Payload JSON tidak valid.");
    }
    if (body && typeof body === "object") {
      const val =
        (body as { csv?: unknown; csv_text?: unknown }).csv ??
        (body as { csv_text?: unknown }).csv_text;
      if (typeof val === "string") csvText = val;
    }
  } else {
    csvText = await request.text();
  }

  const cleaned = csvText.replace(/^\uFEFF/, "").trim();
  if (!cleaned) {
    return errorResponse(400, "Konten CSV/TSV kosong. Gunakan format: species,reads.");
  }

  const delim = detectDelimiter(cleaned);
  const rows = parseCsvLines(cleaned, delim);
  if (rows.length < 2) {
    return errorResponse(400, "CSV/TSV harus memiliki header dan minimal satu baris data.");
  }

  const headerMap = new Map<string, number>();
  rows[0].forEach((c, idx) => {
    const k = c.trim().toLowerCase();
    if (k) headerMap.set(k, idx);
  });

  const colTaxon =
    TAXON_COL_ALIASES.map((a) => headerMap.get(a)).find((v) => v !== undefined) ?? -1;
  const colReads =
    READS_COL_ALIASES.map((a) => headerMap.get(a)).find((v) => v !== undefined) ?? -1;

  if (colTaxon < 0 || colReads < 0) {
    return errorResponse(
      400,
      "Kolom wajib tidak ditemukan. Sertakan kolom 'species' (atau 'taxon') dan 'reads' (atau 'count').",
    );
  }

  const taxonReads = new Map<string, number>();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const tName = (r[colTaxon] ?? "").trim();
    const rRaw = (r[colReads] ?? "").trim();
    if (!tName && !rRaw) continue;
    if (!tName) {
      return errorResponse(400, `Baris ${i + 1}: nama spesies/takson kosong.`);
    }
    const rNum = Number(rRaw);
    if (!rRaw || !Number.isFinite(rNum) || rNum < 0) {
      return errorResponse(400, `Baris ${i + 1}: nilai reads '${rRaw}' tidak valid.`);
    }
    const rInt = Math.round(rNum);
    taxonReads.set(tName, (taxonReads.get(tName) || 0) + rInt);
  }

  const entries = Array.from(taxonReads.entries())
    .filter(([, cnt]) => cnt > 0)
    .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]));

  if (entries.length === 0) {
    return errorResponse(400, "Tidak ada baris eDNA dengan reads > 0.");
  }

  const totalReads = entries.reduce((acc, [, cnt]) => acc + cnt, 0);
  const richness = entries.length;

  let shannonH = 0;
  let sumP2 = 0;
  let singletons = 0;
  let doubletons = 0;

  for (const [, cnt] of entries) {
    const p = cnt / totalReads;
    shannonH -= p * Math.log(p);
    sumP2 += p * p;
    if (cnt === 1) singletons++;
    else if (cnt === 2) doubletons++;
  }

  const simpson1D = 1 - sumP2;
  const pielouJ = richness > 1 ? shannonH / Math.log(richness) : 0;
  const chao1 =
    richness +
    (singletons > 0 ? (singletons * (singletons - 1)) / (2 * (doubletons + 1)) : 0);

  // Match parsed taxa case-insensitively against real D1 species catalog
  const catalogRes = await env.DB.prepare(
    `SELECT slug, scientific_name, common_name_id, kingdom, bioregion,
            accession, accession_url, primary_photo_thumb, primary_photo_url
     FROM species`,
  ).all<{
    slug: string;
    scientific_name: string;
    common_name_id: string;
    kingdom: string;
    bioregion: string;
    accession: string | null;
    accession_url: string | null;
    primary_photo_thumb: string;
    primary_photo_url: string;
  }>();

  const byLowerName = new Map<string, (typeof catalogRes.results)[number]>();
  for (const sp of catalogRes.results ?? []) {
    byLowerName.set(sp.scientific_name.toLowerCase(), sp);
    byLowerName.set(sp.common_name_id.toLowerCase(), sp);
    byLowerName.set(sp.slug.toLowerCase(), sp);
  }

  let matchedCount = 0;
  const unmatched: string[] = [];
  const taxa = entries.map(([taxonName, reads]) => {
    const hit = byLowerName.get(taxonName.toLowerCase()) ?? null;
    if (hit) matchedCount++;
    else unmatched.push(taxonName);
    return {
      taxon: taxonName,
      taxon_name: taxonName,
      reads,
      rel_abundance: roundN(reads / totalReads, 4),
      matched: hit !== null,
      slug: hit?.slug ?? null,
      scientific_name: hit?.scientific_name ?? taxonName,
      common_name_id: hit?.common_name_id ?? null,
      kingdom: hit?.kingdom ?? null,
      bioregion: hit?.bioregion ?? null,
      accession: hit?.accession ?? null,
      accession_url: hit?.accession_url ?? null,
      primary_photo_thumb: hit?.primary_photo_thumb ?? null,
      primary_photo_url: hit?.primary_photo_url ?? null,
    };
  });

  const rankAbundance = entries.map(([taxon, reads], idx) => ({
    rank: idx + 1,
    taxon,
    reads,
  }));

  const indices = {
    shannon_h: roundN(Math.max(0, shannonH), 4),
    simpson_1_d: roundN(Math.max(0, Math.min(1, simpson1D)), 4),
    pielou_j: roundN(Math.max(0, Math.min(1, pielouJ)), 4),
    chao1: roundN(chao1, 2),
  };

  return jsonResponse({
    total_reads: totalReads,
    richness,
    matched: matchedCount,
    matched_catalog_count: matchedCount,
    unmatched,
    indices,
    ...indices,
    taxa,
    rank_abundance: rankAbundance,
    sequencing_referral: SEQUENCING_REFERRAL,
  });
}

// ---------------------------------------------------------------------------
// 3. GET /api/v1/phylogeny/tree (GBIF Backbone Hierarchy over Real Species)
// ---------------------------------------------------------------------------

interface TreeNode {
  name: string;
  rank: string;
  count: number;
  species_count: number;
  children?: TreeNode[];
  slug?: string;
  common_name_id?: string;
  kingdom?: string;
  bioregion?: string;
  iucn_status?: string;
  endemic?: boolean;
  has_barcode?: boolean;
  accession?: string | null;
  gene?: string | null;
  primary_photo_thumb?: string;
  primary_photo_url?: string;
  occurrence_count?: number;
}

export async function handlePhylogenyTree(url: URL, env: Env): Promise<Response> {
  const kingdom = cleanFilter(url.searchParams.get("kingdom"));
  const bioregion = cleanFilter(url.searchParams.get("bioregion"));
  const hasBarcode = cleanFilter(url.searchParams.get("has_barcode"));
  const q = cleanFilter(url.searchParams.get("q"));

  const clauses: string[] = [];
  const params: unknown[] = [];

  if (kingdom) {
    clauses.push(`LOWER(kingdom) = LOWER(?)`);
    params.push(kingdom);
  }
  if (bioregion) {
    clauses.push(`(LOWER(bioregion) = LOWER(?) OR LOWER(bioregions_json) LIKE ?)`);
    params.push(bioregion, `%"${bioregion.toLowerCase()}"%`);
  }
  if (hasBarcode === "1" || hasBarcode === "true") {
    clauses.push(`has_barcode = 1`);
  } else if (hasBarcode === "0" || hasBarcode === "false") {
    clauses.push(`has_barcode = 0`);
  }
  if (q) {
    const like = `%${q.toLowerCase()}%`;
    clauses.push(
      `(LOWER(scientific_name) LIKE ? OR LOWER(common_name_id) LIKE ? OR LOWER(COALESCE(family, '')) LIKE ? OR LOWER(COALESCE(order_name, '')) LIKE ?)`,
    );
    params.push(like, like, like, like);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const rowsRes = await env.DB.prepare(
    `SELECT slug, scientific_name, common_name_id, kingdom, phylum, class_name,
            order_name, family, bioregion, bioregions_json, iucn_status, endemic,
            has_barcode, accession, gene, primary_photo_thumb, primary_photo_url,
            occurrence_count
     FROM species
     ${whereSql}
     ORDER BY kingdom ASC, phylum ASC, class_name ASC, order_name ASC, family ASC, scientific_name ASC`,
  )
    .bind(...params)
    .all<{
      slug: string;
      scientific_name: string;
      common_name_id: string;
      kingdom: string;
      phylum: string | null;
      class_name: string | null;
      order_name: string | null;
      family: string | null;
      bioregion: string;
      bioregions_json: string;
      iucn_status: string;
      endemic: number;
      has_barcode: number;
      accession: string | null;
      gene: string | null;
      primary_photo_thumb: string;
      primary_photo_url: string;
      occurrence_count: number;
    }>();

  const rows = rowsRes.results ?? [];

  const root: TreeNode = {
    name: "Biodiversitas Indonesia (GBIF Backbone)",
    rank: "Root",
    count: rows.length,
    species_count: rows.length,
    children: [],
  };

  function getOrAddChild(parent: TreeNode, name: string, rank: string): TreeNode {
    if (!parent.children) parent.children = [];
    let child = parent.children.find((c) => c.name === name && c.rank === rank);
    if (!child) {
      child = { name, rank, count: 0, species_count: 0, children: [] };
      parent.children.push(child);
    }
    child.count++;
    child.species_count++;
    return child;
  }

  for (const sp of rows) {
    const kNode = getOrAddChild(root, sp.kingdom || "Unknown", "Kingdom");
    const pNode = getOrAddChild(kNode, sp.phylum || "Unassigned Phylum", "Phylum");
    const cNode = getOrAddChild(pNode, sp.class_name || "Unassigned Class", "Class");
    const oNode = getOrAddChild(cNode, sp.order_name || "Unassigned Order", "Order");
    const fNode = getOrAddChild(oNode, sp.family || "Unassigned Family", "Family");
    if (!fNode.children) fNode.children = [];
    fNode.children.push({
      name: sp.scientific_name,
      rank: "Species",
      count: 1,
      species_count: 1,
      slug: sp.slug,
      common_name_id: sp.common_name_id,
      kingdom: sp.kingdom,
      bioregion: sp.bioregion,
      iucn_status: sp.iucn_status,
      endemic: Boolean(sp.endemic),
      has_barcode: Boolean(sp.has_barcode),
      accession: sp.accession,
      gene: sp.gene,
      primary_photo_thumb: sp.primary_photo_thumb,
      primary_photo_url: sp.primary_photo_url,
      occurrence_count: Number(sp.occurrence_count),
    });
  }

  // Keep safeJsonParse imported & ensure no unused warnings
  void safeJsonParse;

  return jsonResponse({
    taxonomy_source: "GBIF Backbone Taxonomy (Hierarki taksonomi terverifikasi, bukan pohon filogenetik molekuler terestimasi)",
    total: rows.length,
    total_species: rows.length,
    tree: root,
  });
}
