import { ArrowUpRight } from "lucide-react";

const LINKS = [
  {
    sub: "drought",
    title: "Kerentanan habitat",
    desc: "Indeks Kerentanan Habitat per sel H3 untuk analisis kekeringan.",
    endpoint: "/api/v1/coupling/drought",
  },
  {
    sub: "morpho",
    title: "Kohesi akar & vegetasi",
    desc: "Kedalaman akar, kerapatan kayu, dan SLA per sub-DAS untuk model morfologi sungai.",
    endpoint: "/api/v1/coupling/morpho",
  },
  {
    sub: "wind",
    title: "Simpul bioaerosol",
    desc: "Sumber serbuk sari dan spora sebagai simpul emisi untuk model angin.",
    endpoint: "/api/v1/coupling/wind",
  },
];

export default function EcosystemStrip() {
  return (
    <section className="mx-auto max-w-[1320px] px-5 pb-20 sm:px-8 lg:pb-28" aria-labelledby="eko-h">
      <p className="eyebrow mb-3 text-brand">Ekosistem transbulent.id</p>
      <h2 id="eko-h" className="max-w-xl text-[clamp(1.9rem,3.4vw,2.75rem)] font-bold leading-[1.05]">
        Data hayati yang terhubung ke subdomain lain.
      </h2>
      <div className="mt-10 grid border-l border-t border-forest/[0.14] bg-white md:grid-cols-3">
        {LINKS.map((l) => (
          <a
            key={l.sub}
            href={`https://${l.sub}.transbulent.id`}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col border-b border-r border-forest/[0.14] p-6 transition-colors hover:bg-canvas sm:p-8"
          >
            <div className="flex items-center justify-between">
              <span className="num-mono text-[15px] font-medium">
                <span className="text-brand">bio</span>
                <span className="mx-2 text-forest/40">↔</span>
                {l.sub}
              </span>
              <ArrowUpRight
                size={18}
                className="text-forest/40 transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-brand"
              />
            </div>
            <h3 className="mt-6 text-[21px] font-bold leading-tight">{l.title}</h3>
            <p className="mt-2 flex-1 text-[14.5px] leading-relaxed text-forest/70">{l.desc}</p>
            <code className="num-mono mt-6 block truncate rounded-[4px] bg-canvas px-3 py-2 text-[12px] text-forest/75">
              GET {l.endpoint}
            </code>
          </a>
        ))}
      </div>
    </section>
  );
}
