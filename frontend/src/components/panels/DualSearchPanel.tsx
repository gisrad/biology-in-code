'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  SlidersHorizontal,
  RotateCcw,
  Sparkles,
  MapPin,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Info,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useBioStore } from '@/store/useBioStore';
import type {
  IucnStatus,
  Realm,
  TaxonSearchResponse,
  TaxonSummary,
} from '@/lib/types';
import {
  IUCN_STYLE,
  fmtEvalue,
  fmtFixed,
  fmtInt,
  provenanceLabel,
} from '@/lib/format';

const ICONIC_CHIPS: Array<{ id: string; label: string; italic: boolean }> = [
  { id: 'shorea-leprosula', label: 'Shorea leprosula', italic: true },
  { id: 'varanus-komodoensis', label: 'Varanus komodoensis', italic: true },
  { id: 'rafflesia-arnoldii', label: 'Rafflesia arnoldii', italic: true },
  { id: 'pongo-tapanuliensis', label: 'Pongo tapanuliensis', italic: true },
  { id: 'paradisaea-minor', label: 'Paradisaea minor', italic: true },
  { id: 'babyrousa-celebensis', label: 'Babyrousa celebensis', italic: true },
];

const FALLBACK_FASTAS: Record<'rbcL' | 'COI' | '16S', { header: string; seq: string }> = {
  rbcL: {
    header: '>sample_rbcL_meranti | Shorea leprosula (Kalimantan Tengah)',
    seq: 'ATGTCACCACAAACAGAGACTAAAGCAAGTGTTGGATTCAAAGCTGGTGTTAAAGATTATAAATTGACTTATTATACTCCTGACTACGAAACCAAAGATACTGATATCTTGGCAGCATTCCGAGTAACTCCTCAACCTGGAGTTCCACCTGAAGAAGCAGGGGCTGCGGTAGCTGCCGAATCTTCTACTGGTACATGGACAACTGTGTGGACCGATGGGCTTACCAGTCTTGATCGTTACAAAGGACGATGCTACCAC',
  },
  COI: {
    header: '>sample_COI_komodo | Varanus komodoensis (TN Komodo, NTT)',
    seq: 'CCTCTACCTAATCTTTGGAGCATGAGCAGGAATAGTAGGCACAGCCCTAAGCCTCCTCATCCGAACAGAACTAGGCCAACCCGGCTCCCTCCTGGGCGACGACCAAATCTACAACGTAATCGTCACAGCCCACGCCTTCGTAATAATCTTCTTCATAGTAATACCCATCATAATCGGAGGCTTCGGCAACTGACTAGTCCCCCTAATAATCGGAGCCCCCGACATAGCATTCCCCCGAATAAACAACATAAGCTTCTGACTC',
  },
  '16S': {
    header: '>sample_16S_wallacea | Sampel Wallacea (Sulawesi Tengah)',
    seq: 'CGCCTGTTTATCAAAAACATAGCCTCTTGCTAAACAAAGTAAGAGGTCCCGCCTGCCCTGTGACTATAGTTTAACGGCCGCGGTATCCTGACCGTGCAAAGGTAGCATAATCACTTGTTCTTTAATTAGGGACTAGAATGAATGGCTAAACGAGGGTTCAACTGTCTCTTACTTTTAATCAGTGAAATTGACCTCCCCGTGAAGAGGCGGGGATAACATAATAAGACGAGAAGACCCTATGGAGCTTTAATTAACTAACCC',
  },
};

const REALMS: Array<Realm | ''> = ['', 'Sunda', 'Wallacea', 'Sahul'];
const IUCN_OPTIONS: Array<IucnStatus | ''> = ['', 'CR', 'EN', 'VU', 'NT', 'LC'];

interface DualSearchPanelProps {
  onProjectTaxon?: (taxonId: string) => void;
}

