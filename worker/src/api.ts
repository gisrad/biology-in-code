/**
 * Edge API implementation for bio.transbulent.id — 100% schema & math parity
 * with FastAPI/DuckDB backend (`docs/API_CONTRACT.md`).
 */

import rawBundle from "./data/edge_bundle.json" with { type: "json" };

export interface ApiEnv {
  APP_VERSION?: string;
}

interface PlantTraits {
  root_depth_cm: number | null;
  wood_density_g_cm3: number | null;
  sla_cm2_g: number | null;
}

interface TaxonRecord {
  taxon_id: string;
  gbif_taxon_key: number;
  scientific_name: string;
  vernacular_name: string;
  kingdom: string;
  family: string;
  iucn_status: string;
  endemic_id: boolean;
  realms: string[];
  elevation_min_m: number;
  elevation_max_m: number;
  marker_gene: string;
  accession_id: string;
  bold_bin: string;
  reference_sequence: string;
  ecological_notes_id: string;
  traits: PlantTraits | null;
}

// Tuple types matching data-pipeline/export_edge_bundle.py
type DarkspotTuple = [
  string, // 0: h3_index
  number, // 1: center_lat
  number, // 2: center_lon
  number, // 3: realm_idx
  number, // 4: region_idx
  number, // 5: observation_count
  number, // 6: species_richness
  number, // 7: mean_elevation_m
  number, // 8: elev_std_m
  number, // 9: env_heterogeneity
  number, // 10: darkspot_score
  number, // 11: tier_idx
  number, // 12: is_synthetic (0 | 1)
  number, // 13: top_species_idx (-1 if null)
];

type OccurrenceTuple = [
  number,        // 0: occ_num
  number,        // 1: taxon_idx
  number,        // 2: realm_idx
  number,        // 3: province_idx
  number,        // 4: island_idx
  number,        // 5: lat
  number,        // 6: lon
  number,        // 7: elevation_m
  number,        // 8: year
  number,        // 9: basis_idx
  number,        // 10: r4_idx
  number,        // 11: r5_idx
  number,        // 12: r6_idx
  number,        // 13: env_heterogeneity
  number | null, // 14: root_depth_cm
  number | null, // 15: wood_density_g_cm3
  number | null, // 16: sla_cm2_g
];

interface EdgeBundle {
  schema_version: string;
  provenance: string;
  taxa: TaxonRecord[];
  occurrences: {
    id_prefix: string;
    id_pad: number;
    columns: string[];
    lookups: {
      realms: string[];
      provinces: string[];
      islands: string[];
      basis_of_record: string[];
    };
    rows: OccurrenceTuple[];
  };
  darkspot: {
    columns: string[];
    lookups: {
      realms: string[];
      regions: string[];
      tiers: string[];
    };
    r4: DarkspotTuple[];
    r5: DarkspotTuple[];
    r6: DarkspotTuple[];
  };
  biogeography: {
    type: "FeatureCollection";
    features: Array<Record<string, unknown>>;
  };
  edna_sample_csv: string;
}

const bundle = rawBundle as unknown as EdgeBundle;

const REALM_ORDER = ["Sunda", "Wallacea", "Sahul"] as const;
const REALM_LABELS: Record<string, string> = {
  Sunda: "Paparan Sunda (Sumatra, Jawa, Kalimantan, Bali)",
  Wallacea: "Wallacea (Sulawesi, Nusa Tenggara, Maluku)",
  Sahul: "Paparan Sahul (Papua, Kepulauan Aru, Raja Ampat)",
};

const ELEVATION_BINS: ReadonlyArray<readonly [string, number, number]> = [
  ["0–250 m", 0, 250],
  ["250–500 m", 250, 500],
  ["500–1000 m", 500, 1000],
  ["1000–2000 m", 1000, 2000],
  ["2000+ m", 2000, 5000],
];

const DARKSPOT_FORMULA = "D_i = (1 - ln(N_i + 1) / ln(N_max + 1)) * H_env_i";
const BETA_FORMULA_NOTE =
  "Whittaker β_W = (γ / ᾱ) - 1 = 1 - 2a / (S1 + S2); Jaccard J = a / (S1 + S2 - a)";

const VALID_IUPAC_DNA = /^[ACGTRYSWKMBDHVN]+$/;
const MIN_SEQ_LENGTH = 20;
const MAX_SEQ_LENGTH = 20000;

const MARKER_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ["rbcL", /\brbcl\b/i],
  ["matK", /\bmatk\b/i],
  ["COI", /\b(coi|cox1|co1)\b/i],
  ["ITS", /\b(its|its1|its2)\b/i],
  ["16S", /\b16s\b/i],
];

// Pre-indexed lookups for O(1) edge access
const taxaById = new Map<string, { idx: number; taxon: TaxonRecord }>();
bundle.taxa.forEach((taxon, idx) => {
  taxaById.set(taxon.taxon_id, { idx, taxon });
});

const occCountByTaxonIdx = new Int32Array(bundle.taxa.length);
for (const row of bundle.occurrences.rows) {
  occCountByTaxonIdx[row[1]]++;
}

const totalDbBp = bundle.taxa.reduce(
  (acc, t) => acc + (t.reference_sequence ? t.reference_sequence.length : 0),
  0,
);

// Lightweight in-memory TTL cache for live GBIF queries (per isolate)
const gbifCache = new Map<string, { expiresAt: number; value: number | null }>();
const GBIF_TTL_MS = 300_000;
const GBIF_TIMEOUT_MS = 4_000;

function roundN(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": status === 200 ? "public, max-age=60" : "no-store",
    },
  });
}

