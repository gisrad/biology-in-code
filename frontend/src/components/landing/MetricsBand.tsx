"use client";

import { fmtInt } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useHealth } from "@/lib/useHealth";

export default function MetricsBand() {
  const { health, state } = useHealth();
  const { lang, t } = useI18n();
  const c = health?.counts;
  const v = (n: number | undefined) => (c && n !== undefined ? fmtInt(n, lang) : "—");

  const cells: Array<[string, string, string]> = [
    [v(c?.species), t("Spesies berfoto", "Photographed species"), t("foto nyata dengan atribusi fotografer", "real photos with photographer credit")],
    [v(c?.species_with_barcode), t("Barkode NCBI", "NCBI barcodes"), t("akses GenBank asli, bukan sintetis", "genuine GenBank accessions, not synthetic")],
    [v(c?.protein_structures), t("Struktur 3D", "3D structures"), t("PDB eksperimental & AlphaFold DB v6", "experimental PDB & AlphaFold DB v6")],
    [v(c?.brin_datasets), t("Dataset BRIN RIN", "BRIN RIN datasets"), t("dari data.brin.go.id & 17 lab genom", "from data.brin.go.id & 17 genome labs")],
  ];

  return (
    <section className="mx-auto max-w-[1320px] px-5 py-20 sm:px-8 lg:py-28" aria-labelledby="metrik">
      <h2 id="metrik" className="sr-only">
        {t("Metrik basis data", "Database metrics")}
      </h2>
      <div className="grid items-end gap-10 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
        <div>
          <p className="eyebrow mb-3 text-brand">{t("Catatan GBIF Indonesia", "GBIF Indonesia records")}</p>
          <div
            className="num-slashed leading-[0.9] tracking-[-0.04em] text-forest"
            style={{ fontSize: "clamp(4.5rem, 11vw, 9.5rem)" }}
            aria-live="polite"
          >
            {v(c?.occurrences)}
          </div>
          <p className="mt-4 flex flex-wrap items-center gap-2.5 text-[15px] text-forest/70">
            <span>
              {t(
                "titik koordinat asli dari spesies katalog, terhubung langsung ke gbif.org",
                "real coordinate records for catalogue species, linked directly to gbif.org",
              )}
            </span>
            <span
              className={`eyebrow inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 !text-[10.5px] ${
                state === "live" ? "border-brand/30 text-brand" : "border-forest/[0.14] text-forest/60"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: state === "live" ? "#10B981" : "#9CA3AF" }} aria-hidden />
              {state === "live"
                ? `${t("Langsung", "Live")} · ${health?.database ?? "D1"} · v${health?.version}`
                : state === "offline"
                  ? t("API tidak terjangkau", "API unreachable")
                  : t("Menghubungi API", "Contacting API")}
            </span>
          </p>
        </div>

        <dl className="grid grid-cols-2 border-l border-t border-forest/[0.14] bg-white">
          {cells.map(([val, label, sub]) => (
            <div key={label} className="border-b border-r border-forest/[0.14] p-5 sm:p-6">
              <dt className="eyebrow text-forest/60">{label}</dt>
              <dd className="num-slashed mt-2 text-[44px] leading-none tracking-[-0.03em] text-forest">{val}</dd>
              <p className="mt-2 text-[12.5px] leading-snug text-forest/60">{sub}</p>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
