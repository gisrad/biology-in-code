"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { BIOREGION_COLOR, fmtInt, isTrue } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { SpeciesItem } from "@/lib/types";
import { IucnBadge } from "@/components/ui/Badges";

export default function SpeciesShowcase() {
  const { lang, t } = useI18n();
  const [items, setItems] = useState<SpeciesItem[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    api
      .species({ sort: "occurrences", limit: 8 }, ac.signal)
      .then((r) => setItems(r.items))
      .catch(() => {
        if (!ac.signal.aborted) setFailed(true);
      });
    return () => ac.abort();
  }, []);

  return (
    <section className="mx-auto max-w-[1320px] px-5 py-20 sm:px-8 lg:py-28" aria-labelledby="showcase-h">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow mb-3 text-brand">{t("Biodiversitas berfoto", "Photographed biodiversity")}</p>
          <h2 id="showcase-h" className="max-w-xl text-[clamp(1.9rem,3.4vw,2.75rem)] font-bold leading-[1.05]">
            {t("Foto lapangan nyata,", "Real field photos,")}
            <br />
            {t("bukan ilustrasi.", "not illustrations.")}
          </h2>
        </div>
        <Link href="/spesies" className="btn-outline self-start">
          {t("Lihat semua spesies", "View all species")}
        </Link>
      </div>

      {failed && (
        <p className="mt-10 rounded-[6px] border border-forest/[0.14] bg-white px-5 py-4 text-[14.5px] text-forest/70">
          {t(
            "API tidak terjangkau, sehingga katalog tidak dapat dimuat. Coba muat ulang halaman.",
            "The API is unreachable, so the catalogue could not be loaded. Try reloading the page.",
          )}
        </p>
      )}

      <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {(items ?? Array.from({ length: failed ? 0 : 8 })).map((s, i) => {
          if (!s) {
            return (
              <li key={i} className="overflow-hidden rounded-[8px] border border-forest/[0.14] bg-white">
                <div className="aspect-[4/3] animate-pulse bg-forest/[0.06]" />
                <div className="space-y-2 p-4">
                  <div className="h-4 w-2/3 rounded bg-forest/[0.08]" />
                  <div className="h-3 w-1/2 rounded bg-forest/[0.06]" />
                </div>
              </li>
            );
          }
          const sp = s as SpeciesItem;
          return (
            <li key={sp.slug} className="monograph-enter" style={{ animationDelay: `${(i % 8) * 40}ms` }}>
              <Link
                href={`/spesies?id=${encodeURIComponent(sp.slug)}`}
                className="group block overflow-hidden rounded-[8px] border border-forest/[0.14] bg-white transition-shadow hover:shadow-[0_18px_34px_-18px_rgba(4,36,25,0.35)]"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-forest/[0.06]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={sp.primary_photo_thumb || sp.primary_photo_url}
                    alt={`${sp.common_name_id} (${sp.scientific_name})`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                    onError={(e) => {
                      e.currentTarget.style.visibility = "hidden";
                    }}
                  />
                  <span
                    className="absolute left-3 top-3 h-2.5 w-2.5 rounded-full ring-2 ring-white"
                    style={{ backgroundColor: BIOREGION_COLOR[sp.bioregion] }}
                    title={sp.bioregion}
                    aria-hidden
                  />
                </div>
                <div className="p-4">
                  <h3 className="text-[16.5px] font-bold leading-tight">{sp.common_name_id}</h3>
                  <p className="sci mt-0.5 text-[13.5px] text-forest/70">{sp.scientific_name}</p>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <IucnBadge status={sp.iucn_status} lang={lang} />
                      {isTrue(sp.endemic) && (
                        <span className="eyebrow !text-[10px] text-brand">{t("Endemik", "Endemic")}</span>
                      )}
                    </span>
                    <span className="num-mono text-[11.5px] text-forest/55">{fmtInt(sp.occurrence_count, lang)} GBIF</span>
                  </div>
                  {sp.primary_photo_attribution && (
                    <p className="mt-2.5 truncate text-[11px] text-forest/45" title={sp.primary_photo_attribution}>
                      © {sp.primary_photo_attribution}
                      {sp.primary_photo_license ? ` · ${sp.primary_photo_license}` : ""}
                    </p>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