function errorResponse(status: number, detail: string): Response {
  return new Response(JSON.stringify({ detail }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function normalizeOptionalFilter(value: string | null): string | null {
  if (value === null) return null;
  const cleaned = value.trim();
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  if (lower === "all" || lower === "semua" || lower === "*") return null;
  return cleaned;
}

function parseOptionalInt(
  raw: string | null,
  name: string,
  minVal: number,
  maxVal: number,
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (raw === null || raw.trim() === "") return { ok: true, value: null };
  if (!/^-?\d+$/.test(raw.trim())) {
    return { ok: false, error: `Parameter '${name}' harus berupa bilangan bulat.` };
  }
  const n = Number.parseInt(raw.trim(), 10);
  if (n < minVal || n > maxVal) {
    return {
      ok: false,
      error: `Parameter '${name}' harus berada di rentang ${minVal}..${maxVal}.`,
    };
  }
  return { ok: true, value: n };
}

function parseBoolParam(raw: string | null, defaultVal: boolean): boolean {
  if (raw === null || raw.trim() === "") return defaultVal;
  const lower = raw.trim().toLowerCase();
  if (lower === "false" || lower === "0" || lower === "no") return false;
  if (lower === "true" || lower === "1" || lower === "yes") return true;
  return defaultVal;
}

function computeDarkspotScore(
  nI: number,
  nMax: number,
  envHeterogeneity: number,
): number {
  if (nMax <= 0) return roundN(Math.max(0, Math.min(1, envHeterogeneity)), 4);
  const denom = Math.log(nMax + 1);
  if (denom <= 0) return 0;
  const samplingGap = Math.max(0, 1 - Math.log(Math.max(0, nI) + 1) / denom);
  return roundN(samplingGap * Math.max(0, Math.min(1, envHeterogeneity)), 4);
}

function classifyPriorityTier(score: number): string {
  if (score >= 0.65) return "Critical";
  if (score >= 0.45) return "High";
  if (score >= 0.25) return "Moderate";
  return "Surveyed";
}

function computeWhittakerAndJaccard(
  taxaA: Set<string>,
  taxaB: Set<string>,
): { whittaker_beta: number; jaccard_similarity: number; shared_taxa: number } {
  const s1 = taxaA.size;
  const s2 = taxaB.size;
  let shared = 0;
  for (const t of taxaA) {
    if (taxaB.has(t)) shared++;
  }
  const union = s1 + s2 - shared;
  if (s1 + s2 === 0 || union === 0) {
    return { whittaker_beta: 0, jaccard_similarity: 0, shared_taxa: 0 };
  }
  const whittakerBeta = 1 - (2 * shared) / (s1 + s2);
  const jaccard = shared / union;
  return {
    whittaker_beta: roundN(whittakerBeta, 3),
    jaccard_similarity: roundN(jaccard, 3),
    shared_taxa: shared,
  };
}

function buildCitations(taxon: TaxonRecord): { apa7: string; bibtex: string } {
  const url = `https://bio.transbulent.id/explorer?taxon=${taxon.taxon_id}`;
  const apa7 =
    `Transbulent Indonesia Biodiversity Atlas. (2026). ` +
    `Curated occurrence baseline and illustrative barcode profile for ${taxon.scientific_name} (${taxon.vernacular_name}) ` +
    `[GBIF TaxonKey: ${taxon.gbif_taxon_key}; ${taxon.marker_gene} placeholder: ${taxon.accession_id}; ${taxon.bold_bin}] [Dataset]. ` +
    `bio.transbulent.id. ${url}`;

  const bibKey = taxon.taxon_id.toLowerCase().replace(/[^a-z0-9_]/g, "_");
  const bibtex =
    `@misc{transbulent_${bibKey}_2026,\n` +
    `  author       = {Transbulent Indonesia Biodiversity Atlas},\n` +
    `  title        = {{${taxon.scientific_name}} (${taxon.vernacular_name}) --- Indonesian Biogeography and Illustrative Barcode Dataset},\n` +
    `  year         = {2026},\n` +
    `  howpublished = {\\url{${url}}},\n` +
    `  note         = {GBIF TaxonKey: ${taxon.gbif_taxon_key}; Marker: ${taxon.marker_gene}; Illustrative placeholder: ${taxon.accession_id}; ${taxon.bold_bin}}\n` +
    `}`;
  return { apa7, bibtex };
}

function formatOccId(occNum: number): string {
  return `${bundle.occurrences.id_prefix}${String(occNum).padStart(bundle.occurrences.id_pad, "0")}`;
}

function darkspotTupleToCell(t: DarkspotTuple) {
  const topSpIdx = t[13];
  return {
    h3_index: t[0],
    center_lat: t[1],
    center_lon: t[2],
    realm: bundle.darkspot.lookups.realms[t[3]],
    region_label: bundle.darkspot.lookups.regions[t[4]],
    observation_count: t[5],
    species_richness: t[6],
    mean_elevation_m: t[7],
    env_heterogeneity: t[9],
    darkspot_score: t[10],
    priority_tier: bundle.darkspot.lookups.tiers[t[11]],
    is_synthetic: t[12] === 1,
    top_species: topSpIdx >= 0 ? bundle.taxa[topSpIdx].scientific_name : null,
  };
}

function getDarkspotArray(res: number): DarkspotTuple[] {
  if (res === 4) return bundle.darkspot.r4;
  if (res === 5) return bundle.darkspot.r5;
  return bundle.darkspot.r6;
}

function buildTaxonGeoJson(taxonIdx: number, limit = 500) {
  const taxon = bundle.taxa[taxonIdx];
  const r5Cells = bundle.darkspot.r5;
  const realmsLut = bundle.occurrences.lookups.realms;
  const provLut = bundle.occurrences.lookups.provinces;
  const islLut = bundle.occurrences.lookups.islands;
  const basisLut = bundle.occurrences.lookups.basis_of_record;

  const matched: OccurrenceTuple[] = [];
  for (const row of bundle.occurrences.rows) {
    if (row[1] === taxonIdx) matched.push(row);
  }
  matched.sort((a, b) => (b[8] - a[8]) || (a[0] - b[0]));

  const features = matched.slice(0, limit).map((row) => {
    const occId = formatOccId(row[0]);
    return {
      type: "Feature",
      id: occId,
      geometry: {
        type: "Point",
        coordinates: [row[6], row[5]],
      },
      properties: {
        occurrence_id: occId,
        taxon_id: taxon.taxon_id,
        scientific_name: taxon.scientific_name,
        vernacular_name: taxon.vernacular_name,
        kingdom: taxon.kingdom,
        family: taxon.family,
        iucn_status: taxon.iucn_status,
        endemic_id: taxon.endemic_id,
        realm: realmsLut[row[2]],
        province: provLut[row[3]],
        island: islLut[row[4]],
        elevation_m: row[7],
        year: row[8],
        basis_of_record: basisLut[row[9]],
        marker_gene: taxon.marker_gene,
        accession_id: taxon.accession_id,
        bold_bin: taxon.bold_bin,
        h3_r5: r5Cells[row[11]][0],
      },
    };
  });

  return { type: "FeatureCollection" as const, features };
}

async function fetchLiveGbifCount(
  query: string | null,
  taxonKey: number | null,
): Promise<number | null> {
  const key = `${(query || "").toLowerCase()}|${taxonKey ?? ""}`;
  const now = Date.now();
  const cached = gbifCache.get(key);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }

  const sp = new URLSearchParams({ country: "ID", limit: "0" });
  if (taxonKey !== null) {
    sp.set("taxonKey", String(taxonKey));
  } else if (query && query.trim()) {
    sp.set("q", query.trim());
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GBIF_TIMEOUT_MS);

  try {
    const resp = await fetch(`https://api.gbif.org/v1/occurrence/search?${sp.toString()}`, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "bio.transbulent.id/1.0 (+https://bio.transbulent.id)",
      },
    });
    if (!resp.ok) {
      gbifCache.set(key, { expiresAt: now + 60_000, value: null });
      return null;
    }
    const data = (await resp.json()) as { count?: unknown };
    const result = typeof data.count === "number" ? Math.trunc(data.count) : null;
    gbifCache.set(key, { expiresAt: now + GBIF_TTL_MS, value: result });
    return result;
  } catch {
    gbifCache.set(key, { expiresAt: now + 30_000, value: null });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// 1. Smith-Waterman Local Alignment (Affine Gap +2 / -1 / open -3 / extend -1)
// ---------------------------------------------------------------------------

function parseAndValidateFasta(fastaText: string): {
  seqId: string;
  headerDesc: string;
  cleanSeq: string;
} {
  if (!fastaText || !fastaText.trim()) {
    throw new Error("Input FASTA kosong. Masukkan sekuens DNA dalam format FASTA.");
  }

  const stripped = fastaText.trim();
  let seqId = "query_sequence";
  let headerDesc = "";
  let rawSeq = "";

  if (stripped.startsWith(">")) {
    const lines = stripped.split(/\r?\n/);
    const headerLine = lines[0].slice(1).trim();
    const parts = headerLine.split(/\s+/).filter(Boolean);
    seqId = parts[0] || "query_sequence";
    headerDesc = headerLine;

    const seqLines: string[] = [];
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim().startsWith(">")) break;
      seqLines.push(lines[i]);
    }
    rawSeq = seqLines.join("");
  } else {
    rawSeq = stripped;
  }

  const cleanSeq = rawSeq.replace(/\s+/g, "").toUpperCase();
  if (!cleanSeq) {
    throw new Error("Sekuens FASTA kosong setelah header.");
  }
  if (!VALID_IUPAC_DNA.test(cleanSeq)) {
    const bad = Array.from(new Set(cleanSeq.replace(/[ACGTRYSWKMBDHVN]/g, "").split(""))).slice(0, 8);
    throw new Error(
      `Sekuens mengandung karakter non-IUPAC DNA yang tidak valid: ${bad.join(", ")}`,
    );
  }
  if (cleanSeq.length < MIN_SEQ_LENGTH) {
    throw new Error(
      `Panjang sekuens terlalu pendek (${cleanSeq.length} bp); minimal ${MIN_SEQ_LENGTH} bp.`,
    );
  }
  if (cleanSeq.length > MAX_SEQ_LENGTH) {
    throw new Error(`Panjang sekuens melebihi batas (${MAX_SEQ_LENGTH} bp).`);
  }

  return { seqId, headerDesc, cleanSeq };
}

function calculateGcContent(seq: string): number {
  if (!seq) return 0;
  let gc = 0;
  for (let i = 0; i < seq.length; i++) {
    const ch = seq.charCodeAt(i);
    if (ch === 71 || ch === 67) gc++; // 'G' or 'C'
  }
  return roundN((gc / seq.length) * 100, 2);
}

function inferMarkerFromHeader(headerText: string): string | null {
  if (!headerText) return null;
  for (const [marker, pattern] of MARKER_PATTERNS) {
    if (pattern.test(headerText)) return marker;
  }
  return null;
}

/**
 * Local Smith-Waterman with Gotoh affine gap penalties:
 * match = +2, mismatch = -1, gap_open = -3, gap_extend = -1
 * Matches Biopython PairwiseAligner in backend/app/services/sequence_matcher.py.
 */
