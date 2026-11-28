"use client";

import { ArrowUpRight } from "lucide-react";
import { useI18n } from "@/lib/i18n";

const SOURCES: Array<{ name: string; host: string; url: string; idDesc: string; enDesc: string }> = [
  { name: "BRIN RIN", host: "data.brin.go.id", url: "https://data.brin.go.id", idDesc: "Repositori data riset nasional", enDesc: "National research data repository" },
  { name: "ELSA BRIN", host: "elsa.brin.go.id", url: "https://elsa.brin.go.id", idDesc: "Layanan sekuensing genom BRIN", enDesc: "BRIN genome sequencing service" },
  { name: "GBIF Indonesia", host: "gbif.org", url: "https://www.gbif.org/country/ID/summary", idDesc: "Catatan kehadiran spesies", enDesc: "Species occurrence records" },
  { name: "NCBI GenBank", host: "ncbi.nlm.nih.gov", url: "https://www.ncbi.nlm.nih.gov/genbank/", idDesc: "Barkode DNA", enDesc: "DNA barcodes" },
  { name: "iNaturalist", host: "inaturalist.org", url: "https://www.inaturalist.org", idDesc: "Foto lapangan berlisensi", enDesc: "Licensed field photos" },
  { name: "Pl@ntNet", host: "identify.plantnet.org", url: "https://identify.plantnet.org/id/k-world-flora/species", idDesc: "Kunci flora Nusantara", enDesc: "Indonesian flora key" },
];

export default function DataSourcesStrip() {
  const { lang, t } = useI18n();
  return (
    <section className="mx-auto max-w-[1320px] px-5 sm:px-8" aria-labelledby="sumber-h">
      <p className="eyebrow mb-3 text-brand">{t("Sumber data & infrastruktur riset", "Data sources & research infrastructure")}</p>
      <h2 id="sumber-h" className="sr-only">
        {t("Sumber data", "Data sources")}
      </h2>
      <ul className="grid border-l border-t border-forest/[0.14] bg-white sm:grid-cols-2 lg:grid-cols-3">
        {SOURCES.map((s) => (
          <li key={s.name} className="border-b border-r border-forest/[0.14]">
            <a
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-start justify-between gap-3 p-5 transition-colors hover:bg-canvas"
            >
              <span>
                <span className="block text-[16px] font-bold leading-tight">{s.name}</span>
                <span className="mt-1 block text-[13.5px] text-forest/65">{lang === "en" ? s.enDesc : s.idDesc}</span>
                <span className="num-mono mt-2 block text-[11.5px] text-brand">{s.host}</span>
              </span>
              <ArrowUpRight size={16} className="mt-1 shrink-0 text-forest/35 transition-colors group-hover:text-brand" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
