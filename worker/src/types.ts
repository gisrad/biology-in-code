/**
 * Shared types, JSON response helpers, and constants for bio.transbulent.id Worker v2.0.
 */

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  APP_VERSION?: string;
}

export const SEQUENCING_REFERRAL = {
  title: "Laboratorium Sekuensing Genom BRIN — KST Soekarno Cibinong (ELSA BRIN)",
  text: "Belum memiliki sekuens FASTA? Ajukan layanan sekuensing sampel fisik di ELSA BRIN (Lab Sekuensing Genom BRIN Cibinong).",
  elsa_url: "https://elsa.brin.go.id",
  lab_slug: "brin-cibinong-elsa",
  lab_name: "Laboratorium Sekuensing Genom BRIN — KST Soekarno Cibinong (ELSA BRIN)",
  portal_url: "https://elsa.brin.go.id",
  news_url:
    "https://brin.go.id/news/119138/lab-sekuensing-brin-dukung-riset-berbasis-data-genom",
  directory_path: "/layanan-genom",
  note_id:
    "Belum memiliki sekuens FASTA? Ajukan layanan sekuensing sampel fisik di ELSA BRIN (Lab Sekuensing Genom BRIN Cibinong).",
  note_en:
    "Do not have a FASTA sequence yet? Submit physical specimens to ELSA BRIN (BRIN Genome Sequencing Laboratory, Cibinong).",
} as const;

export function jsonResponse(
  payload: unknown,
  status = 200,
  cacheControl?: string,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": cacheControl ?? (status === 200 ? "public, max-age=120" : "no-store"),
    },
  });
}

export function errorResponse(status: number, detail: string): Response {
  return new Response(JSON.stringify({ detail }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function cleanFilter(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === "all" || lower === "semua" || lower === "*") return null;
  return trimmed;
}

export function parseIntClamp(
  raw: string | null,
  defaultVal: number,
  minVal: number,
  maxVal: number,
): number {
  if (raw === null || raw.trim() === "") return defaultVal;
  const n = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(n)) return defaultVal;
  return Math.max(minVal, Math.min(maxVal, n));
}

export function roundN(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}
