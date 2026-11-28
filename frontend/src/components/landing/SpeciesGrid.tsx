"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { CATALOG, type CatalogSpecies, type LiveOverlay } from "@/lib/catalog";
import { fmtInt, REALM_LABEL } from "@/lib/format";
import type { Realm } from "@/lib/types";
import { IucnBadge } from "@/components/ui/Badges";
import { Plate } from "./SpeciesPlates";

type Filter = "Semua" | Realm;
const FILTERS: Filter[] = ["Semua", "Sunda", "Wallacea", "Sahul"];

const COVER: Record<Realm, { bg: string; accent: string }> = {
  Sunda: { bg: "#064E3B", accent: "#34D399" },
  Wallacea: { bg: "#0F4A47", accent: "#5EEAD4" },
  Sahul: { bg: "#14412A", accent: "#FCD34D" },
};

type Row = CatalogSpecies & LiveOverlay;

export default function SpeciesGrid() {
  const [filter, setFilter] = useState<Filter>("Semua");
  const [overlay, setOverlay] = useState<Record<string, LiveOverlay>>({});
  const [live, setLive] = useState<"loading" | "live" | "offline">("loading");
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    api
      .searchTaxa({ q: "", includeLiveGbif: false }, ac.signal)
      .then((r) => {
        const m: Record<string, LiveOverlay> = {};
        for (const it of r.items) {
          m[it.taxon_id] = {
            iucn_status: it.iucn_status,
            occurrence_count: it.occurrence_count,
            realms: it.realms,
            vernacular_name: it.vernacular_name,
          };
        }
        setOverlay(m);
        setLive("live");
      })
      .catch(() => {
        if (!ac.signal.aborted) setLive("offline");
      });
    return () => ac.abort();
  }, []);

  const rows: Row[] = useMemo(
    () =>
      CATALOG.map((c) => {
        const o = overlay[c.id] ?? {};
        return { ...c, ...o, realm: (o.realms?.[0] ?? c.realm) as Realm };
      }),
    [overlay],
  );

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { Semua: rows.length, Sunda: 0, Wallacea: 0, Sahul: 0 };
    rows.forEach((r) => (c[r.realm] += 1));
    return c;
  }, [rows]);

  const filtered = rows.filter((r) => filter === "Semua" || r.realm === filter);
  const shown = expanded || filter !== "Semua" ? filtered : filtered.slice(0, 8);

  return (
    <section id="takson" className="mx-auto max-w-[1320px] scroll-mt-20 px-5 py-20 sm:px-8 lg:py-28" aria-labelledby="takson-h">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow mb-3 text-brand">Takson ikonik</p>
          <h2 id="takson-h" className="max-w-xl text-[clamp(1.9rem,3.4vw,2.75rem)] font-bold leading-[1.05]">
            Tiga wilayah biogeografi,
            <br />
            satu katalog.
          </h2>
        </div>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter zona biogeografi">
          {FILTERS.map((f) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-[5px] border px-3.5 py-2 text-[13px] font-semibold transition-colors ${
                filter === f
                  ? "border-brand bg-brand text-white"
                  : "border-forest/[0.14] bg-white text-forest/75 hover:border-brand hover:text-brand"
              }`}
            >
              {f}
              <span className="num-mono ml-2 text-[11px] opacity-70">{counts[f]}</span>
            </button>
          ))}
        </div>
      </div>

      <ul className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {shown.map((s, i) => {
          const c = COVER[s.realm];
          return (
            <li key={s.id} className="monograph-enter" style={{ animationDelay: `${(i % 8) * 45}ms` }}>
              <Link
                href={`/explorer?taxon=${s.id}`}
                className="monograph-tile group block aspect-[3/4] text-white"
                style={{ backgroundColor: c.bg }}
                aria-label={`${s.vern}, ${s.sci} — buka di peta`}
              >
                <span className="monograph-sheen rounded-[4px_10px_10px_4px]" aria-hidden />
                <div className="relative z-[2] flex h-full flex-col px-6 pb-5 pl-9 pt-6">
                  <div className="flex items-start justify-between gap-2">
                    <span className="eyebrow !text-[10.5px]" style={{ color: c.accent }}>
                      {REALM_LABEL[s.realm]}
                    </span>
                    <span className="eyebrow !text-[10.5px] text-white/55">{s.kingdom}</span>
                  </div>
                  <div className="flex flex-1 items-center justify-center" style={{ color: c.accent }}>
                    <Plate id={s.plate} className="h-[58%] w-auto max-h-[170px] transition-transform duration-300 group-hover:scale-[1.04]" />
                  </div>
                  <div>
                    <h3 className="text-[19px] font-bold leading-tight">{s.vernacular_name ?? s.vern}</h3>
                    <p className="sci mt-0.5 text-[14px] text-white/75">{s.sci}</p>
                    <div className="mt-3 flex items-center justify-between">
                      {s.iucn_status ? (
                        <IucnBadge status={s.iucn_status} />
                      ) : (
                        <span className="eyebrow !text-[10px] text-white/40">IUCN —</span>
                      )}
                      {s.occurrence_count !== undefined && (
                        <span className="num-mono text-[11.5px] text-white/65">{fmtInt(s.occurrence_count)} rekaman</span>
                      )}
                    </div>
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <p className="eyebrow !text-[10.5px] text-forest/55">
          {live === "live"
            ? "Status IUCN & jumlah rekaman: API langsung · pelat adalah ilustrasi vektor, bukan foto spesimen"
            : live === "offline"
              ? "API tidak terjangkau — status IUCN dan jumlah rekaman disembunyikan · pelat adalah ilustrasi vektor"
              : "Memuat data takson…"}
        </p>
        {filter === "Semua" && filtered.length > 8 && (
          <button type="button" className="btn-outline" onClick={() => setExpanded((v) => !v)}>
            {expanded ? "Tampilkan lebih sedikit" : `Tampilkan semua ${filtered.length} takson`}
          </button>
        )}
      </div>
    </section>
  );
}
