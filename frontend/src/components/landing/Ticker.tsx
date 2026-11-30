"use client";

import { fmtInt } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useHealth } from "@/lib/useHealth";

export default function Ticker() {
  const { health, state } = useHealth();
  const { lang, t } = useI18n();
  const c = health?.counts;
  const items: string[] = [
    c ? `${fmtInt(c.species, lang)} ${t("spesies berfoto", "photographed species")}` : t("Spesies berfoto", "Photographed species"),
    c ? `${fmtInt(c.species_with_barcode, lang)} ${t("barkode NCBI asli", "real NCBI barcodes")}` : t("Barkode NCBI asli", "Real NCBI barcodes"),
    c ? `${fmtInt(c.occurrences, lang)} ${t("catatan GBIF Indonesia", "GBIF Indonesia records")}` : t("Catatan GBIF Indonesia", "GBIF Indonesia records"),
    c ? `${fmtInt(c.brin_datasets, lang)} ${t("dataset BRIN RIN", "BRIN RIN datasets")}` : t("Dataset BRIN RIN", "BRIN RIN datasets"),
    c?.protein_structures
      ? `${fmtInt(c.protein_structures, lang)} ${t("struktur 3D PDB & AlphaFold", "PDB & AlphaFold 3D structures")}`
      : t("Struktur 3D PDB & AlphaFold", "PDB & AlphaFold 3D structures"),
    c ? `${fmtInt(c.genomic_labs, lang)} ${t("lab sekuensing terverifikasi", "verified sequencing labs")}` : t("Lab sekuensing terverifikasi", "Verified sequencing labs"),
    t("Garis Wallace · Weber · Lydekker", "Wallace · Weber · Lydekker lines"),
    state === "live"
      ? t("Data langsung dari API", "Live data from API")
      : state === "offline"
        ? t("API tidak terjangkau", "API unreachable")
        : t("Menghubungi API", "Contacting API"),
  ];
  const row = [...items, ...items];

  return (
    <div className="h-9 overflow-hidden bg-brand text-white" role="region" aria-label={t("Telemetri platform", "Platform telemetry")}>
      <div className="marquee-track h-9 items-center">
        {row.map((tx, i) => (
          <span key={i} className="eyebrow flex items-center whitespace-nowrap !text-[11px] text-white/95">
            <span className="mx-6 h-1 w-1 rounded-full bg-jade" aria-hidden />
            {tx}
          </span>
        ))}
      </div>
    </div>
  );
}
