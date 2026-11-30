import type {
  BrinDatasetsResponse,
  DnaMatchResponse,
  EdnaAnalyzeResponse,
  GbifLiveResponse,
  GenomicLab,
  H3Resolution,
  H3SummaryResponse,
  HealthResponse,
  LabRegion,
  LabsResponse,
  OccurrencesResponse,
  PhylogenyResponse,
  ProteinStructureDetail,
  PublishersResponse,
  SpeciesDetailResponse,
  SpeciesFilters,
  SpeciesListResponse,
  StructuresListResponse,
  StructuresLiveResponse,
  TurnoverResponse,
} from "./types";

/** Same-origin by default (Worker / Next rewrite → /api/v1). */
export const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "/api/v1";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

type Params = Record<string, string | number | boolean | null | undefined>;

function qs(params?: Params): string {
  if (!params) return "";
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === "") continue;
    sp.set(k, typeof v === "boolean" ? (v ? "1" : "0") : String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

async function request<T>(path: string, init?: RequestInit & { params?: Params }): Promise<T> {
  const { params, ...rest } = init ?? {};
  const res = await fetch(`${API_BASE}${path}${qs(params)}`, {
    ...rest,
    headers: {
      Accept: "application/json",
      ...(rest.body && !(rest.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...rest.headers,
    },
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const j = await res.json();
      detail = typeof j?.detail === "string" ? j.detail : typeof j?.error === "string" ? j.error : JSON.stringify(j);
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

export const api = {
  health: (signal?: AbortSignal) => request<HealthResponse>("/health", { signal }),

  species: (p: SpeciesFilters = {}, signal?: AbortSignal) =>
    request<SpeciesListResponse>("/species", {
      signal,
      params: {
        q: p.q,
        kingdom: p.kingdom,
        bioregion: p.bioregion,
        iucn: p.iucn,
        endemic: p.endemic === "" ? undefined : p.endemic === undefined ? undefined : p.endemic ? 1 : 0,
        has_barcode: p.has_barcode === "" ? undefined : p.has_barcode === undefined ? undefined : p.has_barcode ? 1 : 0,
        organ: p.organ,
        habit: p.habit,
        sort: p.sort,
        limit: p.limit,
        offset: p.offset,
      },
    }),

  speciesDetail: (slug: string, signal?: AbortSignal) =>
    request<SpeciesDetailResponse>(`/species/${encodeURIComponent(slug)}`, { signal }),

  occurrences: (
    p: { species?: string; kingdom?: string; bioregion?: string; bbox?: string; limit?: number } = {},
    signal?: AbortSignal,
  ) => request<OccurrencesResponse>("/occurrences", { signal, params: p }),

  h3Summary: (resolution: H3Resolution = 5, bioregion?: string, limit?: number, signal?: AbortSignal) =>
    request<H3SummaryResponse>("/h3/summary", { signal, params: { resolution, bioregion, limit } }),

  turnover: (signal?: AbortSignal) => request<TurnoverResponse>("/biogeography/turnover", { signal }),

  dnaMatch: (sequence: string, signal?: AbortSignal) =>
    request<DnaMatchResponse>("/dna/match", { method: "POST", signal, body: JSON.stringify({ sequence }) }),

  ednaAnalyze: (csv: string, signal?: AbortSignal) =>
    request<EdnaAnalyzeResponse>("/edna/analyze", { method: "POST", signal, body: JSON.stringify({ csv }) }),

  phylogenyTree: (
    p: { kingdom?: string; bioregion?: string; has_barcode?: 0 | 1 } = {},
    signal?: AbortSignal,
  ) => request<PhylogenyResponse>("/phylogeny/tree", { signal, params: p }),

  labs: (
    p: { region?: LabRegion; q?: string; platform?: string; org_type?: string } = {},
    signal?: AbortSignal,
  ) => request<LabsResponse>("/labs", { signal, params: p }),

  labDetail: (slug: string, signal?: AbortSignal) =>
    request<GenomicLab>(`/labs/${encodeURIComponent(slug)}`, { signal }),

  brinDatasets: (
    p: { q?: string; category?: "genomik" | "biodiversitas"; live?: 0 | 1; limit?: number } = {},
    signal?: AbortSignal,
  ) => request<BrinDatasetsResponse>("/brin/datasets", { signal, params: p }),

  indonesiaPublishers: (signal?: AbortSignal) => request<PublishersResponse>("/indonesia/publishers", { signal }),

  gbifLive: (q: string, limit = 15, signal?: AbortSignal) =>
    request<GbifLiveResponse>("/gbif/live", { signal, params: { q, limit } }),

  structures: (
    p: {
      species?: string;
      source_type?: string;
      relation_type?: string;
      category?: string;
      featured?: 0 | 1;
      q?: string;
      limit?: number;
      offset?: number;
    } = {},
    signal?: AbortSignal,
  ) => request<StructuresListResponse>("/structures", { signal, params: p }),

  structureDetail: (id: string, signal?: AbortSignal) =>
    request<ProteinStructureDetail>(`/structures/${encodeURIComponent(id)}`, { signal }),

  structuresLive: (q: string, signal?: AbortSignal) =>
    request<StructuresLiveResponse>("/structures/live", { signal, params: { q } }),
};

/** Relative URL for display / curl snippets. */
export function endpointUrl(path: string, params?: Params): string {
  return `${API_BASE}${path}${qs(params)}`;
}