function scoreLocalAlignment(
  querySeq: string,
  refSeq: string,
): { identityPct: number; bitScore: number; eValue: number } {
  const m = querySeq.length;
  const n = refSeq.length;
  if (m === 0 || n === 0) {
    return { identityPct: 0, bitScore: 0, eValue: 10 };
  }

  const MATCH = 2;
  const MISMATCH = -1;
  const GAP_OPEN = -3;
  const GAP_EXTEND = -1;
  const NEG_INF = -1_000_000;

  const cols = n + 1;
  const size = (m + 1) * cols;
  const H = new Int32Array(size);
  const E = new Int32Array(size); // gap in query (left)
  const F = new Int32Array(size); // gap in ref (up)
  const trace = new Uint8Array(size); // 0=stop, 1=diag, 2=up(F), 3=left(E)

  for (let i = 0; i < size; i++) {
    E[i] = NEG_INF;
    F[i] = NEG_INF;
  }

  let bestScore = 0;
  let bestI = 0;
  let bestJ = 0;

  for (let i = 1; i <= m; i++) {
    const qCh = querySeq.charCodeAt(i - 1);
    const rowOff = i * cols;
    const prevRowOff = (i - 1) * cols;

    for (let j = 1; j <= n; j++) {
      const idx = rowOff + j;
      const diag = H[prevRowOff + (j - 1)] + (qCh === refSeq.charCodeAt(j - 1) ? MATCH : MISMATCH);

      const eOpen = H[rowOff + (j - 1)] + GAP_OPEN;
      const eExt = E[rowOff + (j - 1)] + GAP_EXTEND;
      const eVal = eOpen >= eExt ? eOpen : eExt;
      E[idx] = eVal;

      const fOpen = H[prevRowOff + j] + GAP_OPEN;
      const fExt = F[prevRowOff + j] + GAP_EXTEND;
      const fVal = fOpen >= fExt ? fOpen : fExt;
      F[idx] = fVal;

      let hVal = 0;
      let dir = 0;
      if (diag > hVal) {
        hVal = diag;
        dir = 1;
      }
      if (fVal > hVal) {
        hVal = fVal;
        dir = 2;
      }
      if (eVal > hVal) {
        hVal = eVal;
        dir = 3;
      }

      H[idx] = hVal;
      trace[idx] = dir;

      if (hVal > bestScore) {
        bestScore = hVal;
        bestI = i;
        bestJ = j;
      }
    }
  }

  if (bestScore <= 0) {
    return { identityPct: 0, bitScore: 0, eValue: 10 };
  }

  // Traceback to count exact matches in optimal local alignment
  let exactMatches = 0;
  let ci = bestI;
  let cj = bestJ;
  while (ci > 0 && cj > 0) {
    const idx = ci * cols + cj;
    const dir = trace[idx];
    if (dir === 0 || H[idx] <= 0) break;
    if (dir === 1) {
      if (querySeq.charCodeAt(ci - 1) === refSeq.charCodeAt(cj - 1)) {
        exactMatches++;
      }
      ci--;
      cj--;
    } else if (dir === 2) {
      ci--;
    } else {
      cj--;
    }
  }

  const denom = Math.max(1, Math.min(m, n));
  const identityPct = roundN(Math.min(100, (exactMatches / denom) * 100), 2);

  // Karlin-Altschul BLAST-like bit score & E-value (+2/-1 DNA matrix)
  const lam = 0.625;
  const kParam = 0.41;
  const bitScore = Math.max(0, (lam * bestScore - Math.log(kParam)) / Math.LN2);
  const searchSpace = Math.max(1, m * Math.max(totalDbBp, n));
  let eVal = bitScore > 600 ? 1e-180 : searchSpace * Math.pow(2, -bitScore);
  eVal = Math.max(1e-180, Math.min(10.0, eVal));
  const eValRounded = Number(eVal.toExponential(2));

  return {
    identityPct,
    bitScore: roundN(bitScore, 1),
    eValue: eValRounded,
  };
}

// ---------------------------------------------------------------------------
// 2. eDNA CSV/TSV Parser & Ecological Diversity Engine
// ---------------------------------------------------------------------------

const STATION_ID_ALIASES = ["station_id", "station", "site_id", "sample_id"];
const TAXON_ALIASES = ["taxon_name", "taxon", "species", "scientific_name", "otu"];
const READS_ALIASES = ["reads", "read_count", "count", "abundance"];

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) || "";
  const candidates = ["\t", ",", ";", "|"];
  let bestDelim = ",";
  let bestCount = 0;
  for (const d of candidates) {
    let count = 0;
    let inQuotes = false;
    for (let i = 0; i < firstLine.length; i++) {
      const ch = firstLine[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (!inQuotes && ch === d) count++;
    }
    if (count > bestCount) {
      bestCount = count;
      bestDelim = d;
    }
  }
  return bestDelim;
}

