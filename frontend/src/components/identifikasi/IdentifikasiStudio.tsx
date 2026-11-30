'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  Dna,
  ExternalLink,
  ImagePlus,
  Leaf,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import {
  BIOREGION_COLOR,
  BIOREGIONS,
  fmtFixed,
  fmtInt,
  isTrue,
  safeUrl,
} from '@/lib/format';
import { IucnBadge, SourcePill } from '@/components/ui/Badges';
import type {
  Bioregion,
  DnaMatchResponse,
  Kingdom,
  OrganTag,
  SpeciesItem,
} from '@/lib/types';

type TabKey = 'flora' | 'dna';

const ORGAN_OPTIONS: Array<{ id: OrganTag; idLabel: string; enLabel: string }> = [
  { id: 'daun', idLabel: 'Daun', enLabel: 'Leaf' },
  { id: 'bunga', idLabel: 'Bunga', enLabel: 'Flower' },
  { id: 'buah', idLabel: 'Buah', enLabel: 'Fruit' },
  { id: 'kulit_batang', idLabel: 'Kulit Batang', enLabel: 'Bark' },
  { id: 'habitus', idLabel: 'Habitus', enLabel: 'Habit' },
  { id: 'morfologi', idLabel: 'Morfologi', enLabel: 'Morphology' },
  { id: 'habitat', idLabel: 'Habitat', enLabel: 'Habitat' },
];

const BASE_COLOR: Record<string, string> = {
  A: '#34D399',
  T: '#FB7185',
  C: '#5EEAD4',
  G: '#FCD34D',
};

const ELSA_URL = 'https://elsa.brin.go.id';
const BRIN_NEWS_URL =
  'https://brin.go.id/news/119138/lab-sekuensing-brin-dukung-riset-berbasis-data-genom';
const PLANTNET_FLORA_URL = 'https://identify.plantnet.org/id/k-world-flora/species';

