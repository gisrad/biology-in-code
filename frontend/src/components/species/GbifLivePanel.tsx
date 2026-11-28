"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, Search } from "lucide-react";
import { api } from "@/lib/api";
import { fmtDate, fmtInt, safeUrl } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { GbifLiveItem } from "@/lib/types";
import Photo from "./Photo";

export default function GbifLivePanel({ initialQuery = "" }: { initialQuery?: string }) {
  const { t, lang } = useI18n();
  const [q, setQ] = useState(initialQuery);
  const [submitted, setSubmitted] = useState("");
  const [items, setItems] = useState<GbifLiveItem[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const acRef = useRef<AbortController | null>(null);

  const run = (query: string) => {
    const term = query.trim();
    if (term.length < 2) return;
    acRef.current?.abort();
    const ac = new AbortController();
    acRef.current = ac;
    setSubmitted(term);
    setLoading(true);
    setError(false);
    api
      .gbifLive(term, 24, ac.signal)
      .then((r) => {
        setItems(r.items ?? []);
        setTotal(typeof r.total === "number" ? r.total : null);
        setLoading(false);
      })
      .catch(() => {
        if (ac.signal.aborted) return;
        setItems([]);
        setTotal(null);
        setError(true);
        setLoading(false);
      });
  };

  useEffect(() => {
    if (initialQuery.trim().length >= 2) run(initialQuery);
    return () => acRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(q);
        }}
        className="flex flex-col gap-2 sm:flex-row"
        role="search"
      >
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{t("Nama takson", "Taxon name")}</span>
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-forest/45" aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("Nama takson, mis. Rafflesia arnoldii", "Taxon name, e.g. Rafflesia arnoldii")}
            className="h-11 w-full rounded-[5px] border border-forest/[0.14] bg-white pl-9 pr-3 text-[15px] outline-none focus:border-brand"
          />
        </label>
        <button type="submit" className="btn-emerald justify-center !py-0 h-11" disabled={q.trim().length < 2 || loading}>
          {loading ? t("Mencari…", "Searching…") : t("Cari di GBIF", "Search GBIF")}
        </button>
      </form>
      <p className="mt-3 max-w-3xl text-[13px] leading-relaxed text-forest/65">
        {t(
          "Kueri langsung ke GBIF untuk catatan di Indonesia. Hasil tidak disimpan di katalog dan dapat memuat takson di luar katalog.",
          "Live query to GBIF for records in Indonesia. Results are not stored in the catalogue and may include taxa outside it.",
        )}
      </p>

      <div className="mt-6" aria-live="polite">
        {loading && (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4" aria-hidden>
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="aspect-[4/5] animate-pulse rounded-[8px] bg-forest/[0.06]" />
            ))}
          </div>
        )}
        {!loading && error && (
          <div className="card border-[#E11D48]/30 p-5 text-[14px]">
            <p className="font-semibold">{t("GBIF tidak dapat dijangkau saat ini.", "GBIF cannot be reached right now.")}</p>
            <p className="mt-1 text-forest/65">
              {t("Layanan perantara atau GBIF sedang bermasalah. Coba lagi sebentar lagi.", "The proxy or GBIF is having trouble. Please try again shortly.")}
            </p>
            <button type="button" className="btn-outline mt-3" onClick={() => run(submitted || q)}>
              {t("Coba lagi", "Retry")}
            </button>
          </div>
        )}
        {!loading && !error && submitted && items.length === 0 && (
          <p className="card p-5 text-[14px] text-forest/70">
            {t(`Tidak ada catatan GBIF Indonesia untuk “${submitted}”.`, `No GBIF Indonesia records for “${submitted}”.`)}
          </p>
        )}
        {!loading && !error && items.length > 0 && (
          <>
            <p className="mb-4 text-[13px] text-forest/65">
              {t("Menampilkan", "Showing")} <span className="num-mono">{fmtInt(items.length, lang)}</span>
              {total ? (
                <>
                  {" "}
                  {t("dari", "of")} <span className="num-mono">{fmtInt(total, lang)}</span>
                </>
              ) : null}{" "}
              {t(`catatan untuk “${submitted}”`, `records for “${submitted}”`)}
            </p>
            <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
              {items.map((o) => (
                <li key={o.gbif_id} className="card flex min-w-0 flex-col overflow-hidden">
                  <Photo
                    src={o.image_url}
                    alt={t(`Foto catatan ${o.scientific_name}`, `Photo of record ${o.scientific_name}`)}
                    label={t("Tanpa foto di GBIF", "No photo on GBIF")}
                  />
                  <div className="flex flex-1 flex-col p-3.5">
                    <p className="sci truncate text-[14px] font-semibold">{o.scientific_name}</p>
                    <p className="mt-1 text-[12px] leading-snug text-forest/65">
                      {[o.stateProvince, fmtDate(o.eventDate, lang) !== "—" ? fmtDate(o.eventDate, lang) : null]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </p>
                    {o.institutionCode && <p className="num-mono mt-0.5 truncate text-[11px] text-forest/55">{o.institutionCode}</p>}
                    {safeUrl(o.occurrence_url) && (
                      <a
                        href={safeUrl(o.occurrence_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-auto inline-flex items-center gap-1 pt-3 text-[12.5px] font-semibold text-brand hover:underline"
                      >
                        {t("Buka di GBIF", "Open on GBIF")} <ExternalLink size={12} aria-hidden />
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
        {!loading && !error && !submitted && (
          <p className="card p-5 text-[14px] text-forest/65">
            {t("Masukkan nama ilmiah atau nama takson untuk memulai.", "Enter a scientific or taxon name to start.")}
          </p>
        )}
      </div>
    </div>
  );
}
