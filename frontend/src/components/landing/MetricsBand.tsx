"use client";

import { fmtInt } from "@/lib/format";
import { useHealth } from "@/lib/useHealth";

export default function MetricsBand() {
  const { health, state } = useHealth();

  const cells: Array<[string, string, string]> = [
    [fmtInt(health.total_taxa), "Takson", "flora & fauna bersekuens rujukan"],
    [fmtInt(health.h3_cells_r5), "Sel H3 R5", "≈ 252 km² per sel"],
    ["5", "Gen penanda", "rbcL · matK · COI · ITS · 16S"],
    ["3", "Zona", "Sunda · Wallacea · Sahul"],
  ];

  return (
    <section className="mx-auto max-w-[1320px] px-5 py-20 sm:px-8 lg:py-28" aria-labelledby="metrik">
      <h2 id="metrik" className="sr-only">
        Metrik basis data
      </h2>
      <div className="grid items-end gap-10 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
        <div>
          <p className="eyebrow mb-3 text-brand">Rekaman okurensi</p>
          <div
            className="num-slashed leading-[0.9] tracking-[-0.04em] text-forest"
            style={{ fontSize: "clamp(4.5rem, 11vw, 9.5rem)" }}
            aria-live="polite"
          >
            {fmtInt(health.total_occurrences)}
          </div>
          <p className="mt-4 flex flex-wrap items-center gap-2.5 text-[15px] text-forest/70">
            <span>titik baseline deterministik, bukan unduhan mentah GBIF</span>
            <span
              className={`eyebrow inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 !text-[10.5px] ${
                state === "live"
                  ? "border-brand/30 text-brand"
                  : "border-forest/[0.14] text-forest/60"
              }`}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: state === "live" ? "#10B981" : "#9CA3AF" }}
                aria-hidden
              />
              {state === "live"
                ? `Langsung · API v${health.version}`
                : state === "offline"
                  ? "Nilai contoh · API tidak terjangkau"
                  : "Menghubungi API"}
            </span>
          </p>
        </div>

        <dl className="grid grid-cols-2 border-l border-t border-forest/[0.14] bg-white">
          {cells.map(([v, label, sub]) => (
            <div key={label} className="border-b border-r border-forest/[0.14] p-5 sm:p-6">
              <dt className="eyebrow text-forest/60">{label}</dt>
              <dd className="num-slashed mt-2 text-[44px] leading-none tracking-[-0.03em] text-forest">{v}</dd>
              <p className="mt-2 text-[12.5px] leading-snug text-forest/60">{sub}</p>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