export function DualSearchPanel({ onProjectTaxon }: DualSearchPanelProps) {
  const mode = useBioStore((s) => s.mode);
  const filters = useBioStore((s) => s.filters);
  const setFilters = useBioStore((s) => s.setFilters);
  const resetFilters = useBioStore((s) => s.resetFilters);
  const selectedTaxonId = useBioStore((s) => s.selectedTaxonId);
  const selectTaxon = useBioStore((s) => s.selectTaxon);
  const fasta = useBioStore((s) => s.fasta);
  const setFasta = useBioStore((s) => s.setFasta);
  const sequenceResult = useBioStore((s) => s.sequenceResult);
  const setSequenceResult = useBioStore((s) => s.setSequenceResult);

  const [queryDraft, setQueryDraft] = useState(filters.q);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchRes, setSearchRes] = useState<TaxonSearchResponse | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [seqLoading, setSeqLoading] = useState(false);
  const [seqError, setSeqError] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState<string | null>(null);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeSubMode: 'search' | 'fasta' = mode === 'fasta' ? 'fasta' : 'search';

  // Keep draft synced when filters reset externally
  useEffect(() => {
    setQueryDraft(filters.q);
  }, [filters.q]);

  // Debounce text input into store filters.q
  const handleQueryInput = (val: string) => {
    setQueryDraft(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setFilters({ q: val.trim() });
    }, 240);
  };

  // Query backend whenever filters change (in search mode)
  useEffect(() => {
    if (activeSubMode !== 'search') return;
    const controller = new AbortController();
    setSearchLoading(true);
    setSearchError(null);

    api
      .searchTaxa(
        {
          ...filters,
          includeLiveGbif: Boolean(filters.q),
        },
        controller.signal,
      )
      .then((res) => {
        setSearchRes(res);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setSearchError(
          err instanceof Error ? err.message : 'Gagal memuat katalog taksa.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setSearchLoading(false);
      });

    return () => controller.abort();
  }, [activeSubMode, filters]);

  const handleSelectTaxon = (taxonId: string) => {
    selectTaxon(taxonId);
    onProjectTaxon?.(taxonId);
  };

  const runSequenceMatch = async (inputFasta: string) => {
    const trimmed = inputFasta.trim();
    if (!trimmed) {
      setSeqError('Masukkan sekuens DNA dalam format FASTA terlebih dahulu.');
      return;
    }
    setSeqLoading(true);
    setSeqError(null);
    try {
      const res = await api.matchSequence(trimmed, false);
      setSequenceResult(res);
      if (!res.valid) {
        setSeqError(res.error ?? 'Format sekuens DNA tidak valid.');
      }
    } catch (err) {
      setSeqError(
        err instanceof Error ? err.message : 'Gagal mencocokkan sekuens FASTA.',
      );
    } finally {
      setSeqLoading(false);
    }
  };

  const handleLoadSample = async (kind: 'rbcL' | 'COI' | '16S') => {
    setLoadingSample(kind);
    setSeqError(null);
    try {
      let targetTaxonId: string | null =
        kind === 'rbcL'
          ? 'shorea-leprosula'
          : kind === 'COI'
            ? 'varanus-komodoensis'
            : null;

      if (kind === '16S') {
        const wallaceaList = await api.searchTaxa({
          realm: 'Wallacea',
          includeLiveGbif: false,
        });
        const match16s =
          wallaceaList.items.find((t) => t.marker_gene === '16S') ??
          wallaceaList.items[0];
        targetTaxonId = match16s?.taxon_id ?? 'babyrousa-celebensis';
      }

      if (targetTaxonId) {
        const detail = await api.taxon(targetTaxonId);
        const refSeq = detail.taxon.reference_sequence;
        if (refSeq && refSeq.length >= 60) {
          const sampleText = `>sampel_${detail.taxon.marker_gene}_${detail.taxon.taxon_id} | ${detail.taxon.scientific_name}\n${refSeq}`;
          setFasta(sampleText);
          await runSequenceMatch(sampleText);
          return;
        }
      }
    } catch {
      /* fallback below */
    } finally {
      setLoadingSample(null);
    }

    const fb = FALLBACK_FASTAS[kind];
    const fallbackText = `${fb.header}\n${fb.seq}`;
    setFasta(fallbackText);
    await runSequenceMatch(fallbackText);
  };

  const hasActiveFilters =
    Boolean(filters.realm) ||
    Boolean(filters.iucn) ||
    filters.minElev !== null ||
    filters.maxElev !== null ||
    filters.yearFrom !== null ||
    filters.yearTo !== null;

  return (
    <div className="space-y-4">
      {/* === TAB 1: TAXON SEARCH === */}
      {activeSubMode === 'search' && (
        <div className="space-y-3">
          {/* Search Input + Filter Toggle */}
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#042419]/45" />
              <input
                type="search"
                value={queryDraft}
                onChange={(e) => handleQueryInput(e.target.value)}
                placeholder="Cari nama ilmiah atau lokal (mis. Shorea, Komodo)…"
                className="w-full rounded-[5px] border border-[rgba(4,36,25,0.18)] bg-white py-2 pl-8 pr-3 text-xs text-[#042419] placeholder:text-[#042419]/45 focus:border-[#047857] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              title="Filter zona, IUCN, elevasi, dan tahun"
              className={`inline-flex h-[34px] items-center gap-1 rounded-[5px] border px-2.5 text-xs font-semibold transition-colors ${
                filtersOpen || hasActiveFilters
                  ? 'border-[#047857] bg-[#ECFDF5] text-[#047857]'
                  : 'border-[rgba(4,36,25,0.18)] bg-white text-[#042419]/75 hover:border-[#047857]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {hasActiveFilters && (
                <span className="h-1.5 w-1.5 rounded-full bg-[#047857]" />
              )}
            </button>
          </div>

          {/* Collapsible Filter Controls */}
          {filtersOpen && (
            <div className="space-y-2.5 rounded-md border border-[rgba(4,36,25,0.14)] bg-[#F6FAF8] p-3">
              <div className="flex items-center justify-between">
                <span className="eyebrow text-[10px] text-[#042419]/65">
                  Filter Spasial &amp; Konservasi
                </span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#047857] hover:underline"
                  >
                    <RotateCcw className="h-3 w-3" /> Reset
                  </button>
                )}
              </div>

              {/* Realm pills */}
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-[#042419]/60">
                  Zona Biogeografi
                </label>
                <div className="grid grid-cols-4 gap-1">
                  {REALMS.map((r) => (
                    <button
                      key={r || 'all'}
                      type="button"
                      onClick={() => setFilters({ realm: r })}
                      className={`rounded px-1.5 py-1 text-[11px] font-semibold transition-colors ${
                        filters.realm === r
                          ? 'bg-[#047857] text-white'
                          : 'border border-[rgba(4,36,25,0.12)] bg-white text-[#042419]/75 hover:border-[#047857]'
                      }`}
                    >
                      {r || 'Semua'}
                    </button>
                  ))}
                </div>
              </div>

              {/* IUCN pills */}
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-[#042419]/60">
                  Status IUCN Red List
                </label>
                <div className="grid grid-cols-6 gap-1">
                  {IUCN_OPTIONS.map((code) => (
                    <button
                      key={code || 'all-iucn'}
                      type="button"
                      onClick={() => setFilters({ iucn: code })}
                      className={`rounded px-1 py-1 font-mono text-[10px] font-semibold transition-colors ${
                        filters.iucn === code
                          ? 'bg-[#042419] text-[#34D399]'
                          : 'border border-[rgba(4,36,25,0.12)] bg-white text-[#042419]/75 hover:border-[#047857]'
                      }`}
                    >
                      {code || 'All'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Elevation & Year inputs */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[#042419]/60">
                    Elevasi Min–Maks (m)
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={4900}
                      placeholder="0"
                      value={filters.minElev ?? ''}
                      onChange={(e) =>
                        setFilters({
                          minElev: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="w-full rounded border border-[rgba(4,36,25,0.16)] bg-white px-2 py-1 font-mono text-[11px]"
                    />
                    <span className="text-xs text-[#042419]/40">–</span>
                    <input
                      type="number"
                      min={0}
                      max={4900}
                      placeholder="4884"
                      value={filters.maxElev ?? ''}
                      onChange={(e) =>
                        setFilters({
                          maxElev: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="w-full rounded border border-[rgba(4,36,25,0.16)] bg-white px-2 py-1 font-mono text-[11px]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[#042419]/60">
                    Rentang Tahun
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={1950}
                      max={2026}
                      placeholder="1990"
                      value={filters.yearFrom ?? ''}
                      onChange={(e) =>
                        setFilters({
                          yearFrom: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="w-full rounded border border-[rgba(4,36,25,0.16)] bg-white px-2 py-1 font-mono text-[11px]"
                    />
                    <span className="text-xs text-[#042419]/40">–</span>
                    <input
                      type="number"
                      min={1950}
                      max={2026}
                      placeholder="2026"
                      value={filters.yearTo ?? ''}
                      onChange={(e) =>
                        setFilters({
                          yearTo: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="w-full rounded border border-[rgba(4,36,25,0.16)] bg-white px-2 py-1 font-mono text-[11px]"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Quick Iconic Taxon Chips */}
          <div className="space-y-1.5">
            <div className="eyebrow text-[10px] text-[#042419]/55">
              Takson Ikonik Nusantara
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ICONIC_CHIPS.map((chip) => {
                const active = selectedTaxonId === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => handleSelectTaxon(chip.id)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      chip.italic ? 'italic' : ''
                    } ${
                      active
                        ? 'border-[#047857] bg-[#047857] text-white'
                        : 'border-[rgba(4,36,25,0.14)] bg-white text-[#042419]/80 hover:border-[#047857] hover:text-[#047857]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Results Summary Bar */}
          <div className="flex items-center justify-between border-y border-[rgba(4,36,25,0.1)] py-1.5 font-mono text-[10px] text-[#042419]/65">
            <span>
              {searchLoading
                ? 'Menyaring katalog…'
                : `${fmtInt(searchRes?.total_taxa ?? 0)} taksa · ${fmtInt(searchRes?.total_occurrences ?? 0)} observasi`}
            </span>
            {searchRes && (
              <span className="truncate text-[#047857]">
                {provenanceLabel(searchRes.provenance)}
              </span>
            )}
          </div>

          {searchError && (
            <div className="flex items-start gap-2 rounded-md border border-[#E11D48]/30 bg-[#FFF1F2] p-2.5 text-xs text-[#E11D48]">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{searchError}</span>
            </div>
          )}

          {/* Taxon Cards List */}
          <div className="space-y-2">
            {!searchLoading && searchRes && searchRes.items.length === 0 && (
              <div className="rounded-md border border-[rgba(4,36,25,0.12)] bg-[#F6FAF8] p-4 text-center text-xs text-[#042419]/65">
                Tidak ada takson cocok dengan kriteria filter saat ini.
              </div>
            )}

            {(searchRes?.items ?? []).map((item: TaxonSummary) => {
              const active = selectedTaxonId === item.taxon_id;
              const iucn = IUCN_STYLE[item.iucn_status];
              return (
                <button
                  key={item.taxon_id}
                  type="button"
                  onClick={() => handleSelectTaxon(item.taxon_id)}
                  className={`w-full rounded-md border p-2.5 text-left transition-all ${
                    active
                      ? 'border-[#047857] bg-[#ECFDF5]/75 shadow-xs'
                      : 'border-[rgba(4,36,25,0.12)] bg-white hover:border-[#047857]/50 hover:bg-[#F6FAF8]/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold italic text-[#042419]">
                        {item.scientific_name}
                      </div>
                      <div className="truncate text-[11px] text-[#042419]/70">
                        {item.vernacular_name} · {item.family}
                      </div>
                    </div>
                    <span
                      className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                      style={{ backgroundColor: iucn.bg, color: iucn.fg }}
                    >
                      {item.iucn_status}
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-[#042419]/65">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-[#042419]/8 px-1.5 py-0.5 text-[#042419]">
                        {item.marker_gene}
                      </span>
                      <span>{item.realms.join(' · ')}</span>
                    </div>
                    <span className="font-semibold text-[#047857]">
                      {fmtInt(item.occurrence_count)} obs
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* === TAB 2: FASTA SEQUENCE MATCHER === */}
      {activeSubMode === 'fasta' && (
        <div className="space-y-3">
          {/* Honest Provenance Notice */}
          <div className="flex items-start gap-2 rounded-md border border-[#047857]/20 bg-[#ECFDF5]/60 p-2.5 text-[11px] leading-snug text-[#042419]/80">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#047857]" />
            <span>
              <strong className="font-semibold text-[#042419]">
                Referensi Barkode Ilustratif:
              </strong>{' '}
              sekuens rujukan &amp; kode aksesi/BIN merupakan placeholder lokal untuk kalibrasi penyelarasan, bukan rekaman GenBank/BOLD asli.
            </span>
          </div>

          {/* One-click DNA Sample Buttons */}
          <div className="space-y-1.5">
            <div className="eyebrow text-[10px] text-[#042419]/60">
              Sampel Barkode Cepat
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'rbcL', label: 'rbcL', sub: 'Meranti' },
                  { id: 'COI', label: 'COI', sub: 'Komodo' },
                  { id: '16S', label: '16S', sub: 'Wallacea' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={loadingSample !== null || seqLoading}
                  onClick={() => handleLoadSample(s.id)}
                  className="flex flex-col items-start rounded-md border border-[rgba(4,36,25,0.14)] bg-[#F6FAF8] px-2 py-1.5 text-left transition-colors hover:border-[#047857] hover:bg-[#ECFDF5] disabled:opacity-50"
                >
                  <span className="font-mono text-[10px] font-bold text-[#047857]">
                    {loadingSample === s.id ? 'Memuat…' : s.label}
                  </span>
                  <span className="text-[11px] font-semibold text-[#042419]">
                    {s.sub}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* FASTA Textarea */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="fasta-input"
                className="eyebrow text-[10px] text-[#042419]/65"
              >
                Input Sekuens DNA (FASTA)
              </label>
              {fasta && (
                <button
                  type="button"
                  onClick={() => {
                    setFasta('');
                    setSequenceResult(null);
                    setSeqError(null);
                  }}
                  className="text-[10px] font-semibold text-[#042419]/55 hover:text-[#E11D48]"
                >
                  Bersihkan
                </button>
              )}
            </div>
            <textarea
              id="fasta-input"
              rows={5}
              value={fasta}
              onChange={(e) => setFasta(e.target.value)}
              placeholder={'>sampel_01\nATGTCACCACAAACAGAGACTAAAGCAAGTGTTGGATTC...'}
              className="w-full rounded-md border border-[rgba(4,36,25,0.18)] bg-[#042419] p-2.5 font-mono text-[11px] leading-relaxed text-[#34D399] placeholder:text-white/35 focus:border-[#10B981] focus:outline-none"
            />
            <button
              type="button"
              disabled={seqLoading || !fasta.trim()}
              onClick={() => runSequenceMatch(fasta)}
              className="btn-emerald-sm w-full justify-center"
            >
              {seqLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Menyelaraskan sekuens…
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Cocokkan Barkode DNA
                </>
              )}
            </button>
          </div>

          {seqError && (
            <div className="flex items-start gap-2 rounded-md border border-[#E11D48]/30 bg-[#FFF1F2] p-2.5 text-xs text-[#E11D48]">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{seqError}</span>
            </div>
          )}

          {/* Alignment Results */}
          {sequenceResult && sequenceResult.valid && (
            <div className="space-y-2.5">
              {/* Sequence QC Strip */}
              <div className="grid grid-cols-3 gap-1.5 rounded-md border border-[rgba(4,36,25,0.14)] bg-[#F6FAF8] p-2 font-mono text-[10px]">
                <div>
                  <div className="text-[#042419]/55">Panjang</div>
                  <div className="font-semibold text-[#042419]">
                    {fmtInt(sequenceResult.sequence_length)} bp
                  </div>
                </div>
                <div>
                  <div className="text-[#042419]/55">GC%</div>
                  <div className="font-semibold text-[#042419]">
                    {fmtFixed(sequenceResult.gc_content_pct, 1)}%
                  </div>
                </div>
                <div>
                  <div className="text-[#042419]/55">Marker</div>
                  <div className="font-semibold text-[#047857]">
                    {sequenceResult.detected_marker ?? 'Umum'}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between font-mono text-[10px] text-[#042419]/65">
                <span className="inline-flex items-center gap-1 text-[#047857]">
                  <CheckCircle2 className="h-3 w-3" />
                  {sequenceResult.matches.length} kandidat kecocokan
                </span>
                <span>{provenanceLabel(sequenceResult.provenance)}</span>
              </div>

              {/* Ranked Match Cards */}
              <div className="space-y-2">
                {sequenceResult.matches.slice(0, 5).map((m, idx) => {
                  const iucn = IUCN_STYLE[m.iucn_status];
                  return (
                    <div
                      key={`${m.taxon_id}-${idx}`}
                      className={`rounded-md border p-2.5 ${
                        idx === 0
                          ? 'border-[#047857] bg-[#ECFDF5]/60'
                          : 'border-[rgba(4,36,25,0.12)] bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold italic text-[#042419]">
                            {m.scientific_name}
                          </div>
                          <div className="truncate text-[11px] text-[#042419]/70">
                            {m.vernacular_name} · {m.realm}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <span className="rounded bg-[#042419] px-1.5 py-0.5 font-mono text-[10px] text-[#34D399]">
                            {m.marker_gene}
                          </span>
                          <span
                            className="rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                            style={{ backgroundColor: iucn.bg, color: iucn.fg }}
                          >
                            {m.iucn_status}
                          </span>
                        </div>
                      </div>

                      {/* Identity Progress Bar */}
                      <div className="mt-2 space-y-1">
                        <div className="flex items-center justify-between font-mono text-[10px]">
                          <span className="font-semibold text-[#047857]">
                            {fmtFixed(m.identity_pct, 2)}% Identitas
                          </span>
                          <span className="text-[#042419]/65">
                            E={fmtEvalue(m.e_value)} · Bit {fmtFixed(m.bit_score, 0)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#042419]/10">
                          <div
                            className="h-full rounded-full bg-[#047857]"
                            style={{
                              width: `${Math.max(5, Math.min(100, m.identity_pct))}%`,
                            }}
                          />
                        </div>
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[10px] text-[#042419]/60">
                          Kode Placeholder: {m.accession_id} · {m.bold_bin}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSelectTaxon(m.taxon_id)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-[4px] bg-[#047857] px-2 py-1 text-[11px] font-bold text-white transition-colors hover:bg-[#065F46]"
                        >
                          <MapPin className="h-3 w-3" />
                          Proyeksikan ke Peta
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
