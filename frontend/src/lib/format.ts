import type { IucnStatus, PriorityTier, Provenance, Realm } from "./types";

export const IUCN_STYLE: Record<IucnStatus, { fg: string; bg: string; label: string }> = {
  LC: { fg: "#059669", bg: "#ECFDF5", label: "Risiko Rendah" },
  NT: { fg: "#0D9488", bg: "#F0FDFA", label: "Hampir Terancam" },
  VU: { fg: "#D97706", bg: "#FFFBEB", label: "Rentan" },
  EN: { fg: "#EA580C", bg: "#FFF7ED", label: "Terancam" },
  CR: { fg: "#E11D48", bg: "#FFF1F2", label: "Kritis" },
};

export const TIER_STYLE: Record<PriorityTier, { color: string; label: string }> = {
  Critical: { color: "#E11D48", label: "Kritis" },
  High: { color: "#EA580C", label: "Tinggi" },
  Moderate: { color: "#F59E0B", label: "Sedang" },
  Surveyed: { color: "#10B981", label: "Tersurvei" },
};

export const REALM_LABEL: Record<Realm, string> = {
  Sunda: "Paparan Sunda",
  Wallacea: "Wallacea",
  Sahul: "Paparan Sahul",
};

export function provenanceLabel(p: Provenance): string {
  switch (p) {
    case "curated_geoparquet":
      return "Basis kurasi GeoParquet";
    case "curated_barcode_library":
      return "Barkode rujukan ilustratif";
    case "hybrid_live_curated":
      return "Kurasi + GBIF langsung";
    case "live_gbif":
      return "GBIF langsung";
    default:
      return p;
  }
}

export const nf = new Intl.NumberFormat("id-ID");
export const fmtInt = (n: number) => nf.format(Math.round(n));
export const fmtFixed = (n: number, d = 2) => n.toFixed(d).replace(".", ",");

export function fmtEvalue(e: number): string {
  if (e === 0) return "0";
  return e.toExponential(1).replace("e", "e");
}
