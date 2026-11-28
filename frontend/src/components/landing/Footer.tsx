"use client";

import Link from "next/link";
import { BIO_MODULES } from "@/lib/modules";
import { useI18n } from "@/lib/i18n";
import { LangToggle } from "@/components/ui/Navbar";

const SOURCES: Array<[string, string]> = [
  ["BRIN RIN", "https://data.brin.go.id"],
  ["ELSA BRIN", "https://elsa.brin.go.id"],
  ["GBIF Indonesia", "https://www.gbif.org/country/ID/summary"],
  ["NCBI GenBank", "https://www.ncbi.nlm.nih.gov/genbank/"],
  ["iNaturalist", "https://www.inaturalist.org"],
  ["Pl@ntNet", "https://identify.plantnet.org/id/k-world-flora/species"],
];

export default function Footer() {
  const { lang, t } = useI18n();
  return (
    <footer className="relative overflow-hidden bg-forest text-white">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(50% 60% at 85% 0%, rgba(4,120,87,0.35), transparent 70%)" }}
      />
      <div className="relative mx-auto max-w-[1320px] px-5 pt-16 sm:px-8">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-[24px] font-bold tracking-[-0.04em]">BIO</span>
              <span className="eyebrow !text-[10.5px] normal-case text-white/55">by transbulent.id</span>
            </div>
            <p className="mt-4 max-w-sm text-[14.5px] leading-relaxed text-white/65">
              {t(
                "Spesies berfoto, barkode DNA asli dari NCBI GenBank, catatan lapangan GBIF Indonesia, dan direktori laboratorium sekuensing genom.",
                "Photographed species, real NCBI GenBank DNA barcodes, GBIF Indonesia field records, and a directory of genomic sequencing labs.",
              )}
            </p>
            <div className="mt-5">
              <LangToggle light />
            </div>
          </div>

          <FooterCol title={t("Platform", "Platform")}>
            {BIO_MODULES.map((m) => (
              <li key={m.id}>
                <Link href={m.href} className="text-white/75 transition-colors hover:text-jade">
                  {lang === "en" ? m.labelEn : m.labelId}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/metodologi" className="text-white/75 transition-colors hover:text-jade">
                {t("Metodologi", "Methodology")}
              </Link>
            </li>
          </FooterCol>

          <FooterCol title={t("Sumber data", "Data sources")}>
            {SOURCES.map(([l, h]) => (
              <li key={l}>
                <a href={h} target="_blank" rel="noopener noreferrer" className="text-white/75 transition-colors hover:text-jade">
                  {l}
                </a>
              </li>
            ))}
          </FooterCol>

          <FooterCol title={t("Proyek", "Project")}>
            <li>
              <a
                href="https://github.com/gisrad/biology-in-code"
                target="_blank"
                rel="noopener noreferrer"
                className="text-white/75 transition-colors hover:text-jade"
              >
                {t("Kode sumber (GitHub)", "Source code (GitHub)")}
              </a>
            </li>
            <li>
              <Link href="/sumber-data" className="text-white/75 transition-colors hover:text-jade">
                {t("Status API & provenans", "API status & provenance")}
              </Link>
            </li>
            <li>
              <a href="https://transbulent.id" target="_blank" rel="noopener noreferrer" className="num-mono text-white/75 transition-colors hover:text-jade">
                transbulent.id
              </a>
            </li>
          </FooterCol>
        </div>

        <div className="mt-14 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.14] py-5">
          <p className="text-[12.5px] text-white/50">
            © {new Date().getFullYear()} transbulent.id.{" "}
            {t(
              "Foto milik fotografer masing-masing dengan lisensi tercantum; data GBIF dan NCBI mengikuti lisensi sumbernya.",
              "Photos belong to their photographers under the licenses shown; GBIF and NCBI data follow their source licenses.",
            )}
          </p>
          <p className="eyebrow !text-[10.5px] text-white/40">v2.0.0</p>
        </div>
      </div>

      <div
        aria-hidden
        className="pointer-events-none relative -mb-[0.2em] select-none whitespace-nowrap text-center font-bold leading-[0.8] tracking-[-0.06em] text-white/[0.07]"
        style={{ fontSize: "clamp(2.4rem, 11.2vw, 11rem)" }}
      >
        BIO TRANSBULENT
      </div>
    </footer>
  );
}

function FooterCol({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="eyebrow mb-4 text-white/45">{title}</p>
      <ul className="space-y-2.5 text-[14.5px]">{children}</ul>
    </div>
  );
}
