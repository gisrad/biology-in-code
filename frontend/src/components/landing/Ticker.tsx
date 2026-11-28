"use client";

import { fmtInt } from "@/lib/format";
import { useHealth } from "@/lib/useHealth";

export default function Ticker() {
  const { health, state } = useHealth();
  const src =
    state === "live" ? "Data langsung dari API" : state === "offline" ? "Nilai contoh statis" : "Memuat data";
  const items = [
    `${fmtInt(health.total_taxa)} takson terkurasi`,
    `${fmtInt(health.total_occurrences)} rekaman okurensi`,
    `${fmtInt(health.h3_cells_r5)} sel H3 resolusi 5`,
    "3 zona: Sunda · Wallacea · Sahul",
    "Barkode rbcL · matK · COI · ITS · 16S",
    "Garis Wallace · Weber · Lydekker",
    `Sumber: ${src}`,
  ];
  const row = [...items, ...items];

  return (
    <div
      className="h-9 overflow-hidden bg-brand text-white"
      role="region"
      aria-label="Telemetri platform"
    >
      <div className="marquee-track h-9 items-center">
        {row.map((t, i) => (
          <span key={i} className="eyebrow flex items-center whitespace-nowrap !text-[11px] text-white/95">
            <span className="mx-6 h-1 w-1 rounded-full bg-jade" aria-hidden />
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}