function parseDelimitedRows(text: string, delimiter: string): string[][] {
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

function computeAlphaDiversity(counts: number[]): {
  richness: number;
  shannon_h: number;
  simpson_1_d: number;
  pielou_j: number;
} {
  const positive = counts.filter((c) => c > 0);
  const richness = positive.length;
  const total = positive.reduce((a, b) => a + b, 0);
  if (richness === 0 || total <= 0) {
    return { richness: 0, shannon_h: 0, simpson_1_d: 0, pielou_j: 0 };
  }

  let shannonH = 0;
  let sumP2 = 0;
  for (const c of positive) {
    const p = c / total;
    if (p > 0) {
      shannonH -= p * Math.log(p);
      sumP2 += p * p;
    }
  }
  const simpson1D = 1 - sumP2;
  const pielouJ = richness <= 1 ? 0 : shannonH / Math.log(richness);

  return {
    richness,
    shannon_h: roundN(Math.max(0, shannonH), 4),
    simpson_1_d: roundN(Math.max(0, Math.min(1, simpson1D)), 4),
    pielou_j: roundN(Math.max(0, Math.min(1, pielouJ)), 4),
  };
}

function computeBrayCurtisPair(
  vecA: Map<string, number>,
  vecB: Map<string, number>,
): number {
  let totalA = 0;
  for (const v of vecA.values()) totalA += v;
  let totalB = 0;
  for (const v of vecB.values()) totalB += v;
  const denom = totalA + totalB;
  if (denom <= 0) return 0;

  let sharedMin = 0;
  for (const [taxon, countA] of vecA.entries()) {
    const countB = vecB.get(taxon) || 0;
    if (countB > 0) {
      sharedMin += countA < countB ? countA : countB;
    }
  }
  const bc = 1 - (2 * sharedMin) / denom;
  return roundN(Math.max(0, Math.min(1, bc)), 4);
}

function profileEdnaCsv(csvText: string) {
  if (!csvText || !csvText.trim()) {
    throw new Error("Konten CSV/TSV kosong.");
  }

  const cleaned = csvText.replace(/^\uFEFF/, "").trim();
  const delimiter = detectDelimiter(cleaned);
  const rows = parseDelimitedRows(cleaned, delimiter);
  if (rows.length < 2) {
    throw new Error("Header atau baris data CSV/TSV tidak ditemukan.");
  }

  const headerIndex = new Map<string, number>();
  rows[0].forEach((col, i) => {
    const norm = col.trim().toLowerCase();
    if (norm) headerIndex.set(norm, i);
  });

  const findCol = (aliases: string[]): number => {
    for (const a of aliases) {
      const idx = headerIndex.get(a);
      if (idx !== undefined) return idx;
    }
    return -1;
  };

  const colStation = findCol(STATION_ID_ALIASES);
  const colTaxon = findCol(TAXON_ALIASES);
  const colReads = findCol(READS_ALIASES);

  const missing: string[] = [];
  if (colStation < 0) missing.push("station_id");
  if (colTaxon < 0) missing.push("taxon_name");
  if (colReads < 0) missing.push("reads");
  if (missing.length > 0) {
    throw new Error(
      `Kolom wajib tidak ditemukan pada CSV/TSV: ${missing.join(", ")}. Format wajib: station_id, taxon_name, reads.`,
    );
  }

  const colStationName = headerIndex.get("station_name") ?? -1;
  const colLat = headerIndex.get("lat") ?? headerIndex.get("latitude") ?? -1;
  const colLon = headerIndex.get("lon") ?? headerIndex.get("longitude") ?? -1;
  const colHabitat = headerIndex.get("habitat") ?? -1;

  interface StationMeta {
    station_id: string;
    station_name: string;
    lat: number;
    lon: number;
    habitat: string;
  }

  const stationMeta = new Map<string, StationMeta>();
  const stationOrder: string[] = [];
  const stationTaxa = new Map<string, Map<string, number>>();
  const overallTaxa = new Map<string, number>();
  let validRows = 0;

  for (let rIdx = 1; rIdx < rows.length; rIdx++) {
    const r = rows[rIdx];
    const rawSid = (r[colStation] ?? "").trim();
    const rawTaxon = (r[colTaxon] ?? "").trim();
    const rawReads = (r[colReads] ?? "").trim();

    if (!rawSid && !rawTaxon && !rawReads) continue;
    if (!rawSid || !rawTaxon) {
      throw new Error(
        `Baris ${rIdx + 1} tidak lengkap: station_id atau taxon_name kosong.`,
      );
    }

    const readsFloat = Number(rawReads);
    if (!rawReads || !Number.isFinite(readsFloat)) {
      throw new Error(
        `Baris ${rIdx + 1}: nilai reads '${rawReads}' bukan angka valid.`,
      );
    }
    const readsInt = Math.round(readsFloat);
    if (readsInt < 0) {
      throw new Error(
        `Baris ${rIdx + 1}: nilai reads tidak boleh negatif (${readsInt}).`,
      );
    }

    if (!stationMeta.has(rawSid)) {
      stationOrder.push(rawSid);
      const sName =
        (colStationName >= 0 ? (r[colStationName] ?? "").trim() : "") || rawSid;
      const habitat =
        (colHabitat >= 0 ? (r[colHabitat] ?? "").trim() : "") || "Tidak diketahui";
      const latRaw = colLat >= 0 ? Number((r[colLat] ?? "").trim()) : 0;
      const lonRaw = colLon >= 0 ? Number((r[colLon] ?? "").trim()) : 0;
      stationMeta.set(rawSid, {
        station_id: rawSid,
        station_name: sName,
        lat: Number.isFinite(latRaw) ? roundN(latRaw, 5) : 0,
        lon: Number.isFinite(lonRaw) ? roundN(lonRaw, 5) : 0,
        habitat,
      });
      stationTaxa.set(rawSid, new Map<string, number>());
    }

    const stMap = stationTaxa.get(rawSid)!;
    stMap.set(rawTaxon, (stMap.get(rawTaxon) || 0) + readsInt);
    overallTaxa.set(rawTaxon, (overallTaxa.get(rawTaxon) || 0) + readsInt);
    validRows++;
  }

  if (validRows === 0 || stationOrder.length === 0) {
    throw new Error("Tidak ada baris data eDNA valid yang dapat dianalisis.");
  }

  let totalReadsAll = 0;
  const stationsOut = stationOrder.map((sid) => {
    const meta = stationMeta.get(sid)!;
    const tMap = stationTaxa.get(sid)!;
    let stTotal = 0;
    for (const cnt of tMap.values()) stTotal += cnt;
    totalReadsAll += stTotal;

    const alpha = computeAlphaDiversity(Array.from(tMap.values()));
    const sortedComp = Array.from(tMap.entries()).sort(
      (a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]),
    );
    const dominantTaxon = sortedComp.length > 0 ? sortedComp[0][0] : "-";
    const composition = sortedComp
      .filter(([, cnt]) => cnt > 0)
      .map(([taxon, reads]) => ({
        taxon,
        reads,
        rel_abundance: stTotal > 0 ? roundN(reads / stTotal, 4) : 0,
      }));

    return {
      station_id: meta.station_id,
      station_name: meta.station_name,
      lat: meta.lat,
      lon: meta.lon,
      habitat: meta.habitat,
      total_reads: stTotal,
      richness: alpha.richness,
      shannon_h: alpha.shannon_h,
      simpson_1_d: alpha.simpson_1_d,
      pielou_j: alpha.pielou_j,
      dominant_taxon: dominantTaxon,
      composition,
    };
  });

  const matrix = stationOrder.map((sidA) =>
    stationOrder.map((sidB) =>
      sidA === sidB
        ? 0
        : computeBrayCurtisPair(stationTaxa.get(sidA)!, stationTaxa.get(sidB)!),
    ),
  );

  const topTaxaOverall = Array.from(overallTaxa.entries())
    .filter(([, cnt]) => cnt > 0)
    .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
    .map(([taxon, total_reads]) => ({ taxon, total_reads }));

  return {
    station_count: stationOrder.length,
    total_reads: totalReadsAll,
    unique_taxa: topTaxaOverall.length,
    stations: stationsOut,
    bray_curtis: {
      station_ids: stationOrder,
      matrix,
    },
    top_taxa_overall: topTaxaOverall,
  };
}

// ---------------------------------------------------------------------------
// 3. Endpoint Handlers
// ---------------------------------------------------------------------------

function handleHealth(env: ApiEnv): Response {
  return jsonResponse({
    status: "ok",
    duckdb_ready: true,
    total_occurrences: bundle.occurrences.rows.length,
    total_taxa: bundle.taxa.length,
    h3_cells_r5: bundle.darkspot.r5.length,
    provenance: "curated_geoparquet",
    version: env.APP_VERSION || "1.0.0",
  });
}

async function handleTaxonSearch(url: URL): Promise<Response> {
  const qClean = normalizeOptionalFilter(url.searchParams.get("q"));
  const realmClean = normalizeOptionalFilter(url.searchParams.get("realm"));
  const iucnClean = normalizeOptionalFilter(url.searchParams.get("iucn"));
  const includeLiveGbif = parseBoolParam(url.searchParams.get("include_live_gbif"), true);

  const minElevP = parseOptionalInt(url.searchParams.get("min_elev"), "min_elev", 0, 5000);
  if (!minElevP.ok) return errorResponse(422, minElevP.error);
  const maxElevP = parseOptionalInt(url.searchParams.get("max_elev"), "max_elev", 0, 5000);
  if (!maxElevP.ok) return errorResponse(422, maxElevP.error);
  const yearFromP = parseOptionalInt(url.searchParams.get("year_from"), "year_from", 1800, 2100);
  if (!yearFromP.ok) return errorResponse(422, yearFromP.error);
  const yearToP = parseOptionalInt(url.searchParams.get("year_to"), "year_to", 1800, 2100);
  if (!yearToP.ok) return errorResponse(422, yearToP.error);

  const qLower = qClean ? qClean.toLowerCase() : null;
  const realmLower = realmClean ? realmClean.toLowerCase() : null;
  const iucnSet = iucnClean
    ? new Set(iucnClean.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean))
    : null;

  // Pre-filter eligible taxa by text query & IUCN
  const eligibleTaxonIdx = new Set<number>();
  bundle.taxa.forEach((t, idx) => {
    if (iucnSet && !iucnSet.has(t.iucn_status.toUpperCase())) return;
    if (qLower) {
      const hay =
        `${t.scientific_name} ${t.vernacular_name} ${t.family} ${t.taxon_id} ` +
        `${t.kingdom} ${t.marker_gene} ${t.accession_id} ${t.bold_bin}`;
      if (!hay.toLowerCase().includes(qLower)) return;
    }
    eligibleTaxonIdx.add(idx);
  });

  const realmsLut = bundle.occurrences.lookups.realms;
  const counts = new Map<number, number>();

  for (const row of bundle.occurrences.rows) {
    const tIdx = row[1];
    if (!eligibleTaxonIdx.has(tIdx)) continue;
    if (realmLower && realmsLut[row[2]].toLowerCase() !== realmLower) continue;
    if (minElevP.value !== null && row[7] < minElevP.value) continue;
    if (maxElevP.value !== null && row[7] > maxElevP.value) continue;
    if (yearFromP.value !== null && row[8] < yearFromP.value) continue;
    if (yearToP.value !== null && row[8] > yearToP.value) continue;
    counts.set(tIdx, (counts.get(tIdx) || 0) + 1);
  }

  let totalOccurrences = 0;
  const items = Array.from(counts.entries()).map(([tIdx, occCount]) => {
    const t = bundle.taxa[tIdx];
    totalOccurrences += occCount;
    return {
      taxon_id: t.taxon_id,
      gbif_taxon_key: t.gbif_taxon_key,
      scientific_name: t.scientific_name,
      vernacular_name: t.vernacular_name,
      kingdom: t.kingdom,
      family: t.family,
      iucn_status: t.iucn_status,
      endemic_id: t.endemic_id,
      realms: t.realms,
      marker_gene: t.marker_gene,
      accession_id: t.accession_id,
      bold_bin: t.bold_bin,
      occurrence_count: occCount,
      elevation_min_m: t.elevation_min_m,
      elevation_max_m: t.elevation_max_m,
    };
  });

  items.sort(
    (a, b) => (b.occurrence_count - a.occurrence_count) || a.scientific_name.localeCompare(b.scientific_name),
  );

  let liveCount = 0;
  let provenance = "curated_geoparquet";
  if (includeLiveGbif) {
    const taxonKey = items.length === 1 ? items[0].gbif_taxon_key : null;
    const fetched = await fetchLiveGbifCount(qClean, taxonKey);
    if (fetched !== null) {
      liveCount = fetched;
      provenance = "hybrid_live_curated";
    }
  }

  return jsonResponse({
    query: qClean || "",
    total_taxa: items.length,
    total_occurrences: totalOccurrences,
    provenance,
    live_gbif_count: liveCount,
    items,
  });
}

