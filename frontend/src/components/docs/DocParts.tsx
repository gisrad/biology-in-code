import type { ReactNode } from "react";

export function Formula({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <figure className="my-5 overflow-x-auto rounded-[6px] border border-forest/[0.14] bg-white px-5 py-4">
      <div className="num-mono whitespace-nowrap text-[15px] text-forest" role="math" aria-label={label}>
        {children}
      </div>
    </figure>
  );
}

export function DocSection({ id, n, title, children }: { id: string; n: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-forest/[0.14] py-12 first:border-t-0 first:pt-0">
      <p className="eyebrow mb-2 text-brand">{n}</p>
      <h2 className="text-[clamp(1.6rem,2.6vw,2.15rem)] font-bold leading-tight">{title}</h2>
      <div className="mt-5 space-y-4 text-[16px] leading-[1.7] text-forest/80">{children}</div>
    </section>
  );
}

export function Callout({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-[6px] border-l-2 border-[#D97706] bg-[#FFFBEB] px-4 py-3 text-[14.5px] text-forest/80">{children}</p>
  );
}

export function DocHero({ eyebrow, title, lead }: { eyebrow: string; title: ReactNode; lead: string }) {
  return (
    <header className="mx-auto max-w-[1320px] px-3 pt-3 sm:px-5 sm:pt-4">
      <div className="relative overflow-hidden rounded-[10px] bg-forest px-6 py-14 text-white sm:px-10 lg:px-14 lg:py-20">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ background: "radial-gradient(55% 80% at 85% 10%, rgba(4,120,87,0.5), transparent 70%)" }}
        />
        <div aria-hidden className="coord-grid pointer-events-none absolute inset-0 opacity-60" />
        <div className="relative max-w-3xl">
          <p className="eyebrow mb-5 text-jade">{eyebrow}</p>
          <h1 className="text-[clamp(2.5rem,5vw,3.5rem)] font-bold leading-[1.0]">{title}</h1>
          <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-white/75">{lead}</p>
        </div>
      </div>
    </header>
  );
}
