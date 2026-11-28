"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, MapPin } from "lucide-react";
import { api } from "@/lib/api";
import { fmtDate, fmtInt, safeUrl } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useHealth } from "@/lib/useHealth";
import type { BrinDataset } from "@/lib/types";

const ELSA_NEWS = "https://brin.go.id/news/119138/lab-sekuensing-brin-dukung-riset-berbasis-data-genom";

export default function ResearchInfra() {
  const { lang, t } = useI18n();
  const { health } = useHealth();
  const [datasets, setDatasets] = useState<BrinDataset[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    api
      .brinDatasets({ category: "genomik", limit: 3 }, ac.signal)
      .then((r) => setDatasets(r.items.slice(0, 3)))
      .catch(() => {
        if (!ac.signal.aborted) setFailed(true);
      });
    return () => ac.abort();
  }, []);

  const c = health?.counts;

  return (
    <section className="mx-auto max-w-[1320px] px-3 pb-20 sm:px-5 lg:pb-28" aria-labelledby="infra-h">
      <div className="px-2 sm:px-3">
        <p className="eyebrow mb-3 text-brand">{t("Ekosistem data RI & lab sekuensing genom", "Indonesian data ecosystem & genome sequencing")}</p>
        <h2 id="infra-h" className="max-w-2xl text-[clamp(1.9rem,3.4vw,2.75rem)] font-bold leading-[1.05]">
          {t("Dari sampel lapangan ke sekuens, di dalam negeri.", "From field sample to sequence, in Indonesia.")}
        </h2>
      </div>

      <div className="mt-10 grid gap-5 lg:grid-cols-2 lg:items-stretch">
        {/* ELSA BRIN */}
        <article className="flex flex-col overflow-hidden rounded-[10px] border border-forest/[0.14] bg-forest text-white">
          <div className="relative aspect-video w-full overflow-hidden border-b border-white/[0.1] bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/labs/brin-cibinong-elsa.webp"
              alt={t("Fasilitas instrumen sekuensing Laboratorium Genom BRIN, KST Soekarno Cibinong", "BRIN Genome Sequencing Laboratory instruments, KST Soekarno Cibinong")}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="flex flex-1 flex-col justify-between p-6 sm:p-7">
            <div>
              <p className="eyebrow mb-2.5 text-jade">{t("Lab unggulan", "Featured lab")}</p>
              <h3 className="text-[22px] font-bold leading-tight">Laboratorium Sekuensing Genom BRIN</h3>
              <p className="mt-1.5 flex items-start gap-1.5 text-[13.5px] text-white/65">
                <MapPin size={14} className="mt-0.5 shrink-0" />
                KST Soekarno, Cibinong, Bogor
              </p>
              <p className="mt-3.5 text-[14.5px] leading-relaxed text-white/75">
                {t(
                  "Belum memiliki sekuens FASTA? Ajukan sekuensing sampel Anda melalui ELSA BRIN, lalu cocokkan hasilnya di BIO.",
                  "No FASTA sequence yet? Request sequencing of your sample through ELSA BRIN, then match the result in BIO.",
                )}
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <a href="https://elsa.brin.go.id" target="_blank" rel="noopener noreferrer" className="btn-emerald-sm">
                ELSA BRIN
                <ArrowUpRight size={14} />
              </a>
              <a href={ELSA_NEWS} target="_blank" rel="noopener noreferrer" className="btn-ghost-light !px-3.5 !py-2 text-[13px]">
                {t("Berita BRIN", "BRIN news")}
              </a>
              <Link href="/layanan-genom" className="btn-ghost-light !px-3.5 !py-2 text-[13px]">
                {t(`Semua ${c ? fmtInt(c.genomic_labs, lang) : ""} lab`.replace("  ", " "), `All ${c ? fmtInt(c.genomic_labs, lang) : ""} labs`.replace("  ", " "))}
              </Link>
            </div>
          </div>
        </article>

        {/* BRIN RIN */}
        <article className="flex flex-col rounded-[10px] border border-forest/[0.14] bg-white p-6 sm:p-8">
          <p className="eyebrow mb-3 text-brand">BRIN RIN</p>
          <h3 className="text-[22px] font-bold leading-tight">
            {t("Repositori data riset nasional", "National research data repository")}
          </h3>
          <p className="mt-2 text-[14.5px] text-forest/70">
            {c
              ? t(`${fmtInt(c.brin_datasets, lang)} dataset tersimpan di BIO; kueri langsung tersedia di Data RI.`, `${fmtInt(c.brin_datasets, lang)} datasets stored in BIO; live querying is available in Indonesian data.`)
              : t("Dataset genomik dan biodiversitas dari data.brin.go.id.", "Genomic and biodiversity datasets from data.brin.go.id.")}
          </p>
          <ul className="mt-5 flex-1 divide-y divide-forest/[0.1] border-t border-forest/[0.14]">
            {datasets === null && !failed &&
              [0, 1, 2].map((i) => (
                <li key={i} className="py-3.5">
                  <div className="h-4 w-4/5 animate-pulse rounded bg-forest/[0.08]" />
                  <div className="mt-2 h-3 w-1/3 animate-pulse rounded bg-forest/[0.06]" />
                </li>
              ))}
            {failed && (
              <li className="py-4 text-[14px] text-forest/60">
                {t("Daftar dataset tidak dapat dimuat saat ini.", "The dataset list could not be loaded right now.")}
              </li>
            )}
            {datasets?.map((d) => (
              <li key={d.global_id} className="py-3.5">
                <a
                  href={safeUrl(d.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="line-clamp-2 text-[14.5px] font-semibold leading-snug transition-colors hover:text-brand"
                >
                  {d.title}
                </a>
                <p className="num-mono mt-1 text-[11px] text-forest/50">
                  {d.publisher ? `${d.publisher} · ` : ""}
                  {fmtDate(d.published_at, lang)}
                </p>
              </li>
            ))}
          </ul>
          <Link href="/data-ri" className="btn-outline mt-5 self-start">
            {t("Buka Data RI", "Open Indonesian data")}
          </Link>
        </article>
      </div>
    </section>
  );
}
