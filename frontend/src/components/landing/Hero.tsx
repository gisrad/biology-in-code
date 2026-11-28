import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Archipelago, DnaTrace } from "./ArchipelagoArt";

const STRIP = [
  ["SND", "Paparan Sunda"],
  ["WLC", "Wallacea"],
  ["SHL", "Paparan Sahul"],
  ["H3", "Dark-Spot Radar"],
  ["eDNA", "Profiler"],
  ["TBL", "transbulent.id Suite"],
];

export default function Hero() {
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
              Atlas keanekaragaman hayati Nusantara
            </p>
            <h1 className="text-[clamp(2.5rem,5vw,3.5rem)] font-bold leading-[1.0] tracking-[-0.03em]">
              Dari sekuens DNA
              <br />
              ke peta kehidupan
              <br />
              <span className="text-jade">Nusantara.</span>
            </h1>
            <p className="mt-6 max-w-[34rem] text-[17px] leading-relaxed text-white/75">
              Cocokkan barkode, petakan sebaran takson pada grid heksagonal H3, dan temukan wilayah
              yang paling belum disurvei.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link href="/explorer" className="btn-emerald">
                Buka Explorer
                <span className="btn-emerald-badge">
                  <ArrowUpRight size={15} strokeWidth={2.6} />
                </span>
              </Link>
              <a href="#sekuens" className="btn-ghost-light">
                Cocokkan sekuens
                <ArrowRight size={16} />
              </a>
            </div>
          </div>

          <div className="relative">
            <div className="rounded-[8px] border border-white/[0.14] bg-[#031c14]/80 p-3 backdrop-blur-sm sm:p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="eyebrow !text-[10.5px] text-white/60">94°BT – 142°BT · 7°LU – 11°LS</span>
                <span className="eyebrow !text-[10.5px] text-jade">Skematis</span>
              </div>
              <Archipelago className="h-auto w-full" />
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                <Legend color="#34D399" label="Sunda" />
                <Legend color="#5EEAD4" label="Wallacea" />
                <Legend color="#FCD34D" label="Sahul" />
                <Legend color="#F59E0B" label="Dark-spot" hex />
              </div>
            </div>

            <div className="relative mt-3 ml-auto w-full rounded-[8px] border border-white/[0.14] bg-forest/95 p-3.5 shadow-[0_24px_48px_-20px_rgba(0,0,0,0.6)] sm:w-[80%]">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="eyebrow !text-[10.5px] text-white/60">
                  <span className="sci normal-case">rbcL</span> · 240 bp
                </span>
                <span className="eyebrow !text-[10.5px] text-white/45">Ilustrasi</span>
              </div>
              <DnaTrace className="h-auto w-full" />
            </div>
          </div>
        </div>

        <ul className="relative grid grid-cols-2 border-t border-white/[0.14] sm:grid-cols-3 lg:grid-cols-6">
          {STRIP.map(([code, label], i) => (
            <li
              key={code}
              className={`flex items-center gap-3 px-5 py-4 ${i > 0 ? "lg:border-l lg:border-white/[0.14]" : ""} ${
                i % 2 === 1 ? "border-l border-white/[0.14] sm:border-l-0" : ""
              } ${i > 1 ? "border-t border-white/[0.14] lg:border-t-0" : ""}`}
            >
              <span className="num-mono text-[11px] font-medium text-glow">{code}</span>
              <span className="text-[13px] font-semibold text-white/85">{label}</span>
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
