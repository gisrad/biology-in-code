'use client';

import React, { useState } from 'react';
import {
  X,
  Download,
  Copy,
  Check,
  Dna,
  MapPin,
  TreePine,
  BookOpen,
} from 'lucide-react';
import type { TaxonDetailResponse } from '@/lib/types';
import {
  IUCN_STYLE,
  REALM_LABEL,
  fmtFixed,
  fmtInt,
} from '@/lib/format';
import { IucnBadge, ProvenancePill } from '@/components/ui/Badges';
import {
  buildApa7,
  buildBibtex,
  copyText,
  downloadGeoJson,
} from '@/lib/citations';
import { ElevationHistogram } from '@/components/charts/ElevationHistogram';

interface TaxonInspectorDrawerProps {
  open: boolean;
  loading: boolean;
  detail: TaxonDetailResponse | null;
  error?: string | null;
  onClose: () => void;
}

export function TaxonInspectorDrawer({
  open,
  loading,
  detail,
  error,
  onClose,
}: TaxonInspectorDrawerProps) {
  const [copiedKey, setCopiedKey] = useState<'apa' | 'bib' | 'seq' | null>(null);

  if (!open) return null;

  const triggerCopy = async (key: 'apa' | 'bib' | 'seq', text: string) => {
    const ok = await copyText(text);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    }
  };

  const taxon = detail?.taxon;
  const iucn = taxon ? IUCN_STYLE[taxon.iucn_status] : null;
  const apaText = detail
    ? detail.citations?.apa7 || buildApa7(detail.taxon)
    : '';
  const bibText = detail
    ? detail.citations?.bibtex || buildBibtex(detail.taxon)
    : '';

  return (
    <aside
      aria-label="Inspektor Takson"
      className="fixed inset-y-0 right-0 top-16 z-30 flex w-full max-w-[360px] flex-col border-l border-[rgba(4,36,25,0.14)] bg-white shadow-xl lg:absolute lg:top-0"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between border-b border-[rgba(4,36,25,0.14)] bg-[#042419] px-4 py-3 text-white">
        <div className="min-w-0">
          <div className="eyebrow text-[10px] text-[#34D399]">
            Inspektor Takson
          </div>
          {taxon ? (
            <div className="truncate text-sm font-bold italic text-white">
              {taxon.scientific_name}
            </div>
          ) : (
            <div className="text-xs text-white/70">Memuat profil spesies…</div>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup inspektor takson"
          className="rounded p-1.5 text-white/75 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {loading && (
          <div className="space-y-3">
            <div className="h-6 w-2/3 animate-pulse rounded bg-[#F6FAF8]" />
            <div className="h-20 animate-pulse rounded bg-[#F6FAF8]" />
            <div className="h-36 animate-pulse rounded bg-[#F6FAF8]" />
          </div>
        )}

        {!loading && error && (
          <div className="rounded-md border border-[#E11D48]/30 bg-[#FFF1F2] p-3 text-xs text-[#E11D48]">
            {error}
          </div>
        )}

        {!loading && detail && taxon && (
          <>
            {/* Species Header & Badges */}
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold leading-tight text-[#042419]">
                    <span className="italic">{taxon.scientific_name}</span>
                  </h2>
                  <p className="text-xs font-medium text-[#042419]/70">
                    {taxon.vernacular_name} · {taxon.family}
                  </p>
                </div>
                {iucn && <IucnBadge status={taxon.iucn_status} className="shrink-0" />}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-[#F6FAF8] px-2 py-0.5 font-mono text-[10px] text-[#042419]/80 border border-[rgba(4,36,25,0.12)]">
                  {taxon.kingdom}
                </span>
                {taxon.endemic_id && (
                  <span className="rounded bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-semibold text-[#047857] border border-[#047857]/20">
                    Endemik Indonesia
                  </span>
                )}
                {detail.realms_present.map((r) => (
                  <span
                    key={r}
                    className="rounded bg-[#F6FAF8] px-2 py-0.5 text-[10px] font-medium text-[#042419]/75 border border-[rgba(4,36,25,0.1)]"
                  >
                    {REALM_LABEL[r] ?? r}
                  </span>
                ))}
              </div>

              {/* Provenance Pill */}
              <ProvenancePill provenance={detail.provenance} />
            </div>

            {/* Key KPI Strip */}
            <div className="space-y-2 rounded-md border border-[rgba(4,36,25,0.12)] bg-[#F6FAF8] p-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="font-mono text-[10px] uppercase text-[#042419]/55">
                    Observasi
                  </div>
                  <div className="num-mono text-base font-semibold text-[#042419]">
                    {fmtInt(detail.occurrence_count)}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase text-[#042419]/55">
                    Rentang Elevasi
                  </div>
                  <div className="num-mono pt-0.5 text-sm font-semibold text-[#042419]">
                    {fmtInt(taxon.elevation_min_m)}–{fmtInt(taxon.elevation_max_m)} m
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(4,36,25,0.1)] pt-2">
                <span className="font-mono text-[10px] uppercase text-[#042419]/55">
                  Status IUCN
                </span>
                <div className="flex items-center gap-1.5">
                  <IucnBadge status={taxon.iucn_status} />
                  <span className="text-xs font-semibold text-[#042419]">
                    {iucn?.label ?? taxon.iucn_status}
                  </span>
                </div>
              </div>
            </div>

            {/* Ecological Notes */}
            {taxon.ecological_notes_id && (
              <p className="rounded-md border border-[rgba(4,36,25,0.1)] bg-[#F6FAF8]/60 p-3 text-xs leading-relaxed text-[#042419]/85">
                {taxon.ecological_notes_id}
              </p>
            )}

            {/* Illustrative DNA Barcode Reference */}
            <div className="space-y-2 rounded-md border border-[rgba(4,36,25,0.14)] bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#042419]">
                  <Dna className="h-3.5 w-3.5 text-[#047857]" />
                  Referensi Barkode Ilustratif
                </div>
                <span className="rounded bg-[#042419] px-1.5 py-0.5 font-mono text-[10px] text-[#34D399]">
                  {taxon.marker_gene}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                <div className="rounded bg-[#F6FAF8] px-2 py-1.5">
                  <div className="text-[9px] uppercase text-[#042419]/55">
                    Kode Placeholder
                  </div>
                  <div className="font-medium text-[#042419]">
                    {taxon.accession_id}
                  </div>
                </div>
                <div className="rounded bg-[#F6FAF8] px-2 py-1.5">
                  <div className="text-[9px] uppercase text-[#042419]/55">
                    BIN Placeholder
                  </div>
                  <div className="truncate font-medium text-[#042419]">
                    {taxon.bold_bin}
                  </div>
                </div>
              </div>

              <p className="text-[10.5px] leading-snug text-[#042419]/65">
                Sekuens rujukan ilustratif &amp; kode placeholder lokal — bukan rekaman terverifikasi GenBank/BOLD.
              </p>

              {taxon.reference_sequence && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] text-[#042419]/60">
                      Referensi ({taxon.reference_sequence.length} bp)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        triggerCopy(
                          'seq',
                          `>${taxon.taxon_id}|${taxon.marker_gene}|${taxon.accession_id}\n${taxon.reference_sequence}`,
                        )
                      }
                      className="inline-flex items-center gap-1 font-mono text-[10px] text-[#047857] hover:underline"
                    >
                      {copiedKey === 'seq' ? (
                        <>
                          <Check className="h-3 w-3" /> Tersalin
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Salin FASTA
                        </>
                      )}
                    </button>
                  </div>
                  <div className="max-h-16 overflow-hidden break-all rounded bg-[#042419] p-2 font-mono text-[10px] leading-tight text-[#34D399]/90">
                    {taxon.reference_sequence.slice(0, 120)}…
                  </div>
                </div>
              )}
            </div>

            {/* TRY Plant Functional Traits (Flora only) */}
            {detail.traits &&
              (detail.traits.root_depth_cm !== null ||
                detail.traits.wood_density_g_cm3 !== null ||
                detail.traits.sla_cm2_g !== null) && (
                <div className="space-y-2 rounded-md border border-[rgba(4,36,25,0.14)] bg-white p-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#042419]">
                    <TreePine className="h-3.5 w-3.5 text-[#047857]" />
                    Sifat Fungsional Flora (TRY)
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded bg-[#F6FAF8] p-2">
                      <div className="text-[10px] text-[#042419]/60">Akar</div>
                      <div className="num-mono text-xs font-semibold text-[#042419]">
                        {detail.traits.root_depth_cm !== null
                          ? `${fmtFixed(detail.traits.root_depth_cm, 0)} cm`
                          : '—'}
                      </div>
                    </div>
                    <div className="rounded bg-[#F6FAF8] p-2">
                      <div className="text-[10px] text-[#042419]/60">Kayu</div>
                      <div className="num-mono text-xs font-semibold text-[#042419]">
                        {detail.traits.wood_density_g_cm3 !== null
                          ? `${fmtFixed(detail.traits.wood_density_g_cm3, 2)} g/cm³`
                          : '—'}
                      </div>
                    </div>
                    <div className="rounded bg-[#F6FAF8] p-2">
                      <div className="text-[10px] text-[#042419]/60">SLA</div>
                      <div className="num-mono text-xs font-semibold text-[#042419]">
                        {detail.traits.sla_cm2_g !== null
                          ? `${fmtFixed(detail.traits.sla_cm2_g, 1)}`
                          : '—'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

            {/* Elevation Histogram */}
            <div className="space-y-2 rounded-md border border-[rgba(4,36,25,0.14)] bg-white p-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#042419]">
                <MapPin className="h-3.5 w-3.5 text-[#047857]" />
                Distribusi Elevasi (mdpl)
              </div>
              <ElevationHistogram bins={detail.elevation_histogram} height={156} />
            </div>

            {/* Export & Academic Citations */}
            <div className="space-y-2 rounded-md border border-[rgba(4,36,25,0.14)] bg-[#F6FAF8] p-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#042419]">
                <BookOpen className="h-3.5 w-3.5 text-[#047857]" />
                Ekspor &amp; Sitasi Ilmiah
              </div>

              <button
                type="button"
                onClick={() => downloadGeoJson(taxon.taxon_id, detail.geojson)}
                className="flex w-full items-center justify-center gap-2 rounded-[5px] bg-[#047857] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#065F46]"
              >
                <Download className="h-3.5 w-3.5" />
                Export GeoJSON ({fmtInt(detail.geojson?.features?.length ?? 0)} titik)
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => triggerCopy('apa', apaText)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-[5px] border border-[rgba(4,36,25,0.18)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#042419] transition-colors hover:border-[#047857] hover:text-[#047857]"
                >
                  {copiedKey === 'apa' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#059669]" /> Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy APA 7th
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => triggerCopy('bib', bibText)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-[5px] border border-[rgba(4,36,25,0.18)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#042419] transition-colors hover:border-[#047857] hover:text-[#047857]"
                >
                  {copiedKey === 'bib' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#059669]" /> Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy BibTeX
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
