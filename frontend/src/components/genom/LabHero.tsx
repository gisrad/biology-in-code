"use client";

import { useI18n } from "@/lib/i18n";
import { safeUrl } from "@/lib/format";
import type { GenomicLab } from "@/lib/types";
import { AddressRow, LabPhoto, PhotoCredit } from "./LabCard";

export default function LabHero({ lab }: { lab: GenomicLab }) {
  const { t, lang } = useI18n();
  const portal = safeUrl(lab.service_portal_url);
  const news = safeUrl(lab.news_reference_url);
  const services = lang === "en" ? lab.services_en : lab.services_id;

  return (
    <section className="bg-forest text-white">
      <div className="mx-auto grid max-w-[1320px] gap-8 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-12">
        <div className="min-w-0">
          <p className="eyebrow !text-jade">{t("Layanan Genom · Unggulan", "Genome services · Featured")}</p>
          <h1 className="mt-3 break-words text-[30px] font-semibold leading-[1.15] tracking-tight sm:text-[40px]">{lab.name}</h1>
          <p className="mt-2 text-[14px] text-white/60">{[lab.city, lab.country].filter(Boolean).join(", ")}</p>
          {services ? <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-white/75">{services}</p> : null}
          {lab.platforms && lab.platforms.length > 0 ? (
            <ul className="mt-4 flex flex-wrap gap-1.5">
              {lab.platforms.map((p) => (
                <li key={p} className="num-mono rounded-[3px] border border-white/[0.16] px-1.5 py-0.5 text-[11.5px] text-white/75">
                  {p}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            {portal ? (
              <a href={portal} target="_blank" rel="noopener noreferrer" className="btn-emerald justify-center">
                {t("Ajukan layanan di ELSA BRIN", "Request a service at ELSA BRIN")}
              </a>
            ) : null}
            {news ? (
              <a href={news} target="_blank" rel="noopener noreferrer" className="text-[14px] font-medium text-white/80 underline underline-offset-4 hover:text-white">
                {t("Baca berita BRIN", "Read the BRIN news")}
              </a>
            ) : null}
          </div>
          <div className="mt-7 max-w-xl border-t border-white/[0.12] pt-5">
            <AddressRow lab={lab} dark />
          </div>
        </div>
        <figure className="min-w-0">
          <div className="overflow-hidden rounded-[8px] border border-white/[0.12]">
            <LabPhoto lab={lab} className="aspect-video w-full" />
          </div>
          <figcaption className="mt-2">
            <PhotoCredit lab={lab} dark />
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
