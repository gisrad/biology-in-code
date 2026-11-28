import type {
  BiogeographyResponse,
  CouplingTarget,
  DarkspotResponse,
  EdnaProfileResponse,
  EdnaSampleResponse,
  H3GridResponse,
  H3Resolution,
  HealthResponse,
  SequenceMatchResponse,
  TaxonDetailResponse,
  TaxonFilters,
  TaxonSearchResponse,
} from "./types";

/** Same-origin by default (Next rewrites /api/v1 -> FastAPI). */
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
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

async function request<T>(
  path: string,
  init?: RequestInit & { params?: Params },
): Promise<T> {
  const { params, ...rest } = init ?? {};
  const res = await fetch(`${API_BASE}${path}${qs(params)}`, {
    ...rest,
    headers: {
      Accept: "application/json",
      ...(rest.body && !(rest.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...rest.headers,
    },
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const j = await res.json();
      detail = typeof j?.detail === "string" ? j.detail : JSON.stringify(j);
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

export const api = {
  health: (signal?: AbortSignal) => request<HealthResponse>("/health", { signal }),

  searchTaxa: (f: Partial<TaxonFilters> & { includeLiveGbif?: boolean }, signal?: AbortSignal) =>
    request<TaxonSearchResponse>("/taxon/search", {
      signal,
      params: {
        q: f.q,
        realm: f.realm,
        iucn: f.iucn,
        min_elev: f.minElev,
        max_elev: f.maxElev,
        year_from: f.yearFrom,
        year_to: f.yearTo,
        include_live_gbif: f.includeLiveGbif ?? true,
      },
    }),

  taxon: (taxonId: string, signal?: AbortSignal) =>
    request<TaxonDetailResponse>(`/taxon/${encodeURIComponent(taxonId)}`, { signal }),

  matchSequence: (fasta: string, includeLiveLookup = false, signal?: AbortSignal) =>
    request<SequenceMatchResponse>("/sequence/match", {
      method: "POST",
      signal,
      body: JSON.stringify({ fasta, include_live_lookup: includeLiveLookup }),
    }),

  h3Grid: (
    p: { taxonId?: string | null; res?: H3Resolution } & Partial<TaxonFilters>,
    signal?: AbortSignal,
  ) =>
    request<H3GridResponse>("/spatial/h3-grid", {
      signal,
      params: {
        taxon_id: p.taxonId,
        res: p.res ?? 5,
        realm: p.realm,
        iucn: p.iucn,
        min_elev: p.minElev,
        max_elev: p.maxElev,
        year_from: p.yearFrom,
        year_to: p.yearTo,
      },
    }),

  biogeography: (signal?: AbortSignal) =>
    request<BiogeographyResponse>("/spatial/biogeography", { signal }),

  darkspot: (p: { res?: H3Resolution; realm?: string; limit?: number }, signal?: AbortSignal) =>
    request<DarkspotResponse>("/darkspot/score", {
      signal,
      params: { res: p.res ?? 5, realm: p.realm, limit: p.limit ?? 20 },
    }),

  ednaSample: (signal?: AbortSignal) => request<EdnaSampleResponse>("/edna/sample", { signal }),

  ednaProfileCsv: (csvText: string, signal?: AbortSignal) =>
    request<EdnaProfileResponse>("/edna/profile", {
      method: "POST",
      signal,
      body: JSON.stringify({ csv_text: csvText }),
    }),

  ednaProfileFile: (file: File, signal?: AbortSignal) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<EdnaProfileResponse>("/edna/profile", { method: "POST", signal, body: fd });
  },

  coupling: (target: CouplingTarget, realm?: string, signal?: AbortSignal) =>
    request<unknown>(`/coupling/${target}`, { signal, params: { realm } }),
};

/** Relative URL for display / curl snippets. */
export function endpointUrl(path: string, params?: Params): string {
  return `${API_BASE}${path}${qs(params)}`;
}
