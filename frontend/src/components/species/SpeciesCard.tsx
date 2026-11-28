"use client";

import Link from "next/link";
import { IucnBadge } from "@/components/ui/Badges";
import { BIOREGION_COLOR, fmtInt, isTrue } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { SpeciesItem } from "@/lib/types";
import Photo from "./Photo";

export default function SpeciesCard({ s }: { s: SpeciesItem }) {
  const { t, lang } = useI18n();
  const name = s.common_name_id || s.scientific_name;
  const enName = lang === "en" && s.common_name_en ? s.common_name_en : name;
  return (
    <Link
      href={`/spesies?id=${encodeURIComponent(s.slug)}`}
      className="card group flex min-w-0 flex-col overflow-hidden transition-colors hover:border-brand"
    >
      <Photo
        src={s.primary_photo_thumb || s.primary_photo_url}
        alt={t(`Foto ${name} (${s.scientific_name})`, `Photo of ${enName} (${s.scientific_name})`)}
        label={t("Foto belum tersedia", "Photo unavailable")}
        imgClassName="transition-transform duration-500 group-hover:scale-[1.03]"
      />
      <div className="flex flex-1 flex-col p-3.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 text-[15px] font-bold leading-snug tracking-tight">{enName}</h3>
          <IucnBadge status={s.iucn_status} lang={lang} className="shrink-0" />
        </div>
        <p className="sci mt-0.5 truncate text-[13px] text-forest/65">{s.scientific_name}</p>
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-[12px] text-forest/65">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: BIOREGION_COLOR[s.bioregion] ?? "#6b7280" }}
              aria-hidden
            />
            {s.bioregion}
          </span>
          {isTrue(s.endemic) && <span className="font-semibold text-brand">{t("Endemik", "Endemic")}</span>}
          <span className="num-mono ml-auto">
            {fmtInt(s.occurrence_count, lang)} {t("catatan", "records")}
          </span>
        </div>
        {isTrue(s.has_barcode) && s.accession && (
          <p className="num-mono mt-1.5 truncate border-t border-forest/[0.14] pt-1.5 text-[11px] text-forest/60">
            {t("Barkode", "Barcode")} {s.gene ? `${s.gene} · ` : ""}
            {s.accession}
          </p>
        )}
      </div>
    </Link>
  );
}

export function SpeciesCardSkeleton() {
  return (
    <div className="card overflow-hidden" aria-hidden>
      <div className="aspect-[4/3] animate-pulse bg-forest/[0.07]" />
      <div className="space-y-2 p-3.5">
        <div className="h-4 w-3/4 animate-pulse rounded bg-forest/[0.08]" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-forest/[0.06]" />
        <div className="h-3 w-2/3 animate-pulse rounded bg-forest/[0.06]" />
      </div>
    </div>
  );
}
