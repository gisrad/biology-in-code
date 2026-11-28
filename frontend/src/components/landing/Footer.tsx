import Link from "next/link";

const PLATFORM = [
  ["Explorer", "/explorer"],
  ["Dark-Spot Radar", "/explorer?mode=darkspot"],
  ["Profil eDNA", "/explorer?mode=edna"],
  ["Metodologi", "/metodologi"],
];
const SOURCES = [
  ["GBIF", "https://www.gbif.org"],
  ["BOLD Systems", "https://boldsystems.org"],
  ["IUCN Red List", "https://www.iucnredlist.org"],
  ["TRY Plant Traits", "https://www.try-db.org"],
];
const ECO = ["drought", "morpho", "wind"];

export default function Footer() {
  return (
    <footer className="relative overflow-hidden bg-forest text-white">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(50% 60% at 85% 0%, rgba(4,120,87,0.35), transparent 70%)" }}
      />
      <div className="relative mx-auto max-w-[1320px] px-5 pt-16 sm:px-8">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-[24px] font-bold tracking-[-0.04em]">BIO</span>
              <span className="eyebrow !text-[10.5px] normal-case text-white/55">by transbulent.id</span>
            </div>
            <p className="mt-4 max-w-sm text-[14.5px] leading-relaxed text-white/65">
              Pencocokan barkode DNA, peta sebaran H3, dan radar titik gelap survei untuk keanekaragaman
              hayati Indonesia.
            </p>
            <p className="eyebrow mt-5 !text-[10.5px] text-jade">Font di-host sendiri · tanpa CDN eksternal</p>
          </div>
          <FooterCol title="Platform">
            {PLATFORM.map(([l, h]) => (
              <li key={l}>
                <Link href={h} className="text-white/75 transition-colors hover:text-jade">
                  {l}
                </Link>
              </li>
            ))}
          </FooterCol>
          <FooterCol title="Sumber data">
            {SOURCES.map(([l, h]) => (
              <li key={l}>
                <a href={h} target="_blank" rel="noopener noreferrer" className="text-white/75 transition-colors hover:text-jade">
                  {l}
                </a>
              </li>
            ))}
          </FooterCol>
          <FooterCol title="Subdomain">
            {ECO.map((s) => (
              <li key={s}>
                <a href={`https://${s}.transbulent.id`} target="_blank" rel="noopener noreferrer" className="num-mono text-white/75 transition-colors hover:text-jade">
                  {s}.transbulent.id
                </a>
              </li>
            ))}
          </FooterCol>
        </div>

        <div className="mt-14 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.14] py-5">
          <p className="text-[12.5px] text-white/50">© {new Date().getFullYear()} transbulent.id. Data kurasi berlabel jelas; rekaman GBIF langsung ditandai terpisah.</p>
          <p className="eyebrow !text-[10.5px] text-white/40">v1.0.0</p>
        </div>
      </div>

      <div
        aria-hidden
        className="pointer-events-none relative -mb-[0.2em] select-none whitespace-nowrap text-center font-bold leading-[0.8] tracking-[-0.06em] text-white/[0.07]"
        style={{ fontSize: "clamp(2.4rem, 11.2vw, 11rem)" }}
      >
        BIO TRANSBULENT
      </div>
    </footer>
  );
}

function FooterCol({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="eyebrow mb-4 text-white/45">{title}</p>
      <ul className="space-y-2.5 text-[14.5px]">{children}</ul>
    </div>
  );
}
