"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, Menu, X } from "lucide-react";
import { BIO_MODULES } from "@/lib/modules";
import { useI18n } from "@/lib/i18n";

const PRIMARY_NAV = BIO_MODULES.filter((m) => m.nav && m.group === "primary");
const LAB_NAV = BIO_MODULES.filter((m) => m.nav && m.group === "lab");

export function BrandMark({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-baseline gap-2.5 leading-none">
      <span className={`text-[22px] font-bold tracking-[-0.04em] ${light ? "text-white" : "text-forest"}`}>BIO</span>
      <span
        className={`eyebrow !text-[10.5px] !tracking-[0.06em] normal-case ${light ? "text-white/60" : "text-forest/60"}`}
      >
        by transbulent.id
      </span>
    </span>
  );
}

export function LangToggle({ light = false }: { light?: boolean }) {
  const { lang, setLang } = useI18n();
  return (
    <div
      role="group"
      aria-label="Bahasa / Language"
      className={`inline-flex rounded-[5px] border p-0.5 ${light ? "border-white/[0.14]" : "border-forest/[0.14]"}`}
    >
      {(["id", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
          className={`num-mono rounded-[3px] px-2 py-1 text-[11px] font-medium uppercase transition-colors ${
            lang === l
              ? "bg-brand text-white"
              : light
                ? "text-white/65 hover:text-white"
                : "text-forest/60 hover:text-forest"
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [labOpen, setLabOpen] = useState(false);
  const labRef = useRef<HTMLLIElement | null>(null);
  const pathname = usePathname() ?? "/";
  const { lang, t } = useI18n();
  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const onSpecies = active("/spesies");
  const onAnyLab = LAB_NAV.some((m) => active(m.href));

  useEffect(() => {
    setLabOpen(false);
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (labRef.current && !labRef.current.contains(e.target as Node)) {
        setLabOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLabOpen(false);
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const linkCls = (isAct: boolean) =>
    `rounded-[5px] px-3 py-2 text-[13.5px] font-semibold transition-colors hover:bg-canvas hover:text-brand ${
      isAct ? "text-brand" : "text-forest/75"
    }`;

  return (
    <header className="sticky top-0 z-50 border-b border-forest/[0.14] bg-white">
      <nav
        aria-label={t("Navigasi utama", "Main navigation")}
        className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-4 px-5 sm:px-8"
      >
        <Link href="/" aria-label={t("BIO transbulent.id — Beranda", "BIO transbulent.id — Home")} className="shrink-0">
          <BrandMark />
        </Link>

        {/* Clean 5-item desktop navigation */}
        <ul className="hidden items-center gap-0.5 lg:flex">
          {PRIMARY_NAV.slice(0, 2).map((m) => (
            <li key={m.id}>
              <Link href={m.href} aria-current={active(m.href) ? "page" : undefined} className={linkCls(active(m.href))}>
                {lang === "en" ? m.labelEn : m.labelId}
              </Link>
            </li>
          ))}

          <li ref={labRef} className="relative">
            <button
              type="button"
              aria-expanded={labOpen}
              aria-haspopup="menu"
              onClick={() => setLabOpen((v) => !v)}
              className={`inline-flex items-center gap-1 ${linkCls(onAnyLab)}`}
            >
              {t("Lab Bio", "Bio Lab")}
              <ChevronDown size={14} className={`transition-transform ${labOpen ? "rotate-180" : ""}`} aria-hidden />
            </button>
            {labOpen && (
              <div
                role="menu"
                className="absolute left-0 top-full z-50 mt-1.5 w-72 rounded-[8px] border border-forest/[0.16] bg-white p-1.5 shadow-lg"
              >
                {LAB_NAV.map((m) => (
                  <Link
                    key={m.id}
                    role="menuitem"
                    href={m.href}
                    onClick={() => setLabOpen(false)}
                    className={`block rounded-[6px] px-3 py-2.5 transition-colors hover:bg-canvas ${
                      active(m.href) ? "bg-emerald-50/70" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[13.5px] font-semibold ${active(m.href) ? "text-brand" : "text-forest"}`}>
                        {lang === "en" ? m.labelEn : m.labelId}
                      </span>
                      <span className="num-mono text-[10px] text-forest/50">
                        {lang === "en" ? m.badgeEn : m.badgeId}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[11.5px] text-forest/60">
                      {lang === "en" ? m.descEn : m.descId}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </li>

          {PRIMARY_NAV.slice(2).map((m) => (
            <li key={m.id}>
              <Link href={m.href} aria-current={active(m.href) ? "page" : undefined} className={linkCls(active(m.href))}>
                {lang === "en" ? m.labelEn : m.labelId}
              </Link>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2">
          <LangToggle />
          {!onSpecies && (
            <Link href="/spesies" className="btn-emerald-sm hidden sm:inline-flex">
              {t("Cari spesies", "Find species")}
              <span className="btn-emerald-badge !h-5 !w-5">
                <ArrowUpRight size={13} strokeWidth={2.6} />
              </span>
            </Link>
          )}
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-[5px] border border-forest/[0.14] text-forest lg:hidden"
            aria-label={open ? t("Tutup menu", "Close menu") : t("Buka menu", "Open menu")}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </nav>

      {open && (
        <div className="border-t border-forest/[0.14] bg-white px-5 pb-5 pt-3 lg:hidden">
          <ul className="grid sm:grid-cols-2 sm:gap-x-6">
            {PRIMARY_NAV.map((m) => (
              <li key={m.id} className="border-b border-forest/[0.08]">
                <Link
                  href={m.href}
                  onClick={() => setOpen(false)}
                  aria-current={active(m.href) ? "page" : undefined}
                  className={`block py-3 text-[15px] font-semibold ${active(m.href) ? "text-brand" : "text-forest"}`}
                >
                  {lang === "en" ? m.labelEn : m.labelId}
                </Link>
              </li>
            ))}
          </ul>
          <p className="eyebrow mt-4 mb-1.5 text-brand">{t("Lab Bio", "Bio Lab")}</p>
          <ul className="grid sm:grid-cols-2 sm:gap-x-6">
            {LAB_NAV.map((m) => (
              <li key={m.id} className="border-b border-forest/[0.08]">
                <Link
                  href={m.href}
                  onClick={() => setOpen(false)}
                  aria-current={active(m.href) ? "page" : undefined}
                  className={`flex items-center justify-between py-2.5 text-[14.5px] font-semibold ${
                    active(m.href) ? "text-brand" : "text-forest"
                  }`}
                >
                  <span>{lang === "en" ? m.labelEn : m.labelId}</span>
                  <span className="num-mono text-[10.5px] text-forest/50">{lang === "en" ? m.badgeEn : m.badgeId}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </header>
  );
}

export { Navbar };
