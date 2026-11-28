import { IUCN_STYLE } from "@/lib/format";
import type { IucnStatus } from "@/lib/types";

export function IucnBadge({
  status,
  className = "",
  lang = "id",
}: {
  status: IucnStatus | string;
  className?: string;
  lang?: "id" | "en";
}) {
  const s = IUCN_STYLE[status as IucnStatus] ?? IUCN_STYLE.NE;
  return (
    <span
      title={lang === "en" ? s.enLabel : s.idLabel}
      className={`num-mono inline-flex items-center rounded-[3px] px-1.5 py-0.5 text-[11px] font-medium leading-none ${className}`}
      style={{ color: s.fg, backgroundColor: s.bg, border: `1px solid ${s.fg}33` }}
    >
      {status}
    </span>
  );
}

/** Label sumber data (mis. "NCBI GenBank", "GBIF"). */
export function SourcePill({
  label,
  dark = false,
  className = "",
}: {
  label: string;
  dark?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`eyebrow inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 !text-[10.5px] ${
        dark ? "border border-white/[0.14] text-white/75" : "border border-forest/[0.14] bg-white text-forest/70"
      } ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-jade" aria-hidden />
      {label}
    </span>
  );
}

/** Kompatibilitas: dipakai komponen lama. */
export function ProvenancePill({ provenance, dark = false, className = "" }: { provenance: string; dark?: boolean; className?: string }) {
  return <SourcePill label={provenance} dark={dark} className={className} />;
}