function handleTaxonDetail(taxonId: string): Response {
  const entry = taxaById.get(taxonId);
  if (!entry) {
    return errorResponse(
      404,
      `Taxon '${taxonId}' tidak ditemukan pada atlas biodiversitas Indonesia.`,
    );
  }

  const { idx: taxonIdx, taxon } = entry;
  const realmsLut = bundle.occurrences.lookups.realms;
  const realmSet = new Set<string>();
  const binCounts = [0, 0, 0, 0, 0];
  let occCount = 0;

  for (const row of bundle.occurrences.rows) {
    if (row[1] !== taxonIdx) continue;
    occCount++;
    realmSet.add(realmsLut[row[2]]);
    const elev = row[7];
    if (elev < 250) binCounts[0]++;
    else if (elev < 500) binCounts[1]++;
    else if (elev < 1000) binCounts[2]++;
    else if (elev < 2000) binCounts[3]++;
    else binCounts[4]++;
  }

  const realmsPresent =
    realmSet.size > 0
      ? Array.from(realmSet).sort((a, b) => {
          const ia = REALM_ORDER.indexOf(a as (typeof REALM_ORDER)[number]);
          const ib = REALM_ORDER.indexOf(b as (typeof REALM_ORDER)[number]);
          return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        })
      : [...taxon.realms];

  const elevationHistogram = ELEVATION_BINS.map(([bin_label, min_m, max_m], i) => ({
    bin_label,
    min_m,
    max_m,
    count: binCounts[i],
  }));

  return jsonResponse({
    taxon: {
      taxon_id: taxon.taxon_id,
      gbif_taxon_key: taxon.gbif_taxon_key,
      scientific_name: taxon.scientific_name,
      vernacular_name: taxon.vernacular_name,
      kingdom: taxon.kingdom,
      family: taxon.family,
      iucn_status: taxon.iucn_status,
      endemic_id: taxon.endemic_id,
      realms: taxon.realms,
      marker_gene: taxon.marker_gene,
      accession_id: taxon.accession_id,
      bold_bin: taxon.bold_bin,
      reference_sequence: taxon.reference_sequence,
      ecological_notes_id: taxon.ecological_notes_id,
      elevation_min_m: taxon.elevation_min_m,
      elevation_max_m: taxon.elevation_max_m,
    },
    occurrence_count: occCount,
    realms_present: realmsPresent,
    elevation_histogram: elevationHistogram,
    traits: taxon.traits,
    citations: buildCitations(taxon),
    geojson: buildTaxonGeoJson(taxonIdx),
    provenance: "curated_geoparquet",
  });
}

async function handleSequenceMatch(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(422, "Payload JSON tidak valid.");
  }

  if (
    !body ||
    typeof body !== "object" ||
    typeof (body as { fasta?: unknown }).fasta !== "string"
  ) {
    return errorResponse(422, "Field JSON 'fasta' wajib berupa string.");
  }

  const fastaInput = (body as { fasta: string }).fasta;
  const includeLiveLookup = Boolean(
    (body as { include_live_lookup?: unknown }).include_live_lookup,
  );

  let parsed: { seqId: string; headerDesc: string; cleanSeq: string };
  try {
    parsed = parseAndValidateFasta(fastaInput);
  } catch (err) {
    return errorResponse(422, err instanceof Error ? err.message : "FASTA tidak valid.");
  }

  const gcPct = calculateGcContent(parsed.cleanSeq);
  const inferredMarker = inferMarkerFromHeader(`${parsed.seqId} ${parsed.headerDesc}`);

  const scoredHits = bundle.taxa.map((taxon, idx) => {
    const refSeq = taxon.reference_sequence.trim().toUpperCase();
    const score = scoreLocalAlignment(parsed.cleanSeq, refSeq);
    return {
      _taxonIdx: idx,
      taxon_id: taxon.taxon_id,
      scientific_name: taxon.scientific_name,
      vernacular_name: taxon.vernacular_name,
      identity_pct: score.identityPct,
      e_value: score.eValue,
      bit_score: score.bitScore,
      marker_gene: taxon.marker_gene,
      accession_id: taxon.accession_id,
      bold_bin: taxon.bold_bin,
      iucn_status: taxon.iucn_status,
      realm: taxon.realms[0] || "Sunda",
      occurrence_count: occCountByTaxonIdx[idx],
    };
  });

  scoredHits.sort(
    (a, b) =>
      (b.identity_pct - a.identity_pct) ||
      (b.bit_score - a.bit_score) ||
      (a.e_value - b.e_value),
  );

  const top5 = scoredHits.slice(0, 5);
  const detectedMarker = inferredMarker || (top5[0]?.marker_gene ?? "rbcL");

  let provenance = "curated_barcode_library";
  if (includeLiveLookup && top5.length > 0) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3_000);
    try {
      const resp = await fetch(
        `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=nuccore&id=${encodeURIComponent(top5[0].accession_id)}&retmode=json`,
        { signal: controller.signal },
      );
      if (resp.ok) provenance = "hybrid_live_barcode";
    } catch {
      // graceful fallback
    } finally {
      clearTimeout(timer);
    }
  }

  const topGeoJson =
    top5.length > 0
      ? buildTaxonGeoJson(top5[0]._taxonIdx)
      : { type: "FeatureCollection" as const, features: [] };

  const matches = top5.map(({ _taxonIdx: _unused, ...hit }) => hit);

  return jsonResponse({
    valid: true,
    sequence_id: parsed.seqId,
    sequence_length: parsed.cleanSeq.length,
    gc_content_pct: gcPct,
    detected_marker: detectedMarker,
    provenance,
    matches,
    top_taxon_geojson: topGeoJson,
  });
}

