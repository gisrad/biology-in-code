'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowUpRight,
  Building2,
  Compass,
  ExternalLink,
  Globe2,
  Hexagon,
  Layers,
  MapPin,
  Navigation,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import {
  BIOREGION_COLOR,
  BIOREGIONS,
  fmtDate,
  fmtFixed,
  fmtInt,
  GAP_STYLE,
  isTrue,
  safeUrl,
} from '@/lib/format';
import { SourcePill } from '@/components/ui/Badges';
import type {
  Bioregion,
  GenomicLab,
  H3Cell,
  H3Resolution,
  Kingdom,
  OccurrencePoint,
  SpeciesItem,
  TurnoverResponse,
} from '@/lib/types';
import type { FlyTarget, MapLayerFlags } from './BioMapCanvas';

const BioMapCanvas = dynamic(() => import('./BioMapCanvas'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#EAF3EF]">
      <div className="rounded-md border border-forest/[0.14] bg-white px-4 py-2.5 font-mono text-xs text-brand shadow-xs">
        Memuat kanvas geospasial MapLibre + deck.gl…
      </div>
    </div>
  ),
});

type SidebarTab = 'layers' | 'gaps';
type InspectorSelection =
  | { kind: 'occurrence'; data: OccurrencePoint }
  | { kind: 'cell'; data: H3Cell }
  | { kind: 'lab'; data: GenomicLab }
  | null;