export function IdentifikasiStudio() {
  const { lang, t } = useI18n();
  const searchParams = useSearchParams();

  const [tab, setTab] = useState<TabKey>('flora');

  // Tab 1: Flora & Morphology key state
  const [kingdom, setKingdom] = useState<Kingdom | ''>('Plantae');
  const [organ, setOrgan] = useState<OrganTag | ''>('');
  const [bioregion, setBioregion] = useState<Bioregion | ''>('');
  const [searchQ, setSearchQ] = useState('');
  const [speciesItems, setSpeciesItems] = useState<SpeciesItem[]>([]);
  const [speciesTotal, setSpeciesTotal] = useState(0);
  const [speciesLoading, setSpeciesLoading] = useState(false);
  const [speciesError, setSpeciesError] = useState<string | null>(null);
  const [localPhotoUrl, setLocalPhotoUrl] = useState<string | null>(null);
  const [localPhotoName, setLocalPhotoName] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Tab 2: DNA FASTA matcher state
  const [barcodeSamples, setBarcodeSamples] = useState<SpeciesItem[]>([]);
  const [loadingSampleSlug, setLoadingSampleSlug] = useState<string | null>(null);
  const [fasta, setFasta] = useState('');
  const [dnaResult, setDnaResult] = useState<DnaMatchResponse | null>(null);
  const [dnaLoading, setDnaLoading] = useState(false);
  const [dnaError, setDnaError] = useState<string | null>(null);

  // Sync URL ?tab=dna
  useEffect(() => {
    const pTab = searchParams.get('tab');
    if (pTab === 'dna') setTab('dna');
    if (pTab === 'flora') setTab('flora');
  }, [searchParams]);

  // Revoke local object URL cleanly on change/unmount
  useEffect(() => {
    return () => {
      if (localPhotoUrl) URL.revokeObjectURL(localPhotoUrl);
    };
  }, [localPhotoUrl]);

  // Fetch filtered species for Tab 1
  useEffect(() => {
    if (tab !== 'flora') return;
    const ac = new AbortController();
    setSpeciesLoading(true);
    setSpeciesError(null);

    api
      .species(
        {
          q: searchQ.trim() || undefined,
          kingdom: kingdom || undefined,
          bioregion: bioregion || undefined,
          organ: organ || undefined,
          limit: 36,
          sort: 'occurrences',
        },
        ac.signal,
      )
      .then((res) => {
        setSpeciesItems(res.items);
        setSpeciesTotal(res.total);
      })
      .catch((err) => {
        if (ac.signal.aborted) return;
        setSpeciesError(
          err instanceof Error
            ? err.message
            : t('Gagal memuat katalog identifikasi.', 'Failed to load catalog.'),
        );
      })
      .finally(() => {
        if (!ac.signal.aborted) setSpeciesLoading(false);
      });

    return () => ac.abort();
  }, [tab, kingdom, bioregion, organ, searchQ, t]);

  // Fetch 8 real barcoded species from D1/SQLite for Tab 2 example loader
  useEffect(() => {
    const ac = new AbortController();
    api
      .species({ has_barcode: 1, limit: 8, sort: 'occurrences' }, ac.signal)
      .then((res) => setBarcodeSamples(res.items))
      .catch(() => {
        /* ignore offline */
      });
    return () => ac.abort();
  }, []);

  const handleLocalPhoto = (file: File) => {
    if (localPhotoUrl) URL.revokeObjectURL(localPhotoUrl);
    setLocalPhotoUrl(URL.createObjectURL(file));
    setLocalPhotoName(file.name);
  };

  const runDnaMatch = async (seqText: string) => {
    const cleaned = seqText.trim();
    if (!cleaned) {
      setDnaError(
        t(
          'Masukkan sekuens DNA dalam format FASTA atau teks ATCG terlebih dahulu.',
          'Enter a FASTA or raw ATCG DNA sequence first.',
        ),
      );
      return;
    }
    setDnaLoading(true);
    setDnaError(null);
    try {
      const res = await api.dnaMatch(cleaned);
      setDnaResult(res);
    } catch (err) {
      setDnaError(
        err instanceof Error
          ? err.message
          : t('Gagal mencocokkan sekuens DNA.', 'DNA sequence matching failed.'),
      );
    } finally {
      setDnaLoading(false);
    }
  };

  const handleLoadRealBarcode = async (slug: string) => {
    setLoadingSampleSlug(slug);
    setDnaError(null);
    try {
      const detail = await api.speciesDetail(slug);
      if (!detail.sequence) {
        setDnaError(
          t(
            'Spesies ini belum memiliki sekuens GenBank tersimpan.',
            'This species does not have a stored GenBank sequence.',
          ),
        );
        return;
      }
      const header = `>${detail.accession ?? detail.slug} | ${detail.scientific_name} (${detail.gene ?? 'DNA'})`;
      const wrapped = (detail.sequence.match(/.{1,70}/g) ?? [detail.sequence]).join('\n');
      const fullFasta = `${header}\n${wrapped}`;
      setFasta(fullFasta);
      await runDnaMatch(fullFasta);
    } catch (err) {
      setDnaError(
        err instanceof Error
          ? err.message
          : t('Gagal mengambil contoh barcode NCBI.', 'Failed to load real NCBI barcode.'),
      );
    } finally {
      setLoadingSampleSlug(null);
    }
  };

  const gcChartData = useMemo(() => {
    if (!dnaResult?.gc_window) return [];
    return dnaResult.gc_window.map((w) => ({
      pos: `${w.start}`,
      gc: Number((w.gc ?? w.gc_percent ?? 0).toFixed(1)),
    }));
  }, [dnaResult]);

  return (
    <main className="mx-auto w-full max-w-[1320px] flex-1 px-5 py-10 sm:px-8">
      {/* Header */}
      <div className="mb-8 flex flex-col gap-4 border-b border-forest/[0.14] pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow mb-2 text-brand">
            {t('Laboratorium Identifikasi', 'Identification Lab')}
          </p>
          <h1 className="text-[clamp(1.75rem,3.2vw,2.5rem)] font-bold leading-[1.08] text-forest">
            {t(
              'Kunci Morfologi Flora Nusantara & Pencocokan DNA',
              'Indonesian Flora Morphological Key & DNA Matching',
            )}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-forest/70">
            {t(
              'Bandingkan karakter organ & foto lapangan secara visual, atau cocokkan sekuens FASTA Anda terhadap barcode NCBI GenBank asli.',
              'Compare organ traits and verified field photos side-by-side, or align your FASTA sequence against real NCBI GenBank barcodes.',
            )}
          </p>
        </div>

        <div
          role="tablist"
          aria-label={t('Mode identifikasi', 'Identification mode')}
          className="inline-grid grid-cols-2 gap-1 self-start rounded-lg border border-forest/[0.14] bg-white p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'flora'}
            onClick={() => setTab('flora')}
            className={`inline-flex items-center justify-center gap-2 rounded-[5px] px-4 py-2 text-xs font-bold transition-colors ${
              tab === 'flora'
                ? 'bg-forest text-white'
                : 'text-forest/75 hover:bg-canvas hover:text-forest'
            }`}
          >
            <Leaf className="h-3.5 w-3.5" />
            {t('Kunci Flora & Morfologi', 'Flora & Morphology Key')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'dna'}
            onClick={() => setTab('dna')}
            className={`inline-flex items-center justify-center gap-2 rounded-[5px] px-4 py-2 text-xs font-bold transition-colors ${
              tab === 'dna'
                ? 'bg-forest text-jade'
                : 'text-forest/75 hover:bg-canvas hover:text-forest'
            }`}
          >
            <Dna className="h-3.5 w-3.5" />
            {t('Pencocokan DNA (FASTA)', 'DNA Sequence Match')}
          </button>
        </div>
      </div>

      {/* === TAB 1: FLORA NUSANTARA & MORPHOLOGY KEY === */}
      {tab === 'flora' && (
        <div className="space-y-6">
          {/* Controls Bar + Local Photo Comparison */}
          <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
            <div className="card space-y-4 p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-forest/45" />
                  <input
                    type="search"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder={t(
                      'Cari nama spesies, famili, atau karakter lokal…',
                      'Search species name, family, or local name…',
                    )}
                    className="w-full rounded-[5px] border border-forest/[0.16] bg-white py-2 pl-9 pr-3 text-sm text-forest focus:border-brand focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  {(['', 'Plantae', 'Animalia'] as const).map((k) => (
                    <button
                      key={k || 'all'}
                      type="button"
                      onClick={() => setKingdom(k)}
                      className={`rounded-[5px] border px-3 py-2 text-xs font-semibold transition-colors ${
                        kingdom === k
                          ? 'border-brand bg-brand text-white'
                          : 'border-forest/[0.14] bg-canvas text-forest/80 hover:border-brand'
                      }`}
                    >
                      {k || t('Semua', 'All')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Organ Chips */}
              <div className="space-y-1.5">
                <div className="eyebrow !text-[10px] text-forest/60">
                  {t('Filter Organ & Karakter', 'Organ & Trait Filter')}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOrgan('')}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                      organ === ''
                        ? 'border-forest bg-forest text-jade'
                        : 'border-forest/[0.14] bg-white text-forest/75 hover:border-brand'
                    }`}
                  >
                    {t('Semua Organ', 'All Organs')}
                  </button>
                  {ORGAN_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setOrgan(organ === opt.id ? '' : opt.id)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                        organ === opt.id
                          ? 'border-brand bg-brand text-white'
                          : 'border-forest/[0.14] bg-white text-forest/75 hover:border-brand'
                      }`}
                    >
                      {lang === 'en' ? opt.enLabel : opt.idLabel}
                    </button>
                  ))}
                </div>
              </div>

              {/* Bioregion + Pl@ntNet External Reference */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-forest/[0.1] pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['', ...BIOREGIONS] as const).map((b) => (
                    <button
                      key={b || 'all-bio'}
                      type="button"
                      onClick={() => setBioregion(b)}
                      className={`rounded border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        bioregion === b
                          ? 'border-forest bg-forest text-white'
                          : 'border-forest/[0.14] bg-canvas text-forest/75 hover:border-brand'
                      }`}
                    >
                      {b || t('Semua Bioregion', 'All Bioregions')}
                    </button>
                  ))}
                </div>

                <a
                  href={PLANTNET_FLORA_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
                >
                  {t('Buka Pl@ntNet Flora', 'Open Pl@ntNet Flora')}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            {/* Honest Local Reference Photo Preview Card */}
            <div className="card flex flex-col justify-between p-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="eyebrow !text-[10px] text-forest/65">
                    {t('Foto Pembanding Lokal', 'Local Reference Photo')}
                  </span>
                  {localPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(localPhotoUrl);
                        setLocalPhotoUrl(null);
                        setLocalPhotoName(null);
                      }}
                      className="rounded p-0.5 text-forest/60 hover:text-rose-600"
                      aria-label={t('Hapus foto', 'Clear photo')}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleLocalPhoto(f);
                    e.target.value = '';
                  }}
                />

                {localPhotoUrl ? (
                  <div className="mt-2.5 space-y-1.5">
                    <div className="aspect-[4/3] overflow-hidden rounded-md border border-forest/[0.12] bg-canvas">
                      <img
                        src={localPhotoUrl}
                        alt={localPhotoName ?? 'Foto pembanding lokal'}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <p className="truncate font-mono text-[10px] text-forest/60">
                      {localPhotoName}
                    </p>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="mt-2.5 flex w-full flex-col items-center justify-center rounded-md border-2 border-dashed border-forest/[0.18] bg-canvas px-4 py-6 text-center transition-colors hover:border-brand"
                  >
                    <ImagePlus className="h-6 w-6 text-brand" />
                    <span className="mt-2 text-xs font-bold text-forest">
                      {t('Muat Foto Lapangan Anda', 'Preview Your Field Photo')}
                    </span>
                    <span className="mt-1 text-[11px] text-forest/60">
                      {t(
                        'Perbandingan visual lokal di peramban (tanpa unggah server)',
                        'Local browser preview for side-by-side visual comparison',
                      )}
                    </span>
                  </button>
                )}
              </div>

              <p className="mt-2.5 text-[10.5px] leading-snug text-forest/60">
                {t(
                  'Mode perbandingan visual murni berbasis kunci karakter — tidak menjalankan klaim AI palsu.',
                  'Pure visual trait comparison — no synthetic AI confidence scores.',
                )}
              </p>
            </div>
          </div>

          {/* Results Summary */}
          <div className="flex items-center justify-between text-xs text-forest/70">
            <span className="font-mono">
              {speciesLoading
                ? t('Menyaring spesies…', 'Filtering species…')
                : `${fmtInt(speciesTotal, lang)} ${t('spesies cocok', 'matching species')}`}
            </span>
            <SourcePill label={t('Foto Riil Terverifikasi', 'Verified Field Photos')} />
          </div>

          {speciesError && (
            <div className="flex items-start gap-2 rounded-md border border-rose-300 bg-rose-50 p-3 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{speciesError}</span>
            </div>
          )}

          {/* Photo-First Species Grid */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {speciesItems.map((sp) => (
              <article
                key={sp.slug}
                className="card group flex flex-col overflow-hidden transition-shadow hover:shadow-md"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-forest/5">
                  {!imgFailed[sp.slug] && sp.primary_photo_thumb ? (
                    <img
                      src={sp.primary_photo_thumb}
                      alt={`${sp.scientific_name} — ${sp.common_name_id}`}
                      loading="lazy"
                      onError={() =>
                        setImgFailed((p) => ({ ...p, [sp.slug]: true }))
                      }
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-forest/45">
                      {sp.scientific_name}
                    </div>
                  )}
                  <div className="absolute left-2.5 top-2.5">
                    <IucnBadge status={sp.iucn_status} lang={lang} />
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between p-3.5">
                  <div>
                    <h2 className="text-sm font-bold italic text-forest">
                      {sp.scientific_name}
                    </h2>
                    <p className="text-xs text-forest/70">
                      {sp.common_name_id}
                      {sp.family ? ` · ${sp.family}` : ''}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                      <span
                        className="rounded px-1.5 py-0.5 font-semibold text-white"
                        style={{
                          backgroundColor:
                            BIOREGION_COLOR[sp.bioregion] ?? '#047857',
                        }}
                      >
                        {sp.bioregion}
                      </span>
                      {isTrue(sp.has_barcode) && sp.gene && (
                        <span className="rounded bg-forest px-1.5 py-0.5 text-jade">
                          NCBI {sp.gene}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-forest/[0.1] pt-2.5">
                    <Link
                      href={`/spesies?id=${encodeURIComponent(sp.slug)}`}
                      className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                    >
                      {t('Dossier Spesies', 'Species Dossier')}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                    <a
                      href={safeUrl(sp.plantnet_url) ?? PLANTNET_FLORA_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[10.5px] text-forest/65 hover:text-brand"
                    >
                      Pl@ntNet
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* === TAB 2: REAL NCBI FASTA MATCHER === */}
      {tab === 'dna' && (
        <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
          {/* Left Column: Input + Real Sample Picker + ELSA BRIN Referral */}
          <div className="space-y-4">
            <div className="card space-y-3.5 p-4 sm:p-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="eyebrow !text-[10px] text-forest/65">
                    {t('Muat Contoh Barcode NCBI Riil', 'Load Real NCBI Barcode Sample')}
                  </span>
                  <span className="font-mono text-[10px] text-brand">
                    NCBI GenBank
                  </span>
                </div>

                {barcodeSamples.length > 0 ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    {barcodeSamples.slice(0, 6).map((sp) => (
                      <button
                        key={sp.slug}
                        type="button"
                        disabled={loadingSampleSlug !== null || dnaLoading}
                        onClick={() => void handleLoadRealBarcode(sp.slug)}
                        className="flex flex-col items-start rounded-md border border-forest/[0.14] bg-canvas px-2.5 py-1.5 text-left transition-colors hover:border-brand hover:bg-emerald-50/60 disabled:opacity-50"
                      >
                        <span className="truncate w-full text-[11px] font-bold italic text-forest">
                          {loadingSampleSlug === sp.slug
                            ? t('Memuat…', 'Loading…')
                            : sp.scientific_name}
                        </span>
                        <span className="font-mono text-[10px] text-brand">
                          {sp.gene ?? 'DNA'} · {sp.accession ?? 'NCBI'}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="rounded bg-canvas px-3 py-2 font-mono text-[11px] text-forest/60">
                    {t(
                      'Memuat daftar contoh barcode NCBI riil…',
                      'Loading real NCBI barcode examples…',
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="dna-fasta-input"
                    className="eyebrow !text-[10px] text-forest/65"
                  >
                    {t('Sekuens DNA (FASTA / ATCG ≥ 30 bp)', 'DNA Sequence (FASTA / ATCG ≥ 30 bp)')}
                  </label>
                  {fasta && (
                    <button
                      type="button"
                      onClick={() => {
                        setFasta('');
                        setDnaResult(null);
                        setDnaError(null);
                      }}
                      className="text-[11px] font-semibold text-forest/60 hover:text-rose-600"
                    >
                      {t('Bersihkan', 'Clear')}
                    </button>
                  )}
                </div>

                <textarea
                  id="dna-fasta-input"
                  rows={7}
                  value={fasta}
                  onChange={(e) => setFasta(e.target.value)}
                  placeholder={t(
                    '>sampel_anda\nATGTCACCACAAACAGAGACTAAAGCAAGTGTTGGATTC...',
                    '>your_sample\nATGTCACCACAAACAGAGACTAAAGCAAGTGTTGGATTC...',
                  )}
                  className="w-full rounded-md border border-forest/[0.18] bg-[#0B1220] p-3 font-mono text-[11px] leading-relaxed text-jade placeholder:text-white/35 focus:border-glow focus:outline-none"
                />

                <button
                  type="button"
                  disabled={dnaLoading || !fasta.trim()}
                  onClick={() => void runDnaMatch(fasta)}
                  className="btn-emerald w-full justify-center !py-2.5 !text-sm"
                >
                  {dnaLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t('Menyelaraskan terhadap NCBI GenBank…', 'Aligning against NCBI GenBank…')}
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      {t('Cocokkan Sekuens DNA', 'Match DNA Sequence')}
                    </>
                  )}
                </button>
              </div>

              {dnaError && (
                <div className="flex items-start gap-2 rounded-md border border-rose-300 bg-rose-50 p-2.5 text-xs text-rose-700">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{dnaError}</span>
                </div>
              )}
            </div>

            {/* Clean ELSA BRIN Sequencing Referral Banner */}
            <div className="rounded-[10px] border border-brand/25 bg-forest p-4 text-white">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand text-white">
                  <Building2 className="h-4 w-4" />
                </div>
                <div className="space-y-2">
                  <p className="text-xs leading-relaxed text-white/90">
                    {t(
                      'Belum memiliki sekuens FASTA? Ajukan layanan sekuensing sampel di ',
                      "Don't have a FASTA sequence yet? Request physical sample sequencing at ",
                    )}
                    <strong className="font-bold text-jade">
                      ELSA BRIN (Lab Sekuensing Genom BRIN Cibinong)
                    </strong>
                    .
                  </p>
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    <a
                      href={ELSA_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded bg-brand px-2.5 py-1 text-[11px] font-bold text-white hover:bg-brand-hover"
                    >
                      ELSA BRIN
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <a
                      href={BRIN_NEWS_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-white/20 px-2.5 py-1 text-[11px] font-semibold text-white/90 hover:bg-white/10"
                    >
                      {t('Profil Lab BRIN', 'BRIN Lab News')}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <Link
                      href="/layanan-genom"
                      className="inline-flex items-center gap-1 rounded border border-jade/40 px-2.5 py-1 text-[11px] font-semibold text-jade hover:bg-white/10"
                    >
                      {t('17 Lab Genom', '17 Genomic Labs')} →
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Alignment Results + Monospace Alignment + GC% Window Chart */}
          <div className="space-y-5">
            {!dnaResult && !dnaLoading && (
              <div className="card flex min-h-[340px] flex-col items-center justify-center p-8 text-center">
                <Dna className="h-10 w-10 text-brand/45" />
                <h2 className="mt-3 text-base font-bold text-forest">
                  {t(
                    'Siap Menyelaraskan Barcode DNA Asli',
                    'Ready to Align Real DNA Barcodes',
                  )}
                </h2>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-forest/65">
                  {t(
                    'Pilih salah satu contoh barcode NCBI GenBank di kiri atau tempel sekuens FASTA Anda untuk melihat % identitas, alignment basa A/T/C/G, dan profil GC%.',
                    'Pick a real NCBI GenBank sample on the left or paste your own FASTA sequence to inspect % identity, A/T/C/G alignment, and sliding-window GC%.',
                  )}
                </p>
              </div>
            )}

            {dnaResult && (
              <>
                {/* Sequence Summary KPIs */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="card p-3.5">
                    <div className="eyebrow !text-[10px] text-forest/55">
                      {t('Panjang Kueri', 'Query Length')}
                    </div>
                    <div className="num-mono mt-1 text-xl font-semibold text-forest">
                      {fmtInt(dnaResult.sequence_length, lang)} bp
                    </div>
                  </div>
                  <div className="card p-3.5">
                    <div className="eyebrow !text-[10px] text-forest/55">
                      {t('Kandungan GC', 'GC Content')}
                    </div>
                    <div className="num-mono mt-1 text-xl font-semibold text-brand">
                      {dnaResult.gc_percent !== undefined
                        ? `${fmtFixed(dnaResult.gc_percent, 1, lang)}%`
                        : '—'}
                    </div>
                  </div>
                  <div className="card p-3.5">
                    <div className="eyebrow !text-[10px] text-forest/55">
                      {t('Kandidat Cocok', 'Matched Taxa')}
                    </div>
                    <div className="num-mono mt-1 text-xl font-semibold text-forest">
                      {fmtInt(dnaResult.matches.length, lang)}
                    </div>
                  </div>
                </div>

                {/* Top Matched Real Species Cards */}
                <div className="space-y-3">
                  {dnaResult.matches.map((m, idx) => {
                    const photo = m.primary_photo_thumb ?? m.primary_photo_url;
                    return (
                      <div
                        key={`${m.slug}-${idx}`}
                        className={`card overflow-hidden p-4 ${
                          idx === 0 ? 'border-brand ring-1 ring-brand/20' : ''
                        }`}
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                          <div className="h-16 w-20 shrink-0 overflow-hidden rounded-md border border-forest/[0.12] bg-canvas">
                            {photo && !imgFailed[`dna-${m.slug}`] ? (
                              <img
                                src={photo}
                                alt={m.scientific_name}
                                loading="lazy"
                                onError={() =>
                                  setImgFailed((p) => ({
                                    ...p,
                                    [`dna-${m.slug}`]: true,
                                  }))
                                }
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center font-mono text-[10px] text-forest/45">
                                DNA
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <h3 className="text-sm font-bold italic text-forest">
                                  {m.scientific_name}
                                </h3>
                                <p className="text-xs text-forest/70">
                                  {m.common_name_id}
                                </p>
                              </div>
                              <div className="text-right font-mono">
                                <div className="text-base font-bold text-brand">
                                  {fmtFixed(m.identity_pct, 2, lang)}%
                                </div>
                                <div className="text-[10px] text-forest/60">
                                  {fmtInt(m.overlap_bp, lang)} bp overlap
                                </div>
                              </div>
                            </div>

                            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-forest/[0.08] pt-2">
                              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                                {m.gene && (
                                  <span className="rounded bg-forest px-1.5 py-0.5 text-[10px] text-jade">
                                    {m.gene}
                                  </span>
                                )}
                                {m.accession && safeUrl(m.accession_url) ? (
                                  <a
                                    href={safeUrl(m.accession_url)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
                                  >
                                    NCBI {m.accession}
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                ) : (
                                  <span className="text-forest/60">
                                    {m.accession ?? '—'}
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-3">
                                <Link
                                  href={`/struktur?species=${encodeURIComponent(m.slug)}`}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-forest/75 hover:text-brand hover:underline"
                                >
                                  {t('Struktur 3D →', '3D Structure →')}
                                </Link>
                                <Link
                                  href={`/spesies?id=${encodeURIComponent(m.slug)}`}
                                  className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                                >
                                  {t('Lihat Spesies', 'Open Species')}
                                  <ArrowUpRight className="h-3.5 w-3.5" />
                                </Link>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Color-coded Alignment Viewer for Top Match */}
                        {idx === 0 && m.alignment && (
                          <div className="mt-3.5 rounded-md bg-[#0B1220] p-3">
                            <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] text-white/60">
                              <span>
                                {t('Alignment Sekuens (Kueri vs Referensi NCBI)', 'Sequence Alignment (Query vs NCBI Reference)')}
                              </span>
                              <span className="text-jade">
                                A · T · C · G
                              </span>
                            </div>
                            <div className="scrollbar-thin overflow-x-auto font-mono text-[11px] leading-relaxed">
                              <AlignmentLine
                                label="QRY"
                                seq={m.alignment.query_aligned}
                                refSeq={m.alignment.ref_aligned}
                              />
                              <div className="whitespace-pre text-white/45">
                                <span className="inline-block w-10 text-white/35">
                                  {'    '}
                                </span>
                                {m.alignment.match_line}
                              </div>
                              <AlignmentLine
                                label="REF"
                                seq={m.alignment.ref_aligned}
                                refSeq={m.alignment.query_aligned}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* GC% Sliding Window Recharts Chart */}
                {gcChartData.length > 0 && (
                  <div className="card p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-xs font-bold text-forest">
                        {t('Profil GC% Sliding-Window', 'GC% Sliding-Window Profile')}
                      </h3>
                      <span className="font-mono text-[10px] text-forest/60">
                        % G+C
                      </span>
                    </div>
                    <div className="h-44 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart
                          data={gcChartData}
                          margin={{ top: 6, right: 8, left: -18, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="2 3"
                            vertical={false}
                            stroke="rgba(4, 36, 25, 0.08)"
                          />
                          <XAxis
                            dataKey="pos"
                            tick={{
                              fontSize: 10,
                              fill: 'rgba(4, 36, 25, 0.65)',
                              fontFamily: '"JetBrains Mono", monospace',
                            }}
                            axisLine={{ stroke: 'rgba(4, 36, 25, 0.14)' }}
                            tickLine={false}
                          />
                          <YAxis
                            domain={[0, 100]}
                            unit="%"
                            tick={{
                              fontSize: 10,
                              fill: 'rgba(4, 36, 25, 0.65)',
                              fontFamily: '"JetBrains Mono", monospace',
                            }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#042419',
                              border: '1px solid rgba(52, 211, 153, 0.3)',
                              borderRadius: '6px',
                              fontSize: '11px',
                              color: '#FFFFFF',
                              fontFamily: '"JetBrains Mono", monospace',
                            }}
                            formatter={(val) => [`${val}%`, 'GC']}
                            labelFormatter={(lbl) => `Pos ${lbl} bp`}
                          />
                          <Area
                            type="monotone"
                            dataKey="gc"
                            stroke="#047857"
                            strokeWidth={2}
                            fill="#10B981"
                            fillOpacity={0.22}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function AlignmentLine({
  label,
  seq,
  refSeq,
}: {
  label: string;
  seq: string;
  refSeq: string;
}) {
  return (
    <div className="whitespace-pre">
      <span className="inline-block w-10 text-white/45">{label} </span>
      {seq.split('').map((ch, i) => {
        const up = ch.toUpperCase();
        const mismatch = refSeq[i] && refSeq[i].toUpperCase() !== up && up !== '-';
        return (
          <span
            key={i}
            style={{
              color: BASE_COLOR[up] ?? '#CBD5E1',
              backgroundColor: mismatch ? 'rgba(225, 29, 72, 0.35)' : undefined,
            }}
          >
            {ch}
          </span>
        );
      })}
    </div>
  );
}