function handleH3Grid(url: URL): Response {
  const resP = parseOptionalInt(url.searchParams.get("res") ?? "5", "res", 4, 6);
  if (!resP.ok || resP.value === null) {
    return errorResponse(422, resP.ok ? "Resolusi H3 harus 4, 5, atau 6." : resP.error);
  }
  const res = resP.value;

  const taxonClean = normalizeOptionalFilter(url.searchParams.get("taxon_id"));
  const realmClean = normalizeOptionalFilter(url.searchParams.get("realm"));
  const iucnClean = normalizeOptionalFilter(url.searchParams.get("iucn"));

  const minElevP = parseOptionalInt(url.searchParams.get("min_elev"), "min_elev", 0, 5000);
  if (!minElevP.ok) return errorResponse(422, minElevP.error);
  const maxElevP = parseOptionalInt(url.searchParams.get("max_elev"), "max_elev", 0, 5000);
  if (!maxElevP.ok) return errorResponse(422, maxElevP.error);
  const yearFromP = parseOptionalInt(url.searchParams.get("year_from"), "year_from", 1800, 2100);
  if (!yearFromP.ok) return errorResponse(422, yearFromP.error);
  const yearToP = parseOptionalInt(url.searchParams.get("year_to"), "year_to", 1800, 2100);
  if (!yearToP.ok) return errorResponse(422, yearToP.error);

  const hasOccurrenceFilter =
    taxonClean !== null ||
    iucnClean !== null ||
    minElevP.value !== null ||
    maxElevP.value !== null ||
    yearFromP.value !== null ||
    yearToP.value !== null;

  const darkspotArr = getDarkspotArray(res);
  const realmLower = realmClean ? realmClean.toLowerCase() : null;

  if (!hasOccurrenceFilter) {
    const cells = [];
    let totalObs = 0;
    let maxObs = 0;

    for (const tuple of darkspotArr) {
      const cell = darkspotTupleToCell(tuple);
      if (realmLower && cell.realm.toLowerCase() !== realmLower) continue;
      if (!cell.is_synthetic) totalObs += cell.observation_count;
      if (cell.observation_count > maxObs) maxObs = cell.observation_count;
      cells.push(cell);
    }

    cells.sort(
      (a, b) => (b.observation_count - a.observation_count) || (b.darkspot_score - a.darkspot_score),
    );

    return jsonResponse({
      resolution: res,
      total_cells: cells.length,
      total_observations: totalObs,
      max_observations: maxObs,
      provenance: "curated_geoparquet",
      cells,
    });
  }

  // Dynamic H3 aggregation over filtered occurrences
  const resColIdx = res === 4 ? 10 : res === 5 ? 11 : 12;
  const realmsLut = bundle.occurrences.lookups.realms;
  const provLut = bundle.occurrences.lookups.provinces;
  const iucnSet = iucnClean
    ? new Set(iucnClean.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean))
    : null;
  const targetTaxonIdx = taxonClean ? (taxaById.get(taxonClean)?.idx ?? -999) : null;

  interface CellAgg {
    cellIdx: number;
    realm: string;
    regionLabel: string;
    obsCount: number;
    elevSum: number;
    hetSum: number;
    speciesCounts: Map<number, number>;
  }

  const aggMap = new Map<number, CellAgg>();

  for (const row of bundle.occurrences.rows) {
    const tIdx = row[1];
    if (targetTaxonIdx !== null && tIdx !== targetTaxonIdx) continue;
    if (iucnSet && !iucnSet.has(bundle.taxa[tIdx].iucn_status.toUpperCase())) continue;
    const rowRealm = realmsLut[row[2]];
    if (realmLower && rowRealm.toLowerCase() !== realmLower) continue;
    if (minElevP.value !== null && row[7] < minElevP.value) continue;
    if (maxElevP.value !== null && row[7] > maxElevP.value) continue;
    if (yearFromP.value !== null && row[8] < yearFromP.value) continue;
    if (yearToP.value !== null && row[8] > yearToP.value) continue;

    const cIdx = row[resColIdx] as number;
    let agg = aggMap.get(cIdx);
    if (!agg) {
      agg = {
        cellIdx: cIdx,
        realm: rowRealm,
        regionLabel: provLut[row[3]],
        obsCount: 0,
        elevSum: 0,
        hetSum: 0,
        speciesCounts: new Map<number, number>(),
      };
      aggMap.set(cIdx, agg);
    }
    agg.obsCount++;
    agg.elevSum += row[7];
    agg.hetSum += row[13];
    agg.speciesCounts.set(tIdx, (agg.speciesCounts.get(tIdx) || 0) + 1);
  }

  let maxObs = 0;
  let totalObs = 0;
  for (const agg of aggMap.values()) {
    totalObs += agg.obsCount;
    if (agg.obsCount > maxObs) maxObs = agg.obsCount;
  }

  const cells = Array.from(aggMap.values()).map((agg) => {
    const refTuple = darkspotArr[agg.cellIdx];
    const meanElev = roundN(agg.elevSum / agg.obsCount, 1);
    const meanHet = roundN(agg.hetSum / agg.obsCount, 4);
    const dScore = computeDarkspotScore(agg.obsCount, maxObs, meanHet);

    let topSpName: string | null = null;
    let topSpCount = -1;
    for (const [spIdx, cnt] of agg.speciesCounts.entries()) {
      const sci = bundle.taxa[spIdx].scientific_name;
      if (cnt > topSpCount || (cnt === topSpCount && topSpName !== null && sci < topSpName)) {
        topSpCount = cnt;
        topSpName = sci;
      }
    }

    return {
      h3_index: refTuple[0],
      center_lat: refTuple[1],
      center_lon: refTuple[2],
      realm: agg.realm,
      region_label: agg.regionLabel,
      observation_count: agg.obsCount,
      species_richness: agg.speciesCounts.size,
      mean_elevation_m: meanElev,
      env_heterogeneity: meanHet,
      darkspot_score: dScore,
      priority_tier: classifyPriorityTier(dScore),
      is_synthetic: false,
      top_species: topSpName,
    };
  });

  cells.sort(
    (a, b) => (b.observation_count - a.observation_count) || a.h3_index.localeCompare(b.h3_index),
  );

  return jsonResponse({
    resolution: res,
    total_cells: cells.length,
    total_observations: totalObs,
    max_observations: maxObs,
    provenance: "curated_geoparquet",
    cells,
  });
}

function handleBiogeography(): Response {
  const realmsLut = bundle.occurrences.lookups.realms;
  const occCountByRealm = new Map<string, number>();
  const taxaSets = new Map<string, Set<string>>();
  const endemicSets = new Map<string, Set<string>>();

  for (const r of REALM_ORDER) {
    occCountByRealm.set(r, 0);
    taxaSets.set(r, new Set<string>());
    endemicSets.set(r, new Set<string>());
  }

  for (const row of bundle.occurrences.rows) {
    const realm = realmsLut[row[2]];
    const taxon = bundle.taxa[row[1]];
    occCountByRealm.set(realm, (occCountByRealm.get(realm) || 0) + 1);
    taxaSets.get(realm)?.add(taxon.taxon_id);
    if (taxon.endemic_id) endemicSets.get(realm)?.add(taxon.taxon_id);
  }

  const darkSumByRealm = new Map<string, number>();
  const darkCntByRealm = new Map<string, number>();
  for (const tuple of bundle.darkspot.r5) {
    const realm = bundle.darkspot.lookups.realms[tuple[3]];
    darkSumByRealm.set(realm, (darkSumByRealm.get(realm) || 0) + tuple[10]);
    darkCntByRealm.set(realm, (darkCntByRealm.get(realm) || 0) + 1);
  }

  const realms = REALM_ORDER.map((name) => {
    const dSum = darkSumByRealm.get(name) || 0;
    const dCnt = darkCntByRealm.get(name) || 0;
    return {
      name,
      area_label: REALM_LABELS[name] || name,
      taxon_count: taxaSets.get(name)?.size || 0,
      endemic_count: endemicSets.get(name)?.size || 0,
      occurrence_count: occCountByRealm.get(name) || 0,
      mean_darkspot: dCnt > 0 ? roundN(dSum / dCnt, 3) : 0,
    };
  });

  const pairs: ReadonlyArray<readonly [string, string]> = [
    ["Sunda", "Wallacea"],
    ["Wallacea", "Sahul"],
    ["Sunda", "Sahul"],
  ];

  const matrix = pairs.map(([left, right]) => {
    const metrics = computeWhittakerAndJaccard(
      taxaSets.get(left) || new Set<string>(),
      taxaSets.get(right) || new Set<string>(),
    );
    return {
      pair: `${left} ↔ ${right}`,
      ...metrics,
    };
  });

  return jsonResponse({
    geojson: bundle.biogeography,
    realms,
    beta_diversity: {
      formula_note: BETA_FORMULA_NOTE,
      matrix,
    },
  });
}

function handleDarkspotScore(url: URL): Response {
  const resP = parseOptionalInt(url.searchParams.get("res") ?? "5", "res", 4, 6);
  if (!resP.ok || resP.value === null) {
    return errorResponse(422, resP.ok ? "Resolusi H3 harus 4, 5, atau 6." : resP.error);
  }
  const limitP = parseOptionalInt(url.searchParams.get("limit") ?? "20", "limit", 1, 200);
  if (!limitP.ok || limitP.value === null) {
    return errorResponse(422, limitP.ok ? "Parameter 'limit' tidak valid." : limitP.error);
  }

  const res = resP.value;
  const limit = limitP.value;
  const realmClean = normalizeOptionalFilter(url.searchParams.get("realm"));
  const realmLower = realmClean ? realmClean.toLowerCase() : null;
  const darkspotArr = getDarkspotArray(res);

  let nMax = 0;
  let criticalCount = 0;
  let highCount = 0;
  const cells = [];

  for (const tuple of darkspotArr) {
    if (tuple[5] > nMax) nMax = tuple[5];
    const cell = darkspotTupleToCell(tuple);
    if (realmLower && cell.realm.toLowerCase() !== realmLower) continue;
    if (cell.priority_tier === "Critical") criticalCount++;
    else if (cell.priority_tier === "High") highCount++;
    cells.push(cell);
  }

  cells.sort(
    (a, b) => (b.darkspot_score - a.darkspot_score) || (b.env_heterogeneity - a.env_heterogeneity),
  );

  return jsonResponse({
    resolution: res,
    formula: DARKSPOT_FORMULA,
    n_max: nMax,
    total_cells: cells.length,
    critical_count: criticalCount,
    high_count: highCount,
    cells,
    top_priorities: cells.slice(0, limit),
  });
}

