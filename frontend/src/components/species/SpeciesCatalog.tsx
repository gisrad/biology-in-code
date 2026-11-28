"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { BIOREGIONS, fmtInt } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Bioregion, Kingdom, SpeciesItem } from "@/lib/types";
import GbifLivePanel from "./GbifLivePanel";
import SpeciesCard, { SpeciesCardSkeleton } from "./SpeciesCard";

const PAGE = 24;
type Sort = "occurrences" | "name" | "endemic";
type Mode = "catalog" | "gbif";

const selectCls =
  "h-10 w-full rounded-[5px] border border-forest/[0.14] bg-white px-2.5 text-[14px] outline-none focus:border-brand";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="eyebrow mb-1 block !text-[10.5px] text-forest/60">{label}</span>
      {children}
    </label>
  );
}

export default function SpeciesCatalog() {
  const { t, lang } = useI18n();
  const sp = useSearchParams();

  const [mode, setMode] = useState<Mode>(sp.get("mode") === "gbif" ? "gbif" : "catalog");
  const [qInput, setQInput] = useState(sp.get("q") ?? "");
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [kingdom, setKingdom] = useState<Kingdom | "">((sp.get("kingdom") as Kingdom) || "");
  const [bioregion, setBioregion] = useState<Bioregion | "">((sp.get("bioregion") as Bioregion) || "");
  const [iucn, setIucn] = useState(sp.get("iucn") ?? "");
  const [endemic, setEndemic] = useState(sp.get("endemic") === "1");
  const [barcode, setBarcode] = useState(sp.get("has_barcode") === "1");
  const [sort, setSort] = useState<Sort>((sp.get("sort") as Sort) || "occurrences");

  const [items, setItems] = useState<SpeciesItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const [error, setError] = useState(false);
  const [tick, setTick] = useState(0);
  const lastWrittenQ = useRef<string | null>(null);

  // Debounce pencarian teks.
  useEffect(() => {
    const id = setTimeout(() => setQ(qInput.trim()), 350);
    return () => clearTimeout(id);
  }, [qInput]);

  // Ikuti perubahan ?q= dari luar (mis. pencarian di beranda).
  const urlQ = sp.get("q") ?? "";
  useEffect(() => {
    if (urlQ === lastWrittenQ.current) return;
    setQInput(urlQ);
    setQ(urlQ.trim());
  }, [urlQ]);

  // Sinkronkan filter ke URL tanpa memicu navigasi.
  useEffect(() => {
    const p = new URLSearchParams();
    if (mode === "gbif") p.set("mode", "gbif");
    if (q) p.set("q", q);
    if (mode === "catalog") {
      if (kingdom) p.set("kingdom", kingdom);
      if (bioregion) p.set("bioregion", bioregion);
      if (iucn) p.set("iucn", iucn);
      if (endemic) p.set("endemic", "1");
      if (barcode) p.set("has_barcode", "1");
      if (sort !== "occurrences") p.set("sort", sort);
    }
    lastWrittenQ.current = q;
    const s = p.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${s ? `?${s}` : ""}`);
  }, [mode, q, kingdom, bioregion, iucn, endemic, barcode, sort]);

  const baseParams = useCallback(
    () => ({
      q: q || undefined,
      kingdom,
      bioregion,
      iucn: iucn || undefined,
      endemic: endemic ? (1 as const) : ("" as const),
      has_barcode: barcode ? (1 as const) : ("" as const),
      sort,
      limit: PAGE,
    }),
    [q, kingdom, bioregion, iucn, endemic, barcode, sort],
  );

  useEffect(() => {
    if (mode !== "catalog") return;
    const ac = new AbortController();
    setLoading(true);
    setError(false);
    setMoreError(false);
    api
      .species({ ...baseParams(), offset: 0 }, ac.signal)
      .then((r) => {
        setItems(r.items ?? []);
        setTotal(r.total ?? r.items?.length ?? 0);
        setLoading(false);
      })
      .catch(() => {
        if (ac.signal.aborted) return;
        setItems([]);
        setTotal(0);
        setError(true);
        setLoading(false);
      });
    return () => ac.abort();
  }, [mode, baseParams, tick]);

  const loadMore = () => {
    setLoadingMore(true);
    setMoreError(false);
    api
      .species({ ...baseParams(), offset: items.length })
      .then((r) => {
        setItems((prev) => {
          const seen = new Set(prev.map((x) => x.slug));
          return [...prev, ...(r.items ?? []).filter((x) => !seen.has(x.slug))];
        });
        if (typeof r.total === "number") setTotal(r.total);
        setLoadingMore(false);
      })
      .catch(() => {
        setMoreError(true);
        setLoadingMore(false);
      });
  };

  const activeCount =
    (q ? 1 : 0) + (kingdom ? 1 : 0) + (bioregion ? 1 : 0) + (iucn ? 1 : 0) + (endemic ? 1 : 0) + (barcode ? 1 : 0);
  const reset = () => {
    setQInput("");
    setQ("");
    setKingdom("");
    setBioregion("");
    setIucn("");
    setEndemic(false);
    setBarcode(false);
    setSort("occurrences");
  };

  const tabCls = (on: boolean) =>
    `h-10 rounded-[5px] px-4 text-[14px] font-semibold transition-colors ${
      on ? "bg-forest text-white" : "border border-forest/[0.14] bg-white text-forest hover:border-brand"
    }`;

  return (
    <div>
      <header className="border-b border-forest/[0.14] bg-white">
        <div className="mx-auto max-w-[1320px] px-5 py-10 sm:px-8 sm:py-12">
          <p className="eyebrow text-brand">{t("Katalog", "Catalogue")}</p>
          <h1 className="mt-2 text-[clamp(1.9rem,3.6vw,2.8rem)] font-extrabold leading-[1.08]">
            {t("Spesies Indonesia", "Species of Indonesia")}
          </h1>
          <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-forest/70">
            {t(
              "Setiap spesies punya foto lapangan, catatan georeferensi GBIF Indonesia, dan barkode DNA NCBI GenBank bila tersedia.",
              "Every species has a field photo, georeferenced GBIF Indonesia records, and an NCBI GenBank DNA barcode where available.",
            )}
          </p>
          <div className="mt-6 flex flex-wrap gap-2" role="tablist" aria-label={t("Sumber pencarian", "Search source")}>
            <button type="button" role="tab" aria-selected={mode === "catalog"} className={tabCls(mode === "catalog")} onClick={() => setMode("catalog")}>
              {t("Katalog", "Catalogue")}
            </button>
            <button type="button" role="tab" aria-selected={mode === "gbif"} className={tabCls(mode === "gbif")} onClick={() => setMode("gbif")}>
              {t("Cari Langsung di GBIF Indonesia", "Live Search on GBIF Indonesia")}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1320px] px-5 py-8 sm:px-8 sm:py-10">
        {mode === "gbif" ? (
          <GbifLivePanel initialQuery={q} />
        ) : (
          <>
            <div className="card p-4">
              <label className="relative block">
                <span className="sr-only">{t("Cari spesies", "Search species")}</span>
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-forest/45" aria-hidden />
                <input
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                  placeholder={t("Nama lokal, nama ilmiah, atau famili", "Local name, scientific name, or family")}
                  className="h-11 w-full rounded-[5px] border border-forest/[0.14] bg-white pl-9 pr-9 text-[15px] outline-none focus:border-brand"
                />
                {qInput && (
                  <button
                    type="button"
                    onClick={() => setQInput("")}
                    aria-label={t("Hapus pencarian", "Clear search")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-forest/50 hover:text-forest"
                  >
                    <X size={15} />
                  </button>
                )}
              </label>
              <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
                <Field label={t("Kingdom", "Kingdom")}>
                  <select className={selectCls} value={kingdom} onChange={(e) => setKingdom(e.target.value as Kingdom | "")}>
                    <option value="">{t("Semua", "All")}</option>
                    <option value="Plantae">{t("Tumbuhan (Plantae)", "Plants (Plantae)")}</option>
                    <option value="Animalia">{t("Hewan (Animalia)", "Animals (Animalia)")}</option>
                  </select>
                </Field>
                <Field label={t("Bioregion", "Bioregion")}>
                  <select className={selectCls} value={bioregion} onChange={(e) => setBioregion(e.target.value as Bioregion | "")}>
                    <option value="">{t("Semua", "All")}</option>
                    {BIOREGIONS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="IUCN">
                  <select className={selectCls} value={iucn} onChange={(e) => setIucn(e.target.value)}>
                    <option value="">{t("Semua", "All")}</option>
                    {["CR", "EN", "VU", "NT", "LC", "DD"].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Urutkan", "Sort")}>
                  <select className={selectCls} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                    <option value="occurrences">{t("Catatan terbanyak", "Most records")}</option>
                    <option value="name">{t("Nama (A–Z)", "Name (A–Z)")}</option>
                    <option value="endemic">{t("Endemik dahulu", "Endemic first")}</option>
                  </select>
                </Field>
                <label className="flex h-10 cursor-pointer items-center gap-2 self-end text-[14px]">
                  <input type="checkbox" className="h-4 w-4 accent-[#047857]" checked={endemic} onChange={(e) => setEndemic(e.target.checked)} />
                  {t("Endemik saja", "Endemic only")}
                </label>
                <label className="flex h-10 cursor-pointer items-center gap-2 self-end text-[14px]">
                  <input type="checkbox" className="h-4 w-4 accent-[#047857]" checked={barcode} onChange={(e) => setBarcode(e.target.checked)} />
                  {t("Punya barkode DNA", "Has DNA barcode")}
                </label>
              </div>
            </div>

            <div className="mt-5 flex min-h-[28px] flex-wrap items-center justify-between gap-2 text-[13px] text-forest/65" aria-live="polite">
              <p>
                {loading ? (
                  t("Memuat…", "Loading…")
                ) : error ? null : (
                  <>
                    <span className="num-mono font-semibold text-forest">{fmtInt(total, lang)}</span> {t("spesies", "species")}
                  </>
                )}
              </p>
              {activeCount > 0 && (
                <button type="button" onClick={reset} className="font-semibold text-brand hover:underline">
                  {t("Atur ulang filter", "Reset filters")}
                </button>
              )}
            </div>

            <div className="mt-4">
              {loading ? (
                <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-busy="true">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <SpeciesCardSkeleton key={i} />
                  ))}
                </div>
              ) : error ? (
                <div className="card border-[#E11D48]/30 p-6">
                  <p className="font-semibold">{t("Data spesies belum dapat dimuat.", "Species data could not be loaded.")}</p>
                  <p className="mt-1 max-w-xl text-[14px] text-forest/65">
                    {t(
                      "API katalog tidak merespons. Tidak ada data pengganti yang ditampilkan.",
                      "The catalogue API is not responding. No substitute data is shown.",
                    )}
                  </p>
                  <button type="button" className="btn-outline mt-4" onClick={() => setTick((n) => n + 1)}>
                    {t("Coba lagi", "Retry")}
                  </button>
                </div>
              ) : items.length === 0 ? (
                <div className="card p-6">
                  <p className="font-semibold">{t("Tidak ada spesies yang cocok.", "No matching species.")}</p>
                  <p className="mt-1 text-[14px] text-forest/65">
                    {t(
                      "Longgarkan filter, atau cari langsung di GBIF Indonesia.",
                      "Loosen the filters, or search GBIF Indonesia directly.",
                    )}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {activeCount > 0 && (
                      <button type="button" className="btn-outline" onClick={reset}>
                        {t("Atur ulang filter", "Reset filters")}
                      </button>
                    )}
                    <button type="button" className="btn-outline" onClick={() => setMode("gbif")}>
                      {t("Cari Langsung di GBIF Indonesia", "Live Search on GBIF Indonesia")}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                    {items.map((s) => (
                      <li key={s.slug} className="min-w-0">
                        <SpeciesCard s={s} />
                      </li>
                    ))}
                  </ul>
                  {items.length < total && (
                    <div className="mt-8 flex flex-col items-center gap-2">
                      <button type="button" className="btn-emerald" onClick={loadMore} disabled={loadingMore}>
                        {loadingMore ? t("Memuat…", "Loading…") : t("Muat lebih banyak", "Load more")}
                      </button>
                      <p className="num-mono text-[12px] text-forest/55">
                        {fmtInt(items.length, lang)} / {fmtInt(total, lang)}
                      </p>
                      {moreError && (
                        <p className="text-[13px] text-[#E11D48]">
                          {t("Gagal memuat halaman berikutnya. Coba lagi.", "Could not load the next page. Try again.")}
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
