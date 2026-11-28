import type { Bioregion, Flag, GapTier, IucnStatus, LabRegion } from "./types";

export const IUCN_STYLE: Record<IucnStatus, { fg: string; bg: string; idLabel: string; enLabel: string }> = {
  LC: { fg: "#059669", bg: "#ECFDF5", idLabel: "Risiko Rendah", enLabel: "Least Concern" },
  NT: { fg: "#0D9488", bg: "#F0FDFA", idLabel: "Hampir Terancam", enLabel: "Near Threatened" },
  VU: { fg: "#D97706", bg: "#FFFBEB", idLabel: "Rentan", enLabel: "Vulnerable" },
  EN: { fg: "#EA580C", bg: "#FFF7ED", idLabel: "Terancam", enLabel: "Endangered" },
  CR: { fg: "#E11D48", bg: "#FFF1F2", idLabel: "Kritis", enLabel: "Critically Endangered" },
  DD: { fg: "#6B7280", bg: "#F3F4F6", idLabel: "Data Kurang", enLabel: "Data Deficient" },
  NE: { fg: "#6B7280", bg: "#F3F4F6", idLabel: "Belum Dievaluasi", enLabel: "Not Evaluated" },
};

export const GAP_STYLE: Record<GapTier, { color: string; idLabel: string; enLabel: string }> = {
  Low: { color: "#10B981", idLabel: "Rendah", enLabel: "Low" },
  Moderate: { color: "#F59E0B", idLabel: "Sedang", enLabel: "Moderate" },
  High: { color: "#EA580C", idLabel: "Tinggi", enLabel: "High" },
  Critical: { color: "#E11D48", idLabel: "Kritis", enLabel: "Critical" },
};

export const BIOREGION_COLOR: Record<Bioregion, string> = {
  Sundaland: "#047857",
  Wallacea: "#D97706",
  Sahul: "#0D9488",
};

export const BIOREGIONS: Bioregion[] = ["Sundaland", "Wallacea", "Sahul"];

export const LAB_REGION_LABEL: Record<LabRegion, { id: string; en: string }> = {
  ID: { id: "Indonesia", en: "Indonesia" },
  ASEAN: { id: "ASEAN", en: "ASEAN" },
  GLOBAL: { id: "Internasional", en: "International" },
};

export const isTrue = (v: Flag | null | undefined): boolean => v === true || v === 1;

const nfId = new Intl.NumberFormat("id-ID");
const nfEn = new Intl.NumberFormat("en-US");
export const fmtInt = (n: number | null | undefined, lang: "id" | "en" = "id") =>
  n === null || n === undefined || Number.isNaN(n) ? "—" : (lang === "en" ? nfEn : nfId).format(Math.round(n));
export const fmtFixed = (n: number, d = 2, lang: "id" | "en" = "id") => {
  const s = n.toFixed(d);
  return lang === "en" ? s : s.replace(".", ",");
};

export function fmtDate(iso: string | null | undefined, lang: "id" | "en" = "id"): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString(lang === "en" ? "en-GB" : "id-ID", { year: "numeric", month: "short", day: "numeric" });
}

/** Hanya izinkan http(s) untuk URL dari data eksternal. */
export function safeUrl(u: string | null | undefined): string | undefined {
  if (!u) return undefined;
  return /^https?:\/\//i.test(u) || u.startsWith("/") ? u : undefined;
}
