"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, ArrowUpRight, Search } from "lucide-react";
import { DnaTrace } from "./ArchipelagoArt";
import DnaArchipelagoMorph from "./DnaArchipelagoMorph";
import { BIO_MODULES } from "@/lib/modules";
import { useI18n } from "@/lib/i18n";

const STRIP_IDS = ["spesies", "peta", "identifikasi", "edna", "data-ri", "layanan-genom"];
const STRIP = STRIP_IDS.map((id) => BIO_MODULES.find((m) => m.id === id)!).filter(Boolean);

export default function Hero() {
  const { lang, t } = useI18n();
  const router = useRouter();
  const [q, setQ] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = q.trim();
    router.push(v ? `/spesies?q=${encodeURIComponent(v)}` : "/spesies");
  };

  return (
    <section className="mx-auto max-w-[1320px] px-3 pt-3 sm:px-5 sm:pt-4">
      <div className="relative overflow-hidden rounded-[10px] bg-forest text-white">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(60% 70% at 78% 20%, rgba(4,120,87,0.55) 0%, rgba(4,120,87,0.12) 45%, transparent 70%), radial-gradient(40% 50% at 10% 100%, rgba(16,185,129,0.14), transparent 70%)",
          }}
        />
        <div aria-hidden className="coord-grid pointer-events-none absolute inset-0 opacity-70" />

        <div className="relative grid gap-10 px-6 pb-12 pt-14 sm:px-10 lg:grid-cols-[1.02fr_1fr] lg:gap-8 lg:px-14 lg:pb-16 lg:pt-20">
          <div className="flex flex-col justify-center">
            <p className="eyebrow mb-6 flex items-center gap-2.5 text-jade">
              <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-glow" aria-hidden />
              {t("Atlas biodiversitas Indonesia", "Indonesian biodiversity atlas")}
            </p>
            <h1 className="text-[clamp(2.5rem,5vw,3.5rem)] font-bold leading-[1.0] tracking-[-0.03em]">
              {lang === "en" ? (
                <>
                  From DNA sequence
                  <br />
                  to the map of life in
                  <br />
                  <span className="text-jade">the Archipelago.</span>
                </>
              ) : (
                <>
                  Dari sekuens DNA
                  <br />
                  ke peta kehidupan
                  <br />
                  <span className="text-jade">Nusantara.</span>
                </>
              )}
            </h1>
            <p className="mt-6 max-w-[34rem] text-[17px] leading-relaxed text-white/75">
              {t(
                "Spesies berfoto, barkode asli dari NCBI GenBank, catatan lapangan GBIF Indonesia, dan peta wilayah yang paling kurang disampel.",
                "Photographed species, genuine NCBI GenBank barcodes, GBIF Indonesia field records, and a map of the least-sampled regions.",
              )}
            </p>

            <form onSubmit={submit} role="search" className="mt-8 flex max-w-[34rem] items-stretch overflow-hidden rounded-[6px] border border-white/[0.18] bg-white/[0.06] focus-within:border-glow">
              <label htmlFor="hero-q" className="sr-only">
                {t("Cari spesies, famili, atau dataset", "Search species, family, or dataset")}
              </label>
              <span className="flex items-center pl-4 text-white/50" aria-hidden>
                <Search size={17} />
              </span>
              <input
                id="hero-q"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("Cari spesies Indonesia, famili, atau dataset…", "Search Indonesian species, family, or dataset…")}
                className="min-w-0 flex-1 bg-transparent px-3 py-3.5 text-[15px] text-white placeholder:text-white/40 focus:outline-none"
              />
              <button type="submit" className="btn-emerald !rounded-none !px-5 !py-0 text-[14px]">
                {t("Cari", "Search")}
              </button>
            </form>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link href="/peta" className="btn-emerald">
                {t("Buka peta", "Open map")}
                <span className="btn-emerald-badge">
                  <ArrowUpRight size={15} strokeWidth={2.6} />
                </span>
              </Link>
              <Link href="/identifikasi" className="btn-ghost-light">
                {t("Cocokkan sekuens", "Match a sequence")}
                <ArrowRight size={16} />
              </Link>
            </div>
          </div>

          <div className="relative">
            <div className="rounded-[8px] border border-white/[0.14] bg-[#031c14]/80 p-3 backdrop-blur-sm sm:p-4">
              <DnaArchipelagoMorph />
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                <Legend color="#34D399" label="Sundaland" />
                <Legend color="#5EEAD4" label="Wallacea" />
                <Legend color="#FCD34D" label="Sahul" />
                <Legend color="#F59E0B" label={t("Celah sampling (ilustrasi)", "Sampling gap (illustrative)")} hex />
              </div>
            </div>

            <div className="relative ml-auto mt-3 w-full rounded-[8px] border border-white/[0.14] bg-forest/95 p-3.5 shadow-[0_24px_48px_-20px_rgba(0,0,0,0.6)] sm:w-[80%]">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="eyebrow !text-[10.5px] text-white/60">{t("Kromatogram", "Chromatogram")}</span>
                <span className="eyebrow !text-[10.5px] text-white/45">{t("Ilustrasi", "Illustration")}</span>
              </div>
              <DnaTrace className="h-auto w-full" />
            </div>
          </div>
        </div>

        <ul className="relative grid grid-cols-2 border-t border-white/[0.14] sm:grid-cols-3 lg:grid-cols-6">
          {STRIP.map((m, i) => (
            <li
              key={m.id}
              className={`${i > 0 ? "lg:border-l lg:border-white/[0.14]" : ""} ${
                i % 2 === 1 ? "border-l border-white/[0.14] sm:border-l-0" : ""
              } ${i > 1 ? "border-t border-white/[0.14] lg:border-t-0" : ""} ${
                i % 3 !== 0 ? "sm:border-l sm:border-white/[0.14]" : ""
              }`}
            >
              <Link href={m.href} className="group flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-white/[0.05]">
                <span className="text-[13.5px] font-semibold text-white/90">{lang === "en" ? m.labelEn : m.labelId}</span>
                <ArrowUpRight size={14} className="text-white/35 transition-colors group-hover:text-jade" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Legend({ color, label, hex = false }: { color: string; label: string; hex?: boolean }) {
  return (
    <span className="eyebrow flex items-center gap-1.5 !text-[10px] text-white/65">
      <span
        className={`inline-block h-2 w-2 ${hex ? "" : "rounded-full"}`}
        style={{ backgroundColor: color, clipPath: hex ? "polygon(25% 5%,75% 5%,100% 50%,75% 95%,25% 95%,0 50%)" : undefined }}
        aria-hidden
      />
      {label}
    </span>
  );
}
