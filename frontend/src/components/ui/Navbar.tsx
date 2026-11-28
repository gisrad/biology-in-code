"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";

const LINKS = [
  { href: "/", label: "Beranda", mode: null },
  { href: "/explorer", label: "Explorer", mode: "explorer" },
  { href: "/explorer?mode=darkspot", label: "Dark-Spot", mode: "darkspot" },
  { href: "/explorer?mode=edna", label: "eDNA", mode: "edna" },
  { href: "/metodologi", label: "Metodologi", mode: null },
] as const;

export function BrandMark({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-baseline gap-2.5 leading-none">
      <span
        className={`text-[22px] font-bold tracking-[-0.04em] ${light ? "text-white" : "text-forest"}`}
      >
        BIO
      </span>
      <span
        className={`eyebrow !text-[10.5px] !tracking-[0.06em] normal-case ${light ? "text-white/60" : "text-forest/60"}`}
      >
        by transbulent.id
      </span>
    </span>
  );
}

/** Reads ?mode= — must sit inside <Suspense>. */
function useActive(): (l: (typeof LINKS)[number]) => boolean {
  const pathname = usePathname();
  const sp = useSearchParams();
  const mode = sp?.get("mode") ?? null;
  return (l) => {
    if (l.mode === "darkspot" || l.mode === "edna") return pathname.startsWith("/explorer") && mode === l.mode;
    if (l.mode === "explorer") return pathname.startsWith("/explorer") && mode !== "darkspot" && mode !== "edna";
    return l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
  };
}

function NavLinks({ onNavigate, mobile = false }: { onNavigate?: () => void; mobile?: boolean }) {
  const isActive = useActive();
  return (
    <>
      {LINKS.map((l) => {
        const active = isActive(l);
        return (
          <li key={l.label} className={mobile ? "border-b border-forest/[0.08] last:border-0" : undefined}>
            <Link
              href={l.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={
                mobile
                  ? `block py-3 text-[15px] font-semibold ${active ? "text-brand" : "text-forest"}`
                  : `rounded-[5px] px-3.5 py-2 text-sm font-semibold transition-colors hover:bg-canvas hover:text-brand ${
                      active ? "text-brand" : "text-forest/75"
                    }`
              }
            >
              {l.label}
            </Link>
          </li>
        );
      })}
    </>
  );
}

function StaticLinks({ mobile = false }: { mobile?: boolean }) {
  return (
    <>
      {LINKS.map((l) => (
        <li key={l.label}>
          <Link
            href={l.href}
            className={mobile ? "block py-3 text-[15px] font-semibold text-forest" : "rounded-[5px] px-3.5 py-2 text-sm font-semibold text-forest/75"}
          >
            {l.label}
          </Link>
        </li>
      ))}
    </>
  );
}

function Cta() {
  const pathname = usePathname();
  if (pathname.startsWith("/explorer")) {
    return (
      <Link href="/explorer?mode=coupling" className="btn-outline hidden sm:inline-flex">
        Coupling API
      </Link>
    );
  }
  return (
    <Link href="/explorer" className="btn-emerald-sm hidden sm:inline-flex">
      Buka Explorer
      <span className="btn-emerald-badge !h-5 !w-5">
        <ArrowUpRight size={13} strokeWidth={2.6} />
      </span>
    </Link>
  );
}

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const inExplorer = pathname.startsWith("/explorer");

  return (
    <header className="sticky top-0 z-50 border-b border-forest/[0.14] bg-white">
      <nav
        aria-label="Navigasi utama"
        className="mx-auto flex h-16 max-w-[1320px] items-center justify-between px-5 sm:px-8"
      >
        <Link href="/" aria-label="BIO transbulent.id — Beranda" className="shrink-0">
          <BrandMark />
        </Link>

        <ul className="hidden items-center gap-1 lg:flex">
          <Suspense fallback={<StaticLinks />}>
            <NavLinks />
          </Suspense>
        </ul>

        <div className="flex items-center gap-2">
          <Cta />
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-[5px] border border-forest/[0.14] text-forest lg:hidden"
            aria-label={open ? "Tutup menu" : "Buka menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </nav>

      {open && (
        <div className="border-t border-forest/[0.14] bg-white px-5 pb-4 pt-2 lg:hidden">
          <ul className="flex flex-col">
            <Suspense fallback={<StaticLinks mobile />}>
              <NavLinks mobile onNavigate={() => setOpen(false)} />
            </Suspense>
          </ul>
          {!inExplorer && (
            <Link href="/explorer" className="btn-emerald mt-3 w-full justify-center" onClick={() => setOpen(false)}>
              Buka Explorer
            </Link>
          )}
        </div>
      )}
    </header>
  );
}

export { Navbar };