export function PetaWorkbench() {
  const { lang, t } = useI18n();
  const searchParams = useSearchParams();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('layers');
  const [basemap, setBasemap] = useState<'light' | 'dark'>('light');

  // Layer toggles
  const [layers, setLayers] = useState<MapLayerFlags>({
    occurrences: true,
    h3: true,
    wallace: true,
    weber: true,
    lydekker: true,
    labs: true,
  });

  // Filters
  const [kingdom, setKingdom] = useState<Kingdom | ''>('');
  const [bioregion, setBioregion] = useState<Bioregion | ''>('');
  const [speciesSlug, setSpeciesSlug] = useState<string>('');
  const [h3Resolution, setH3Resolution] = useState<H3Resolution>(4);
  const [h3Metric, setH3Metric] = useState<'density' | 'gap'>('density');
  const [extruded, setExtruded] = useState(false);
  const [labRegionFilter, setLabRegionFilter] = useState<'ALL' | 'ID' | 'ASEAN'>('ALL');

  // Data state
  const [speciesOptions, setSpeciesOptions] = useState<SpeciesItem[]>([]);
  const [occurrences, setOccurrences] = useState<OccurrencePoint[]>([]);
  const [occTotal, setOccTotal] = useState<number>(0);
  const [cells, setCells] = useState<H3Cell[]>([]);
  const [turnover, setTurnover] = useState<TurnoverResponse | null>(null);
  const [labs, setLabs] = useState<GenomicLab[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  // Selection & camera
  const [selection, setSelection] = useState<InspectorSelection>(null);
  const [flyTarget, setFlyTarget] = useState<FlyTarget | null>(null);
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});

  // Collapse sidebar on narrow mobile viewports on first render
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  }, []);

  // Read initial query params (?species=, ?metric=gap, ?layer=h3)
  useEffect(() => {
    const spSpecies = searchParams.get('species');
    const spMetric = searchParams.get('metric');
    const spBioregion = searchParams.get('bioregion') as Bioregion | null;

    if (spSpecies) setSpeciesSlug(spSpecies);
    if (spMetric === 'gap') {
      setH3Metric('gap');
      setSidebarTab('gaps');
    }
    if (spBioregion && BIOREGIONS.includes(spBioregion)) {
      setBioregion(spBioregion);
    }
  }, [searchParams]);

  // Load species selector options + turnover lines + labs once
  useEffect(() => {
    const ac = new AbortController();
    Promise.allSettled([
      api.species({ limit: 120, sort: 'occurrences' }, ac.signal),
      api.turnover(ac.signal),
      api.labs({}, ac.signal),
    ]).then(([spRes, turnRes, labRes]) => {
      if (ac.signal.aborted) return;
      if (spRes.status === 'fulfilled') setSpeciesOptions(spRes.value.items);
      if (turnRes.status === 'fulfilled') setTurnover(turnRes.value);
      if (labRes.status === 'fulfilled') {
        // Plot Indonesian & ASEAN sequencing centers cleanly on regional map
        setLabs(labRes.value.items.filter((l) => l.region === 'ID' || l.region === 'ASEAN'));
      }
    });
    return () => ac.abort();
  }, []);

  // Load real GBIF occurrences reactively
  useEffect(() => {
    const ac = new AbortController();
    setLoading(true);
    setApiError(null);

    api
      .occurrences(
        {
          species: speciesSlug || undefined,
          kingdom: kingdom || undefined,
          bioregion: bioregion || undefined,
          limit: 1000,
        },
        ac.signal,
      )
      .then((res) => {
        setOccurrences(res.items);
        setOccTotal(res.total ?? res.items.length);
        if (speciesSlug && res.items.length > 0) {
          const avgLat = res.items.reduce((s, p) => s + p.lat, 0) / res.items.length;
          const avgLon = res.items.reduce((s, p) => s + p.lon, 0) / res.items.length;
          setFlyTarget({ lat: avgLat, lon: avgLon, zoom: 5.4, nonce: Date.now() });
        }
      })
      .catch((err) => {
        if (ac.signal.aborted) return;
        setApiError(err instanceof Error ? err.message : t('Gagal memuat titik GBIF.', 'Failed to load GBIF points.'));
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });

    return () => ac.abort();
  }, [speciesSlug, kingdom, bioregion, t]);

  // Load real H3 summary reactively
  useEffect(() => {
    const ac = new AbortController();
    api
      .h3Summary(h3Resolution, bioregion || undefined, 1000, ac.signal)
      .then((res) => setCells(res.cells))
      .catch(() => {
        /* handled by error banner if API unavailable */
      });
    return () => ac.abort();
  }, [h3Resolution, bioregion]);

  const visibleLabs = useMemo(() => {
    if (labRegionFilter === 'ALL') return labs;
    return labs.filter((l) => l.region === labRegionFilter);
  }, [labs, labRegionFilter]);

  const topGapCells = useMemo(
    () => [...cells].sort((a, b) => b.gap_score - a.gap_score).slice(0, 12),
    [cells],
  );

  const toggleLayer = (k: keyof MapLayerFlags) =>
    setLayers((prev) => ({ ...prev, [k]: !prev[k] }));

  const flyTo = (lat: number, lon: number, zoom = 7.0) =>
    setFlyTarget({ lat, lon, zoom, nonce: Date.now() });

  const handleSelectOccurrence = (occ: OccurrencePoint) => {
    setSelection({ kind: 'occurrence', data: occ });
    flyTo(occ.lat, occ.lon, 7.2);
  };

  const handleSelectCell = (cell: H3Cell) => {
    setSelection({ kind: 'cell', data: cell });
    flyTo(cell.center_lat, cell.center_lon, h3Resolution === 5 ? 7.6 : 6.6);
  };

  const handleSelectLab = (lab: GenomicLab) => {
    setSelection({ kind: 'lab', data: lab });
    flyTo(lab.lat, lab.lon, 9.5);
  };

  const biogeographyLines = turnover?.lines ?? turnover?.geojson ?? null;

  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 top-16 z-20 bg-forest/35 backdrop-blur-[1px] lg:hidden"
          aria-hidden
        />
      )}

      {/* Left Pure Geospatial Sidebar */}
      <aside
        aria-label={t('Panel Kontrol Peta', 'Map Control Panel')}
        className={`fixed inset-y-0 left-0 top-16 z-30 flex w-[min(368px,92vw)] flex-col border-r border-forest/[0.14] bg-white transition-transform duration-200 lg:static lg:top-0 lg:z-10 lg:shrink-0 lg:transition-all ${
          sidebarOpen
            ? 'translate-x-0 lg:w-[368px]'
            : '-translate-x-full lg:w-0 lg:overflow-hidden lg:border-r-0'
        }`}
      >
        <div className="border-b border-forest/[0.14] px-3.5 pb-2.5 pt-3">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-glow" />
              <span className="eyebrow !text-[10.5px] font-semibold text-forest">
                {t('Peta Geospasial Nusantara', 'Indonesia Geospatial Workbench')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label={t('Tutup panel peta', 'Collapse map panel')}
              className="rounded p-1 text-forest/60 hover:bg-canvas hover:text-forest"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-md border border-forest/[0.12] bg-canvas p-1">
            <button
              type="button"
              onClick={() => setSidebarTab('layers')}
              className={`inline-flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs font-bold transition-colors ${
                sidebarTab === 'layers'
                  ? 'bg-forest text-white'
                  : 'text-forest/75 hover:text-forest'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              {t('Lapisan & Filter', 'Layers & Filters')}
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('gaps')}
              className={`inline-flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs font-bold transition-colors ${
                sidebarTab === 'gaps'
                  ? 'bg-forest text-jade'
                  : 'text-forest/75 hover:text-forest'
              }`}
            >
              <Hexagon className="h-3.5 w-3.5" />
              {t('Celah H3 & βW', 'H3 Gaps & βW')}
            </button>
          </div>
        </div>

        <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto p-3.5">
          {apiError && (
            <div className="rounded-md border border-rose-300 bg-rose-50 p-2.5 text-xs text-rose-700">
              {apiError}
            </div>
          )}

          {sidebarTab === 'layers' && (
            <>
              {/* Layer Visibility Switches */}
              <section className="space-y-2">
                <div className="eyebrow !text-[10px] text-forest/60">
                  {t('Lapisan Aktif', 'Active Layers')}
                </div>
                <div className="space-y-1.5 rounded-md border border-forest/[0.12] bg-canvas/60 p-2.5 text-xs">
                  <SwitchRow
                    label={t('Titik GBIF Riil', 'Real GBIF Occurrences')}
                    count={fmtInt(occurrences.length, lang)}
                    checked={layers.occurrences}
                    onChange={() => toggleLayer('occurrences')}
                  />
                  <SwitchRow
                    label={t('Grid H3 Kepadatan & Celah', 'H3 Density & Sampling Gap')}
                    count={fmtInt(cells.length, lang)}
                    checked={layers.h3}
                    onChange={() => toggleLayer('h3')}
                  />
                  <SwitchRow
                    label={t('Pin Lab Genom (BRIN & ASEAN)', 'Genomic Labs (BRIN & ASEAN)')}
                    count={fmtInt(visibleLabs.length, lang)}
                    checked={layers.labs}
                    onChange={() => toggleLayer('labs')}
                  />
                </div>
              </section>

              {/* GBIF Filter Controls */}
              <section className="space-y-3 rounded-md border border-forest/[0.12] bg-white p-3">
                <div className="flex items-center justify-between">
                  <span className="eyebrow !text-[10px] text-forest/65">
                    {t('Filter Catatan GBIF', 'Filter GBIF Records')}
                  </span>
                  {(kingdom || bioregion || speciesSlug) && (
                    <button
                      type="button"
                      onClick={() => {
                        setKingdom('');
                        setBioregion('');
                        setSpeciesSlug('');
                      }}
                      className="text-[11px] font-semibold text-brand hover:underline"
                    >
                      Reset
                    </button>
                  )}
                </div>

                {/* Kingdom */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-forest/70">
                    Kingdom
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {(['', 'Plantae', 'Animalia'] as const).map((k) => (
                      <button
                        key={k || 'all-k'}
                        type="button"
                        onClick={() => setKingdom(k)}
                        className={`rounded border px-2 py-1 text-xs font-semibold transition-colors ${
                          kingdom === k
                            ? 'border-brand bg-brand text-white'
                            : 'border-forest/[0.14] bg-canvas text-forest/75 hover:border-brand'
                        }`}
                      >
                        {k || t('Semua', 'All')}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Bioregion */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-forest/70">
                    {t('Bioregion', 'Bioregion')}
                  </label>
                  <div className="grid grid-cols-4 gap-1">
                    {(['', ...BIOREGIONS] as const).map((b) => (
                      <button
                        key={b || 'all-b'}
                        type="button"
                        onClick={() => setBioregion(b)}
                        className={`rounded border px-1.5 py-1 text-[11px] font-semibold transition-colors ${
                          bioregion === b
                            ? 'border-forest bg-forest text-jade'
                            : 'border-forest/[0.14] bg-canvas text-forest/75 hover:border-brand'
                        }`}
                      >
                        {b || t('Semua', 'All')}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Species Selector */}
                <div className="space-y-1">
                  <label
                    htmlFor="peta-species-select"
                    className="text-[11px] font-semibold text-forest/70"
                  >
                    {t('Spesies Spesifik', 'Specific Species')}
                  </label>
                  <select
                    id="peta-species-select"
                    value={speciesSlug}
                    onChange={(e) => setSpeciesSlug(e.target.value)}
                    className="w-full rounded-[5px] border border-forest/[0.18] bg-white px-2.5 py-1.5 text-xs text-forest focus:border-brand focus:outline-none"
                  >
                    <option value="">
                      {t('Semua spesies (120 taksa)', 'All species (120 taxa)')}
                    </option>
                    {speciesOptions.map((sp) => (
                      <option key={sp.slug} value={sp.slug}>
                        {sp.scientific_name} — {sp.common_name_id} ({sp.occurrence_count})
                      </option>
                    ))}
                  </select>
                </div>
              </section>

              {/* H3 Controls */}
              <section className="space-y-2.5 rounded-md border border-forest/[0.12] bg-white p-3">
                <div className="eyebrow !text-[10px] text-forest/65">
                  {t('Agregasi Heksagonal H3', 'H3 Hexagonal Aggregation')}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setH3Metric('density')}
                    className={`rounded-[5px] border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      h3Metric === 'density'
                        ? 'border-brand bg-brand text-white'
                        : 'border-forest/[0.14] bg-canvas text-forest/75 hover:border-brand'
                    }`}
                  >
                    {t('Kepadatan GBIF', 'GBIF Density')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setH3Metric('gap')}
                    className={`rounded-[5px] border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      h3Metric === 'gap'
                        ? 'border-amber-600 bg-amber-600 text-white'
                        : 'border-forest/[0.14] bg-canvas text-forest/75 hover:border-amber-600'
                    }`}
                  >
                    {t('Skor Celah Sampling', 'Sampling Gap Score')}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {([4, 5] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setH3Resolution(r)}
                      className={`rounded border px-2 py-1.5 font-mono text-xs font-semibold transition-colors ${
                        h3Resolution === r
                          ? 'border-forest bg-forest text-jade'
                          : 'border-forest/[0.14] bg-canvas text-forest/80 hover:border-brand'
                      }`}
                    >
                      R{r} ({r === 4 ? '~22km' : '~8,5km'})
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setExtruded((v) => !v)}
                    className={`rounded border px-2 py-1.5 font-mono text-xs font-semibold transition-colors ${
                      extruded
                        ? 'border-forest bg-forest text-jade'
                        : 'border-forest/[0.14] bg-canvas text-forest/80 hover:border-brand'
                    }`}
                  >
                    {extruded ? '3D On' : '2D'}
                  </button>
                </div>
              </section>

              {/* Genomic Labs Quick Focus */}
              <section className="space-y-2 rounded-md border border-forest/[0.12] bg-white p-3">
                <div className="flex items-center justify-between">
                  <span className="eyebrow !text-[10px] text-forest/65">
                    {t('Pin Lab Sekuensing Genom', 'Genomic Sequencing Labs')}
                  </span>
                  <Link
                    href="/layanan-genom"
                    className="text-[11px] font-semibold text-brand hover:underline"
                  >
                    {t('Direktori', 'Directory')} →
                  </Link>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'ALL', label: t('ID + ASEAN', 'ID + ASEAN') },
                      { id: 'ID', label: 'Indonesia' },
                      { id: 'ASEAN', label: 'ASEAN' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLabRegionFilter(opt.id)}
                      className={`rounded border px-2 py-1 text-[11px] font-semibold transition-colors ${
                        labRegionFilter === opt.id
                          ? 'border-forest bg-forest text-jade'
                          : 'border-forest/[0.14] bg-canvas text-forest/75 hover:border-brand'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
                  {visibleLabs.slice(0, 6).map((lab) => (
                    <button
                      key={lab.slug}
                      type="button"
                      onClick={() => handleSelectLab(lab)}
                      className="flex w-full items-center justify-between gap-2 rounded border border-forest/[0.1] bg-canvas/50 px-2.5 py-1.5 text-left text-xs transition-colors hover:border-brand hover:bg-emerald-50/50"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-forest">
                          {lab.short_name}
                        </div>
                        <div className="truncate font-mono text-[10px] text-forest/60">
                          {lab.city}, {lab.country}
                        </div>
                      </div>
                      <Navigation className="h-3 w-3 shrink-0 text-brand" />
                    </button>
                  ))}
                </div>
              </section>
            </>
          )}

          {sidebarTab === 'gaps' && (
            <>
              {/* Sampling Gap Summary */}
              <div className="rounded-md border border-forest/[0.14] bg-forest p-3 text-white">
                <div className="flex items-center justify-between">
                  <span className="eyebrow !text-[10px] text-jade">
                    {t('Celah Sampling H3 Riil', 'Real H3 Sampling Gaps')}
                  </span>
                  <span className="font-mono text-[10px] text-white/70">
                    R{h3Resolution} · {fmtInt(cells.length, lang)} {t('sel', 'cells')}
                  </span>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-white/75">
                  {t(
                    '100% dihitung dari catatan GBIF Indonesia riil: sel dengan skor celah tinggi memiliki kepadatan observasi rendah dan cakupan barcode NCBI minimal.',
                    '100% computed from real GBIF Indonesia occurrences: high gap-score cells combine low observation density and low NCBI barcode coverage.',
                  )}
                </p>
                <div className="mt-2.5 flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setLayers((p) => ({ ...p, h3: true }));
                      setH3Metric('gap');
                    }}
                    className="btn-emerald-sm flex-1 justify-center !py-1.5 !text-xs"
                  >
                    {t('Aktifkan Peta Celah', 'Highlight Gap Map')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtruded((v) => !v)}
                    className="rounded-[5px] border border-white/20 px-2.5 py-1.5 font-mono text-xs text-jade hover:bg-white/10"
                  >
                    {extruded ? '2D' : '3D'}
                  </button>
                </div>
              </div>

              {/* Top Sampling Gap Leaderboard */}
              <section className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 eyebrow !text-[10px] text-forest/65">
                    <Compass className="h-3.5 w-3.5 text-amber-600" />
                    {t('Sel Celah Sampling Tertinggi', 'Top Sampling Gap Cells')}
                  </span>
                  <span className="font-mono text-[10px] text-forest/55">
                    {t('Klik untuk fokus', 'Click to fly')}
                  </span>
                </div>

                {topGapCells.map((cell, idx) => {
                  const style = GAP_STYLE[cell.gap_tier] ?? GAP_STYLE.Moderate;
                  const active =
                    selection?.kind === 'cell' &&
                    selection.data.h3_index === cell.h3_index;
                  return (
                    <button
                      key={cell.h3_index}
                      type="button"
                      onClick={() => {
                        setLayers((p) => ({ ...p, h3: true }));
                        setH3Metric('gap');
                        handleSelectCell(cell);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-md border p-2.5 text-left transition-colors ${
                        active
                          ? 'border-amber-600 bg-amber-50/70'
                          : 'border-forest/[0.12] bg-white hover:border-amber-600/50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] font-bold text-forest/45">
                            #{idx + 1}
                          </span>
                          <span className="truncate font-mono text-[11px] font-semibold text-forest">
                            {cell.h3_index}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-forest/65">
                          {cell.bioregion} · GBIF={fmtInt(cell.occurrence_count, lang)} · S={cell.species_count}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-0.5">
                        <span className="font-mono text-xs font-bold text-amber-700">
                          {fmtFixed(cell.gap_score, 3, lang)}
                        </span>
                        <span
                          className="rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white"
                          style={{ backgroundColor: style.color }}
                        >
                          {lang === 'en' ? style.enLabel : style.idLabel}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </section>

              {/* Whittaker Beta-Turnover Matrix */}
              {turnover && (
                <section className="space-y-2 border-t border-forest/[0.12] pt-3">
                  <div className="flex items-center gap-1.5 eyebrow !text-[10px] text-forest/65">
                    <Globe2 className="h-3.5 w-3.5 text-brand" />
                    {t('Pergantian Biogeografi (βW)', 'Biogeographic Turnover (βW)')}
                  </div>
                  <div className="overflow-hidden rounded-md border border-forest/[0.14] bg-white">
                    <table className="w-full border-collapse text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-forest/[0.1] bg-canvas font-mono text-[9.5px] uppercase text-forest/65">
                          <th className="px-2.5 py-1.5">{t('Pasangan', 'Pair')}</th>
                          <th className="px-2 py-1.5 text-right">βW</th>
                          <th className="px-2 py-1.5 text-right">Jaccard</th>
                          <th className="px-2 py-1.5 text-right">{t('Bersama', 'Shared')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {turnover.matrix.map((row) => (
                          <tr
                            key={row.pair}
                            className="border-b border-forest/[0.08] last:border-0"
                          >
                            <td className="px-2.5 py-1.5 font-semibold text-forest">
                              {row.pair}
                            </td>
                            <td className="px-2 py-1.5 text-right font-mono font-semibold text-brand">
                              {fmtFixed(row.whittaker_beta, 3, lang)}
                            </td>
                            <td className="px-2 py-1.5 text-right font-mono text-forest/75">
                              {row.jaccard_similarity !== undefined
                                ? fmtFixed(row.jaccard_similarity, 3, lang)
                                : '—'}
                            </td>
                            <td className="px-2 py-1.5 text-right font-mono text-forest/75">
                              {row.shared_taxa !== undefined
                                ? fmtInt(row.shared_taxa, lang)
                                : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {turnover.formula_note && (
                    <p className="font-mono text-[10px] text-forest/60">
                      {turnover.formula_note}
                    </p>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </aside>

      {/* Main Full-Bleed Map Viewport */}
      <main className="relative min-w-0 flex-1">
        {!sidebarOpen && (
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="absolute left-3 top-3 z-20 inline-flex items-center gap-1.5 rounded-md border border-forest/[0.16] bg-white/95 px-3 py-2 text-xs font-bold text-forest shadow-sm backdrop-blur-sm hover:border-brand hover:text-brand"
          >
            <PanelLeftOpen className="h-4 w-4 text-brand" />
            {t('Panel Peta', 'Map Panel')}
          </button>
        )}

        <BioMapCanvas
          occurrences={occurrences}
          cells={cells}
          h3Resolution={h3Resolution}
          h3Metric={h3Metric}
          extruded={extruded}
          biogeographyLines={biogeographyLines}
          labs={visibleLabs}
          layers={layers}
          basemap={basemap}
          selectedOccurrence={
            selection?.kind === 'occurrence' ? selection.data : null
          }
          selectedCell={selection?.kind === 'cell' ? selection.data : null}
          selectedLab={selection?.kind === 'lab' ? selection.data : null}
          flyTarget={flyTarget}
          sidebarOpen={sidebarOpen}
          inspectorOpen={selection !== null}
          loading={loading}
          onSelectOccurrence={handleSelectOccurrence}
          onSelectCell={handleSelectCell}
          onSelectLab={handleSelectLab}
          onToggleExtruded={() => setExtruded((v) => !v)}
          onToggleBasemap={() =>
            setBasemap((b) => (b === 'light' ? 'dark' : 'light'))
          }
          onToggleLayer={toggleLayer}
        />

        {/* Floating Bottom Telemetry & Legend Bar */}
        <div
          className={`pointer-events-auto absolute bottom-3 left-3 z-20 flex max-w-[calc(100%-24px)] flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-forest/[0.16] bg-white/95 px-3.5 py-2 shadow-md backdrop-blur-sm transition-all duration-200 ${
            selection ? 'lg:max-w-[calc(100%-396px)]' : 'lg:max-w-[calc(100%-96px)]'
          }`}
        >
          <div className="flex items-center gap-3 font-mono text-[11px] text-forest">
            <span className="rounded bg-forest px-1.5 py-0.5 text-[10px] font-semibold text-jade">
              H3 R{h3Resolution}
            </span>
            <span>
              <strong>{fmtInt(occTotal, lang)}</strong>{' '}
              <span className="text-forest/60">GBIF</span>
            </span>
            <span>
              <strong>{fmtInt(cells.length, lang)}</strong>{' '}
              <span className="text-forest/60">{t('sel', 'cells')}</span>
            </span>
            <span>
              <strong>{fmtInt(visibleLabs.length, lang)}</strong>{' '}
              <span className="text-forest/60">Lab</span>
            </span>
          </div>

          <div className="hidden h-4 w-px bg-forest/[0.14] sm:block" />

          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] font-semibold text-forest/75">
              {h3Metric === 'gap'
                ? t('Celah Sampling', 'Sampling Gap')
                : t('Kepadatan GBIF', 'GBIF Density')}
            </span>
            <div
              className="h-2 w-24 rounded-full"
              style={{
                background:
                  h3Metric === 'gap'
                    ? 'linear-gradient(90deg, #FEF3C7 0%, #F59E0B 35%, #EA580C 70%, #E11D48 100%)'
                    : 'linear-gradient(90deg, #D1FAE5 0%, #10B981 35%, #047857 70%, #042419 100%)',
              }}
            />
          </div>

          <div className="hidden items-center gap-2.5 border-l border-forest/[0.14] pl-3 font-mono text-[10px] text-forest/70 xl:flex">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-0.5 w-3 bg-[#E11D48]" />
              Wallace
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block w-3 border-t-2 border-dashed border-[#D97706]" />
              Weber
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block w-3 border-t-2 border-dashed border-[#0D9488]" />
              Lydekker
            </span>
          </div>

          <div className="hidden md:block">
            <SourcePill label={t('GBIF Indonesia Riil', 'Real GBIF Indonesia')} />
          </div>
        </div>

        {/* Right Context Inspector Drawer (Occurrence / H3 Cell / Genomic Lab) */}
        {selection && (
          <aside
            aria-label={t('Detail Peta', 'Map Inspector')}
            className="fixed inset-y-0 right-0 top-16 z-30 flex w-full max-w-[360px] flex-col border-l border-forest/[0.14] bg-white shadow-xl lg:absolute lg:top-0"
          >
            <div className="flex items-center justify-between border-b border-forest/[0.14] bg-forest px-4 py-3 text-white">
              <div className="min-w-0">
                <div className="eyebrow !text-[10px] text-jade">
                  {selection.kind === 'occurrence'
                    ? t('Catatan Lapangan GBIF', 'GBIF Field Record')
                    : selection.kind === 'cell'
                      ? t('Sel Heksagonal H3', 'H3 Hexagonal Cell')
                      : t('Laboratorium Genom', 'Genomic Laboratory')}
                </div>
                <div className="truncate text-sm font-bold text-white">
                  {selection.kind === 'occurrence' ? (
                    <span className="italic">{selection.data.scientific_name}</span>
                  ) : selection.kind === 'cell' ? (
                    <span className="font-mono">{selection.data.h3_index}</span>
                  ) : (
                    selection.data.short_name
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelection(null)}
                aria-label={t('Tutup panel detail', 'Close inspector')}
                className="rounded p-1.5 text-white/75 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto p-4">
              {/* Occurrence Detail */}
              {selection.kind === 'occurrence' && (
                <>
                  <div className="overflow-hidden rounded-lg border border-forest/[0.12] bg-canvas">
                    <div className="aspect-[4/3] w-full bg-forest/5">
                      {!imgFailed[selection.data.gbif_id] &&
                      (selection.data.primary_photo_url ||
                        selection.data.primary_photo_thumb) ? (
                        <img
                          src={
                            selection.data.primary_photo_url ??
                            selection.data.primary_photo_thumb
                          }
                          alt={selection.data.scientific_name}
                          loading="lazy"
                          onError={() =>
                            setImgFailed((p) => ({
                              ...p,
                              [selection.data.gbif_id]: true,
                            }))
                          }
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-forest/50">
                          {t('Foto tidak tersedia', 'Photo unavailable')}
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-lg font-bold italic text-forest">
                      {selection.data.scientific_name}
                    </h3>
                    <p className="text-sm text-forest/70">
                      {selection.data.common_name_id} · {selection.data.kingdom}
                    </p>
                  </div>

                  <dl className="grid grid-cols-2 gap-2.5 rounded-md border border-forest/[0.12] bg-canvas p-3 text-xs">
                    <div>
                      <dt className="font-mono text-[10px] uppercase text-forest/55">
                        GBIF ID
                      </dt>
                      <dd className="mt-0.5 font-mono font-semibold text-brand">
                        {safeUrl(selection.data.occurrence_url) ? (
                          <a
                            href={safeUrl(selection.data.occurrence_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 hover:underline"
                          >
                            {selection.data.gbif_id}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          selection.data.gbif_id
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase text-forest/55">
                        {t('Tanggal', 'Date')}
                      </dt>
                      <dd className="mt-0.5 font-mono font-semibold text-forest">
                        {fmtDate(selection.data.event_date, lang)}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase text-forest/55">
                        {t('Wilayah', 'Province')}
                      </dt>
                      <dd className="mt-0.5 font-medium text-forest">
                        {selection.data.state_province ?? selection.data.bioregion}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase text-forest/55">
                        {t('Institusi', 'Institution')}
                      </dt>
                      <dd className="mt-0.5 font-mono text-forest">
                        {selection.data.institution_code ?? 'GBIF'}
                      </dd>
                    </div>
                    <div className="col-span-2 border-t border-forest/[0.08] pt-2 font-mono text-[11px] text-forest/75">
                      {selection.data.lat.toFixed(4)}°, {selection.data.lon.toFixed(4)}° ·{' '}
                      <span
                        className="font-semibold"
                        style={{
                          color:
                            BIOREGION_COLOR[selection.data.bioregion] ?? '#047857',
                        }}
                      >
                        {selection.data.bioregion}
                      </span>
                    </div>
                  </dl>

                  <div className="space-y-2">
                    <Link
                      href={`/spesies?id=${encodeURIComponent(selection.data.slug)}`}
                      className="btn-emerald-sm w-full justify-center"
                    >
                      {t('Buka Dossier Spesies', 'Open Species Dossier')}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                    {safeUrl(selection.data.occurrence_url) && (
                      <a
                        href={safeUrl(selection.data.occurrence_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-outline w-full justify-center !text-xs"
                      >
                        {t('Verifikasi di GBIF.org', 'Verify on GBIF.org')}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </>
              )}

              {/* H3 Cell Detail */}
              {selection.kind === 'cell' && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="rounded bg-canvas px-2.5 py-1 font-mono text-xs font-semibold text-forest border border-forest/[0.12]">
                      {selection.data.bioregion}
                    </span>
                    <span
                      className="rounded px-2 py-0.5 font-mono text-xs font-semibold text-white"
                      style={{
                        backgroundColor:
                          GAP_STYLE[selection.data.gap_tier]?.color ?? '#10B981',
                      }}
                    >
                      {t('Celah', 'Gap')}:{' '}
                      {lang === 'en'
                        ? GAP_STYLE[selection.data.gap_tier]?.enLabel
                        : GAP_STYLE[selection.data.gap_tier]?.idLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 rounded-md border border-forest/[0.12] bg-canvas p-3">
                    <div>
                      <div className="font-mono text-[10px] uppercase text-forest/55">
                        {t('Catatan GBIF', 'GBIF Records')}
                      </div>
                      <div className="num-mono text-lg font-semibold text-forest">
                        {fmtInt(selection.data.occurrence_count, lang)}
                      </div>
                    </div>
                    <div>
                      <div className="font-mono text-[10px] uppercase text-forest/55">
                        {t('Skor Celah', 'Gap Score')}
                      </div>
                      <div className="num-mono text-lg font-semibold text-amber-700">
                        {fmtFixed(selection.data.gap_score, 3, lang)}
                      </div>
                    </div>
                    <div>
                      <div className="font-mono text-[10px] uppercase text-forest/55">
                        {t('Kekayaan Spesies', 'Species Count')}
                      </div>
                      <div className="num-mono text-base font-semibold text-forest">
                        {fmtInt(selection.data.species_count, lang)}
                      </div>
                    </div>
                    <div>
                      <div className="font-mono text-[10px] uppercase text-forest/55">
                        {t('Spesies Ber-Barcode', 'Barcoded Species')}
                      </div>
                      <div className="num-mono text-base font-semibold text-brand">
                        {fmtInt(selection.data.barcode_species_count, lang)}
                      </div>
                    </div>
                    <div className="col-span-2 border-t border-forest/[0.08] pt-2 font-mono text-[11px] text-forest/70">
                      {t('Endemik', 'Endemic')}: {fmtInt(selection.data.endemic_count, lang)} ·{' '}
                      {selection.data.center_lat.toFixed(3)}°,{' '}
                      {selection.data.center_lon.toFixed(3)}°
                    </div>
                  </div>
                </>
              )}

              {/* Genomic Lab Detail */}
              {selection.kind === 'lab' && (
                <>
                  <div className="overflow-hidden rounded-lg border border-forest/[0.12] bg-canvas">
                    <div className="aspect-video w-full bg-forest/5">
                      {!imgFailed[selection.data.slug] && selection.data.photo_url ? (
                        <img
                          src={selection.data.photo_url}
                          alt={selection.data.name}
                          loading="lazy"
                          onError={() =>
                            setImgFailed((p) => ({
                              ...p,
                              [selection.data.slug]: true,
                            }))
                          }
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-forest/50">
                          <Building2 className="mr-1.5 h-4 w-4" />
                          {selection.data.short_name}
                        </div>
                      )}
                    </div>
                    <div className="border-t border-forest/[0.08] px-2.5 py-1.5 text-[10px] text-forest/60">
                      {selection.data.photo_attribution} ({selection.data.photo_license})
                    </div>
                  </div>

                  <div>
                    <h3 className="text-base font-bold leading-snug text-forest">
                      {selection.data.name}
                    </h3>
                    <p className="mt-1 flex items-start gap-1.5 text-xs text-forest/75">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
                      <span>{selection.data.address}</span>
                    </p>
                  </div>

                  <p className="rounded-md border border-forest/[0.1] bg-canvas/70 p-2.5 text-xs leading-relaxed text-forest/80">
                    {lang === 'en'
                      ? selection.data.services_en
                      : selection.data.services_id}
                  </p>

                  <div className="flex flex-wrap gap-1">
                    {selection.data.platforms.map((pl) => (
                      <span
                        key={pl}
                        className="rounded border border-forest/[0.14] bg-canvas px-2 py-0.5 font-mono text-[10px] text-forest"
                      >
                        {pl}
                      </span>
                    ))}
                  </div>

                  <div className="space-y-2">
                    {safeUrl(selection.data.service_portal_url) && (
                      <a
                        href={safeUrl(selection.data.service_portal_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-emerald-sm w-full justify-center"
                      >
                        {t('Portal Layanan ELSA / Lab', 'Service Portal')}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      {safeUrl(selection.data.website_url) && (
                        <a
                          href={safeUrl(selection.data.website_url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-outline justify-center !text-xs"
                        >
                          {t('Situs Resmi', 'Website')}
                        </a>
                      )}
                      <Link
                        href="/layanan-genom"
                        className="btn-outline justify-center !text-xs"
                      >
                        {t('Semua Lab', 'All Labs')}
                      </Link>
                    </div>
                  </div>
                </>
              )}
            </div>
          </aside>
        )}
      </main>
    </div>
  );
}

function SwitchRow({
  label,
  count,
  checked,
  onChange,
}: {
  label: string;
  count: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-2 rounded px-1 py-1 hover:bg-white">
      <span className="font-medium text-forest/85">{label}</span>
      <span className="flex items-center gap-2">
        <span className="font-mono text-[10px] text-forest/55">{count}</span>
        <input
          type="checkbox"
          checked={checked}
          onChange={onChange}
          className="h-3.5 w-3.5 accent-brand"
        />
      </span>
    </label>
  );
}