function handleEdnaSample(): Response {
  return jsonResponse({
    filename: "sample_edna_bompon_progo.csv",
    csv_text: bundle.edna_sample_csv,
    description:
      "Dataset sampel eDNA metabarcoding 8 stasiun sepanjang Sub-DAS Bompon " +
      "hingga Sungai Progo (Jawa Tengah & DIY) untuk profil indeks Shannon (H'), " +
      "Simpson (1-D), kemerataan Pielou (J'), dan disimilaritas Bray-Curtis.",
  });
}

async function handleEdnaProfile(request: Request): Promise<Response> {
  const contentType = (request.headers.get("content-type") || "").toLowerCase();
  let csvText = "";

  if (contentType.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return errorResponse(422, "Multipart form-data tidak valid.");
    }
    const uploaded = form.get("file");
    if (uploaded && typeof uploaded !== "string") {
      csvText = await uploaded.text();
    } else if (typeof uploaded === "string" && uploaded.trim()) {
      csvText = uploaded;
    } else {
      const formCsv = form.get("csv_text");
      if (typeof formCsv === "string") {
        csvText = formCsv;
      } else {
        return errorResponse(
          422,
          "Multipart upload harus menyertakan field 'file' atau 'csv_text'.",
        );
      }
    }
  } else if (contentType.includes("application/json")) {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorResponse(422, "Payload JSON tidak valid.");
    }
    if (
      !body ||
      typeof body !== "object" ||
      typeof (body as { csv_text?: unknown }).csv_text !== "string" ||
      !(body as { csv_text: string }).csv_text.trim()
    ) {
      return errorResponse(422, "Field JSON 'csv_text' wajib diisi.");
    }
    csvText = (body as { csv_text: string }).csv_text;
  } else if (
    contentType.includes("text/csv") ||
    contentType.includes("text/plain") ||
    contentType.includes("tab-separated-values")
  ) {
    csvText = await request.text();
  } else {
    try {
      const body = (await request.json()) as { csv_text?: unknown };
      if (body && typeof body.csv_text === "string") {
        csvText = body.csv_text;
      }
    } catch {
      // ignore
    }
    if (!csvText) {
      return errorResponse(
        422,
        "Gunakan multipart/form-data (file) atau application/json ({'csv_text': '...'}).",
      );
    }
  }

  try {
    const result = profileEdnaCsv(csvText);
    return jsonResponse(result);
  } catch (err) {
    return errorResponse(422, err instanceof Error ? err.message : "CSV/TSV tidak valid.");
  }
}

function handleMorphoCoupling(url: URL): Response {
  const realmClean = normalizeOptionalFilter(url.searchParams.get("realm"));
  const realmLower = realmClean ? realmClean.toLowerCase() : null;
  const realmsLut = bundle.occurrences.lookups.realms;
  const provLut = bundle.occurrences.lookups.provinces;
  const r5Cells = bundle.darkspot.r5;

  interface MorphoAgg {
    r5Idx: number;
    realm: string;
    regionLabel: string;
    obs: number;
    rootSum: number;
    woodSum: number;
    slaSum: number;
    speciesCounts: Map<string, number>;
  }

  const aggMap = new Map<number, MorphoAgg>();
  for (const row of bundle.occurrences.rows) {
    const taxon = bundle.taxa[row[1]];
    if (taxon.kingdom !== "Plantae" || row[14] === null) continue;
    const realm = realmsLut[row[2]];
    if (realmLower && realm.toLowerCase() !== realmLower) continue;

    const r5Idx = row[11];
    let agg = aggMap.get(r5Idx);
    if (!agg) {
      agg = {
        r5Idx,
        realm,
        regionLabel: provLut[row[3]],
        obs: 0,
        rootSum: 0,
        woodSum: 0,
        slaSum: 0,
        speciesCounts: new Map<string, number>(),
      };
      aggMap.set(r5Idx, agg);
    }
    agg.obs++;
    agg.rootSum += row[14];
    agg.woodSum += row[15] ?? 0.55;
    agg.slaSum += row[16] ?? 110.0;
    agg.speciesCounts.set(
      taxon.scientific_name,
      (agg.speciesCounts.get(taxon.scientific_name) || 0) + 1,
    );
  }

  const sortedAggs = Array.from(aggMap.values())
    .sort((a, b) => (b.obs - a.obs) || (b.rootSum / b.obs - a.rootSum / a.obs))
    .slice(0, 40);

  const nodes = sortedAggs.map((agg) => {
    const refCell = r5Cells[agg.r5Idx];
    const meanRoot = agg.rootSum / agg.obs;
    const meanWood = agg.woodSum / agg.obs;
    const meanSla = agg.slaSum / agg.obs;
    const cohesionKpa = roundN(Math.min(45.0, (meanRoot / 100.0) * meanWood * 8.4), 2);
    const canopyProxy = roundN(
      Math.min(1.0, (Math.log(agg.obs + 1.0) / Math.log(40.0)) * 0.85 + 0.15),
      3,
    );
    const tier =
      cohesionKpa >= 12.0
        ? "High Stabilization"
        : cohesionKpa >= 6.0
          ? "Moderate Stabilization"
          : "Low Stabilization";

    let domFlora = "Unknown";
    let domCnt = -1;
    for (const [sci, cnt] of agg.speciesCounts.entries()) {
      if (cnt > domCnt || (cnt === domCnt && sci < domFlora)) {
        domCnt = cnt;
        domFlora = sci;
      }
    }

    return {
      h3_index: refCell[0],
      center_lat: refCell[1],
      center_lon: refCell[2],
      realm: agg.realm,
      region_label: agg.regionLabel,
      flora_observations: agg.obs,
      mean_root_depth_cm: roundN(meanRoot, 1),
      mean_wood_density_g_cm3: roundN(meanWood, 3),
      mean_sla_cm2_g: roundN(meanSla, 1),
      root_cohesion_kpa: cohesionKpa,
      canopy_cover_proxy: canopyProxy,
      slope_stabilization_tier: tier,
      dominant_flora: domFlora,
    };
  });

  const features = nodes.map((node) => ({
    type: "Feature",
    id: node.h3_index,
    geometry: { type: "Point", coordinates: [node.center_lon, node.center_lat] },
    properties: node,
  }));

  const meanCohesion =
    nodes.length > 0
      ? roundN(nodes.reduce((s, n) => s + n.root_cohesion_kpa, 0) / nodes.length, 2)
      : 0;

  return jsonResponse({
    source_subdomain: "bio.transbulent.id",
    target_subdomain: "morpho.transbulent.id",
    coupling_domain: "Root Cohesion & Vegetation Slope Stabilization",
    schema_version: "1.0.0",
    realm_filter: realmClean,
    total_nodes: nodes.length,
    provenance: "curated_geoparquet",
    summary: {
      mean_root_cohesion_kpa: meanCohesion,
      high_stabilization_nodes: nodes.filter(
        (n) => n.slope_stabilization_tier === "High Stabilization",
      ).length,
    },
    nodes,
    geojson: { type: "FeatureCollection", features },
  });
}

