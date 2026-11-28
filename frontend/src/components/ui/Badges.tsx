import { IUCN_STYLE, provenanceLabel } from "@/lib/format";
import type { IucnStatus, Provenance } from "@/lib/types";

export function IucnBadge({ status, className = "" }: { status: IucnStatus; className?: string }) {
  const s = IUCN_STYLE[status];
  return (
    <span
      title={s.label}
      className={`num-mono inline-flex items-center rounded-[3px] px-1.5 py-0.5 text-[11px] font-medium leading-none ${className}`}
      style={{ color: s.fg, backgroundColor: s.bg, border: `1px solid ${s.fg}33` }}
    >
      {status}
    </span>
  );
}

export function ProvenancePill({
  provenance,
  dark = false,
  className = "",
}: {
  provenance: Provenance;
  dark?: boolean;
  className?: string;
}) {
  const live = provenance.includes("live");
  return (
    <span
      className={`eyebrow inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 !text-[10.5px] ${
        dark ? "border border-white/[0.14] text-white/75" : "border border-forest/[0.14] text-forest/70 bg-white"
      } ${className}`}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: live ? "#10B981" : "#34D399" }}
        aria-hidden
      />
      {provenanceLabel(provenance)}
    </span>
  );
}
