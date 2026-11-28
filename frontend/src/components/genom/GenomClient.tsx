"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { LAB_REGION_LABEL, fmtInt, isTrue } from "@/lib/format";
import type { GenomicLab, LabRegion } from "@/lib/types";
import { EmptyBlock, ErrorBlock, LoadingBlock, errMsg } from "@/components/data-ri/shared";
import LabHero from "./LabHero";
import { LabCard } from "./LabCard";

type RegionFilter = "" | LabRegion;
const REGIONS: RegionFilter[] = ["", "ID", "ASEAN", "GLOBAL"];

export default function GenomClient() {
  const { t, lang } = useI18n();
  const [labs, setLabs] = useState<GenomicLab[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [region, setRegion] = useState<RegionFilter>("");
  const [platform, setPlatform] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    const ac = new AbortController();
    api
      .labs({}, ac.signal)
      .then((r) => setLabs(r.items ?? []))
      .catch((e) => {
        if (ac.signal.aborted) return;
        setErr(errMsg(e));
      });
    return () => ac.abort();
  }, []);

  const sorted = useMemo(
    () => (labs ? [...labs].sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999)) : []),
    [labs],
  );
  const featured = useMemo(
    () => sorted.find((l) => isTrue(l.is_featured)) ?? sorted.find((l) => l.sort_order === 1) ?? null,
    [sorted],
  );
  const platforms = useMemo(() => {
    const s = new Set<string>();
    sorted.forEach((l) => (l.platforms ?? []).forEach((p) => s.add(p)));
    return [...s].sort((a, b) => a.localeCompare(b));
  }, [sorted]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return sorted.filter((l) => {
      if (region && l.region !== region) return false;
      if (platform && !(l.platforms ?? []).includes(platform)) return false;
      if (needle) {
        const hay = [l.name, l.short_name, l.city, l.country, l.services_id, l.services_en, ...(l.platforms ?? [])]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [sorted, region, platform, q]);

  const countFor = (r: RegionFilter) => (r ? sorted.filter((l) => l.region === r).length : sorted.length);

  return (
    <>
      {featured ? (
        <LabHero lab={featured} />
      ) : (
        <section className="bg-forest text-white">
          <div className="mx-auto max-w-[1320px] px-5 py-12 sm:px-8 sm:py-16">
            <p className="eyebrow !text-jade">{t("Layanan Genom", "Genome services")}</p>
            <h1 className="mt-3 max-w-3xl text-[30px] font-semibold leading-[1.15] tracking-tight sm:text-[40px]">
              {t("Direktori laboratorium sekuensing genom", "Genome sequencing laboratory directory")}
            </h1>
            <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-white/70">
              {t("Laboratorium di Indonesia, ASEAN, dan internasional dengan alamat dan tautan layanan resmi.", "Laboratories in Indonesia, ASEAN and worldwide with official addresses and service links.")}
            </p>
          </div>
        </section>
      )}

      <section className="bg-canvas">
        <div className="mx-auto max-w-[1320px] px-5 py-8 sm:px-8 sm:py-10">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-[22px] font-semibold tracking-tight text-forest">
                {t("Semua laboratorium", "All laboratories")}
              </h2>
              <p className="mt-1 text-[14px] text-forest/65">
                {t("Fasilitas sekuensing dan DNA barcoding dengan alamat fisik dan portal layanan.", "Sequencing and DNA barcoding facilities with street addresses and service portals.")}
              </p>
            </div>
            {labs ? <p className="num-mono text-[12px] text-forest/55">{fmtInt(filtered.length, lang)} / {fmtInt(sorted.length, lang)}</p> : null}
          </div>

          <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label={t("Filter wilayah", "Region filter")}>
              {REGIONS.map((r) => (
                <button
                  key={r || "all"}
                  onClick={() => setRegion(r)}
                  aria-pressed={region === r}
                  className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                    region === r ? "border-forest bg-forest text-white" : "border-forest/[0.14] bg-white text-forest/70 hover:border-forest/40"
                  }`}
                >
                  {r ? (lang === "en" ? LAB_REGION_LABEL[r].en : LAB_REGION_LABEL[r].id) : t("Semua", "All")}
                  {labs ? <span className="num-mono ml-1.5 text-[11.5px] opacity-60">{countFor(r)}</span> : null}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                aria-label={t("Filter platform", "Platform filter")}
                className="rounded-[6px] border border-forest/[0.14] bg-white px-3 py-2 text-[14px] text-forest outline-none focus:border-brand"
              >
                <option value="">{t("Semua platform", "All platforms")}</option>
                {platforms.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <label className="relative block w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-forest/40" aria-hidden />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t("Cari lab, kota, platform…", "Search lab, city, platform…")}
                  aria-label={t("Cari laboratorium", "Search laboratories")}
                  className="w-full rounded-[6px] border border-forest/[0.14] bg-white py-2 pl-9 pr-3 text-[14px] outline-none focus:border-brand"
                />
              </label>
            </div>
          </div>

          <div className="mt-6">
            {err ? (
              <ErrorBlock
                title={t("API belum dapat dijangkau. Daftar laboratorium tidak ditampilkan.", "API unreachable. Laboratory list not shown.")}
                detail={err}
              />
            ) : !labs ? (
              <LoadingBlock label={t("Memuat laboratorium…", "Loading laboratories…")} />
            ) : filtered.length === 0 ? (
              <EmptyBlock>{t("Tidak ada laboratorium yang cocok dengan filter.", "No laboratories match the filters.")}</EmptyBlock>
            ) : (
              <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {filtered.map((l) => (
                  <LabCard key={l.slug} lab={l} />
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