function handleDroughtCoupling(url: URL): Response {
  const realmClean = normalizeOptionalFilter(url.searchParams.get("realm"));
  const realmLower = realmClean ? realmClean.toLowerCase() : null;

  // Per-R5-cell threatened & endemic ratios from occurrences
  const threatSum = new Map<number, number>();
  const endemSum = new Map<number, number>();
  const occCnt = new Map<number, number>();

  for (const row of bundle.occurrences.rows) {
    const r5Idx = row[11];
    const taxon = bundle.taxa[row[1]];
    const isThreat =
      taxon.iucn_status === "CR" || taxon.iucn_status === "EN" || taxon.iucn_status === "VU"
        ? 1
        : 0;
    threatSum.set(r5Idx, (threatSum.get(r5Idx) || 0) + isThreat);
    endemSum.set(r5Idx, (endemSum.get(r5Idx) || 0) + (taxon.endemic_id ? 1 : 0));
    occCnt.set(r5Idx, (occCnt.get(r5Idx) || 0) + 1);
  }

  const candidateCells = bundle.darkspot.r5
    .map((tuple, idx) => ({ tuple, idx }))
    .filter(({ tuple }) => {
      if (!realmLower) return true;
      return bundle.darkspot.lookups.realms[tuple[3]].toLowerCase() === realmLower;
    })
    .sort((a, b) => (b.tuple[10] - a.tuple[10]) || (b.tuple[6] - a.tuple[6]))
    .slice(0, 40);

  const nodes = candidateCells.map(({ tuple, idx }) => {
    const cnt = occCnt.get(idx) || 0;
    const threatRatio = roundN(cnt > 0 ? (threatSum.get(idx) || 0) / cnt : 0.5, 3);
    const endemicRatio = roundN(cnt > 0 ? (endemSum.get(idx) || 0) / cnt : 0.4, 3);
    const dScore = tuple[10];
    const hvi = roundN(
      Math.min(1.0, 0.45 * threatRatio + 0.3 * endemicRatio + 0.25 * dScore),
      3,
    );
    const tier = hvi >= 0.65 ? "Severe" : hvi >= 0.45 ? "Elevated" : "Moderate";

    return {
      h3_index: tuple[0],
      center_lat: tuple[1],
      center_lon: tuple[2],
      realm: bundle.darkspot.lookups.realms[tuple[3]],
      region_label: bundle.darkspot.lookups.regions[tuple[4]],
      observation_count: tuple[5],
      species_richness: tuple[6],
      threatened_ratio: threatRatio,
      endemic_ratio: endemicRatio,
      mean_elevation_m: tuple[7],
      darkspot_score: dScore,
      habitat_vulnerability_index: hvi,
      drought_sensitivity_tier: tier,
    };
  });

  nodes.sort((a, b) => b.habitat_vulnerability_index - a.habitat_vulnerability_index);

  const features = nodes.map((node) => ({
    type: "Feature",
    id: node.h3_index,
    geometry: { type: "Point", coordinates: [node.center_lon, node.center_lat] },
    properties: node,
  }));

  const meanHvi =
    nodes.length > 0
      ? roundN(
          nodes.reduce((s, n) => s + n.habitat_vulnerability_index, 0) / nodes.length,
          3,
        )
      : 0;

  return jsonResponse({
    source_subdomain: "bio.transbulent.id",
    target_subdomain: "drought.transbulent.id",
    coupling_domain: "Habitat Vulnerability Index (HVI) & Hydro-Ecological Stress",
    schema_version: "1.0.0",
    realm_filter: realmClean,
    total_nodes: nodes.length,
    provenance: "curated_geoparquet",
    summary: {
      mean_habitat_vulnerability_index: meanHvi,
      severe_vulnerability_nodes: nodes.filter(
        (n) => n.drought_sensitivity_tier === "Severe",
      ).length,
    },
    nodes,
    geojson: { type: "FeatureCollection", features },
  });
}

function handleWindCoupling(url: URL): Response {
  const realmClean = normalizeOptionalFilter(url.searchParams.get("realm"));
  const realmLower = realmClean ? realmClean.toLowerCase() : null;
  const realmsLut = bundle.occurrences.lookups.realms;
  const provLut = bundle.occurrences.lookups.provinces;
  const r5Cells = bundle.darkspot.r5;

  interface WindAgg {
    r5Idx: number;
    realm: string;
    regionLabel: string;
    obs: number;
    elevSum: number;
    hetSum: number;
    taxaSet: Set<string>;
  }

  const aggMap = new Map<number, WindAgg>();
  for (const row of bundle.occurrences.rows) {
    const taxon = bundle.taxa[row[1]];
    if (taxon.kingdom !== "Plantae" && taxon.kingdom !== "Fungi") continue;
    const realm = realmsLut[row[2]];
    if (realmLower && realm.toLowerCase() !== realmLower) continue;

    const r5Idx = row[11];
    let agg = aggMap.get(r5Idx);
    if (!agg) {
      agg = {
        r5Idx,
        realm,
        regionLabel: provLut[row[3]],
        obs: 0,
        elevSum: 0,
        hetSum: 0,
        taxaSet: new Set<string>(),
      };
      aggMap.set(r5Idx, agg);
    }
    agg.obs++;
    agg.elevSum += row[7];
    agg.hetSum += row[13];
    agg.taxaSet.add(taxon.scientific_name);
  }

  const sortedAggs = Array.from(aggMap.values())
    .sort((a, b) => (b.obs - a.obs) || (b.taxaSet.size - a.taxaSet.size))
    .slice(0, 40);

  const maxObs = sortedAggs.reduce((mx, a) => (a.obs > mx ? a.obs : mx), 1);

  const nodes = sortedAggs.map((agg) => {
    const refCell = r5Cells[agg.r5Idx];
    const meanElev = agg.elevSum / agg.obs;
    const meanHet = agg.hetSum / agg.obs;
    const emission = roundN(
      Math.min(
        1.0,
        0.55 * (Math.log(agg.obs + 1.0) / Math.log(maxObs + 1.0)) +
          0.25 * Math.min(1.0, meanElev / 2000.0) +
          0.2 * meanHet,
      ),
      3,
    );
    const vector =
      meanElev >= 800
        ? "Montane Orographic Plume"
        : meanElev <= 120
          ? "Coastal Monsoon Corridor"
          : "Lowland Canopy Plume";

    return {
      h3_index: refCell[0],
      center_lat: refCell[1],
      center_lon: refCell[2],
      realm: agg.realm,
      region_label: agg.regionLabel,
      source_observations: agg.obs,
      source_taxa_count: agg.taxaSet.size,
      source_taxa: Array.from(agg.taxaSet).sort().slice(0, 6),
      mean_elevation_m: roundN(meanElev, 1),
      emission_potential_index: emission,
      dispersal_vector: vector,
    };
  });

  const features = nodes.map((node) => ({
    type: "Feature",
    id: node.h3_index,
    geometry: { type: "Point", coordinates: [node.center_lon, node.center_lat] },
    properties: node,
  }));

  const meanEmission =
    nodes.length > 0
      ? roundN(
          nodes.reduce((s, n) => s + n.emission_potential_index, 0) / nodes.length,
          3,
        )
      : 0;

  return jsonResponse({
    source_subdomain: "bio.transbulent.id",
    target_subdomain: "wind.transbulent.id",
    coupling_domain: "Pollen & Spore Bioaerosol Source Nodes",
    schema_version: "1.0.0",
    realm_filter: realmClean,
    total_nodes: nodes.length,
    provenance: "curated_geoparquet",
    summary: {
      mean_emission_potential: meanEmission,
      montane_plume_nodes: nodes.filter(
        (n) => n.dispersal_vector === "Montane Orographic Plume",
      ).length,
    },
    nodes,
    geojson: { type: "FeatureCollection", features },
  });
}

// ---------------------------------------------------------------------------
// 4. Main API Router
// ---------------------------------------------------------------------------

export async function handleApiRequest(
  request: Request,
  env: ApiEnv = {},
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");
  const method = request.method.toUpperCase();

  if (path === "/api/v1/health" && method === "GET") {
    return handleHealth(env);
  }
  if (path === "/api/v1/taxon/search" && method === "GET") {
    return handleTaxonSearch(url);
  }
  if (path.startsWith("/api/v1/taxon/") && method === "GET") {
    const slug = decodeURIComponent(path.slice("/api/v1/taxon/".length));
    if (slug && !slug.includes("/")) {
      return handleTaxonDetail(slug);
    }
  }
  if (path === "/api/v1/sequence/match" && method === "POST") {
    return handleSequenceMatch(request);
  }
  if (path === "/api/v1/spatial/h3-grid" && method === "GET") {
    return handleH3Grid(url);
  }
  if (path === "/api/v1/spatial/biogeography" && method === "GET") {
    return handleBiogeography();
  }
  if (path === "/api/v1/darkspot/score" && method === "GET") {
    return handleDarkspotScore(url);
  }
  if (path === "/api/v1/edna/sample" && method === "GET") {
    return handleEdnaSample();
  }
  if (path === "/api/v1/edna/profile" && method === "POST") {
    return handleEdnaProfile(request);
  }
  if (path === "/api/v1/coupling/morpho" && method === "GET") {
    return handleMorphoCoupling(url);
  }
  if (path === "/api/v1/coupling/drought" && method === "GET") {
    return handleDroughtCoupling(url);
  }
  if (path === "/api/v1/coupling/wind" && method === "GET") {
    return handleWindCoupling(url);
  }

  return errorResponse(404, `Endpoint '${path}' tidak ditemukan.`);
}
