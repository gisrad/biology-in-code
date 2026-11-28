'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Search,
  Dna,
  Radar,
  FlaskConical,
  Link2,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import Navbar from '@/components/ui/Navbar';
import { ProvenancePill } from '@/components/ui/Badges';
import { DualSearchPanel } from '@/components/panels/DualSearchPanel';
import { DarkSpotPanel } from '@/components/panels/DarkSpotPanel';
import { EdnaProfilerPanel } from '@/components/panels/EdnaProfilerPanel';
import { CouplingPanel } from '@/components/panels/CouplingPanel';
import { TaxonInspectorDrawer } from '@/components/panels/TaxonInspectorDrawer';
import { api } from '@/lib/api';
import { useBioStore } from '@/store/useBioStore';
import { fmtInt } from '@/lib/format';
import type {
  BiogeographyResponse,
  ExplorerMode,
  GeoJsonFeatureCollection,
  H3GridResponse,
  TaxonDetailResponse,
} from '@/lib/types';

const BioMapCanvas = dynamic(() => import('@/components/map/BioMapCanvas'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#EAF3EF]">
      <div className="rounded-md border border-[rgba(4,36,25,0.14)] bg-white px-4 py-2.5 font-mono text-xs text-[#047857] shadow-xs">
        Memuat kanvas geospasial MapLibre + deck.gl…
      </div>
    </div>
  ),
});

const VALID_MODES: ExplorerMode[] = ['search', 'fasta', 'darkspot', 'edna', 'coupling'];

const MODE_TABS: Array<{
  id: ExplorerMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'search', label: 'Takson', icon: Search },
  { id: 'fasta', label: 'FASTA', icon: Dna },
  { id: 'darkspot', label: 'Dark-Spot', icon: Radar },
  { id: 'edna', label: 'eDNA', icon: FlaskConical },
  { id: 'coupling', label: 'Coupling', icon: Link2 },
];

function computeGeoJsonCenter(
  fc: GeoJsonFeatureCollection | null,
): { lat: number; lon: number } | null {
  if (!fc?.features?.length) return null;
  let sumLat = 0;
  let sumLon = 0;
  let count = 0;
  for (const f of fc.features) {
    if (f.geometry?.type !== 'Point') continue;
    const coords = f.geometry.coordinates as number[];
    if (Array.isArray(coords) && coords.length >= 2) {
      sumLon += Number(coords[0]);
      sumLat += Number(coords[1]);
      count += 1;
    }
  }
  if (count === 0) return null;
  return { lat: sumLat / count, lon: sumLon / count };
}

function ExplorerWorkbenchInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const mode = useBioStore((s) => s.mode);
  const selectedTaxonId = useBioStore((s) => s.selectedTaxonId);
  const filters = useBioStore((s) => s.filters);
  const h3Resolution = useBioStore((s) => s.h3Resolution);
  const darkspotOn = useBioStore((s) => s.darkspotOn);
  const sidebarOpen = useBioStore((s) => s.sidebarOpen);
  const inspectorOpen = useBioStore((s) => s.inspectorOpen);
  const sequenceResult = useBioStore((s) => s.sequenceResult);

  const setMode = useBioStore((s) => s.setMode);
  const selectTaxon = useBioStore((s) => s.selectTaxon);
  const setSidebarOpen = useBioStore((s) => s.setSidebarOpen);
  const setInspectorOpen = useBioStore((s) => s.setInspectorOpen);
  const flyTo = useBioStore((s) => s.flyTo);

  const [h3Data, setH3Data] = useState<H3GridResponse | null>(null);
  const [h3Loading, setH3Loading] = useState(false);
  const [biogeography, setBiogeography] = useState<BiogeographyResponse | null>(null);

  const [taxonDetail, setTaxonDetail] = useState<TaxonDetailResponse | null>(null);
  const [taxonLoading, setTaxonLoading] = useState(false);
  const [taxonError, setTaxonError] = useState<string | null>(null);

  const urlSyncedOnceRef = useRef(false);
  const lastAppliedParamsRef = useRef<string>('');

  // Collapse sidebar initially on narrow viewports so map is immediately usable on mobile
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  }, [setSidebarOpen]);

  // 1. Inbound sync: URL query params (?mode=, ?taxon=) -> Zustand store
  useEffect(() => {
    const rawParams = searchParams.toString();
    if (rawParams === lastAppliedParamsRef.current && urlSyncedOnceRef.current) {
      return;
    }
    lastAppliedParamsRef.current = rawParams;
    urlSyncedOnceRef.current = true;

    const urlMode = searchParams.get('mode') as ExplorerMode | null;
    if (urlMode && VALID_MODES.includes(urlMode) && urlMode !== useBioStore.getState().mode) {
      setMode(urlMode);
    }

    const urlTaxon = searchParams.get('taxon');
    if (urlTaxon && urlTaxon !== useBioStore.getState().selectedTaxonId) {
      selectTaxon(urlTaxon);
    }
  }, [searchParams, setMode, selectTaxon]);

  // 2. Outbound sync: Zustand store (mode, selectedTaxonId) -> URL query params
  useEffect(() => {
    if (!urlSyncedOnceRef.current) return;
    const next = new URLSearchParams();
    if (mode !== 'search') next.set('mode', mode);
    if (selectedTaxonId) next.set('taxon', selectedTaxonId);
    const qs = next.toString();
    if (qs !== lastAppliedParamsRef.current) {
      lastAppliedParamsRef.current = qs;
      router.replace(qs ? `/explorer?${qs}` : '/explorer', { scroll: false });
    }
  }, [mode, selectedTaxonId, router]);

  // 3. Load biogeography boundaries & beta-diversity once
  useEffect(() => {
    const controller = new AbortController();
    api
      .biogeography(controller.signal)
      .then((res) => setBiogeography(res))
      .catch(() => {
        /* ignore abort/offline */
      });
    return () => controller.abort();
  }, []);

  // 4. Load H3 grid reactively based on resolution, darkspot mode, selected taxon & filters
  useEffect(() => {
    const controller = new AbortController();
    setH3Loading(true);

    api
      .h3Grid(
        {
          res: h3Resolution,
          taxonId: darkspotOn ? undefined : selectedTaxonId ?? undefined,
          realm: filters.realm || undefined,
          iucn: darkspotOn ? undefined : filters.iucn || undefined,
          minElev: darkspotOn ? undefined : filters.minElev,
          maxElev: darkspotOn ? undefined : filters.maxElev,
          yearFrom: darkspotOn ? undefined : filters.yearFrom,
          yearTo: darkspotOn ? undefined : filters.yearTo,
        },
        controller.signal,
      )
      .then((res) => setH3Data(res))
      .catch(() => {
        /* ignore abort */
      })
      .finally(() => {
        if (!controller.signal.aborted) setH3Loading(false);
      });

    return () => controller.abort();
  }, [
    h3Resolution,
    darkspotOn,
    selectedTaxonId,
    filters.realm,
    filters.iucn,
    filters.minElev,
    filters.maxElev,
    filters.yearFrom,
    filters.yearTo,
  ]);

  // 5. Load selected taxon detail & fly camera to its occurrence centroid
  useEffect(() => {
    if (!selectedTaxonId) {
      setTaxonDetail(null);
      setTaxonError(null);
      return;
    }

    const controller = new AbortController();
    setTaxonLoading(true);
    setTaxonError(null);

    api
      .taxon(selectedTaxonId, controller.signal)
      .then((res) => {
        setTaxonDetail(res);
        const center = computeGeoJsonCenter(res.geojson);
        if (center) {
          flyTo(center.lat, center.lon, 5.4);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setTaxonError(
          err instanceof Error ? err.message : 'Gagal memuat detail takson.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setTaxonLoading(false);
      });

    return () => controller.abort();
  }, [selectedTaxonId, flyTo]);

  // Active GeoJSON overlay: selected taxon takes priority; otherwise top FASTA match GeoJSON
  const activeTaxonGeoJson = useMemo<GeoJsonFeatureCollection | null>(() => {
    if (taxonDetail?.geojson) return taxonDetail.geojson;
    if (mode === 'fasta' && sequenceResult?.top_taxon_geojson) {
      return sequenceResult.top_taxon_geojson;
    }
    return null;
  }, [taxonDetail, mode, sequenceResult]);

  const handleCloseInspector = () => {
    setInspectorOpen(false);
  };

  const handleClearSelectedTaxon = () => {
    selectTaxon(null);
    setTaxonDetail(null);
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas">
      <Navbar />

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Mobile backdrop when sidebar drawer is open */}
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 top-16 z-20 bg-[#042419]/35 backdrop-blur-[1px] lg:hidden"
            aria-hidden
          />
        )}

        {/* Collapsible Left Analytical Sidebar (380px desktop, slide-over drawer mobile) */}
        <aside
          aria-label="Panel Analitik BIO Explorer"
          className={`fixed inset-y-0 left-0 top-16 z-30 flex w-[min(380px,92vw)] flex-col border-r border-[rgba(4,36,25,0.14)] bg-white transition-transform duration-200 lg:static lg:top-0 lg:z-10 lg:shrink-0 lg:transition-all ${
            sidebarOpen
              ? 'translate-x-0 lg:w-[380px]'
              : '-translate-x-full lg:w-0 lg:overflow-hidden lg:border-r-0'
          }`}
        >
          {/* Sidebar Header + Mode Tabs */}
          <div className="border-b border-[rgba(4,36,25,0.14)] bg-white px-3 pt-2.5 pb-2">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                <span className="eyebrow text-[10.5px] font-semibold text-[#042419]">
                  Workbench Nusantara
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                title="Sembunyikan panel kiri"
                aria-label="Sembunyikan panel kiri"
                className="rounded p-1 text-[#042419]/60 transition-colors hover:bg-[#F6FAF8] hover:text-[#042419]"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1">
              {MODE_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMode(tab.id)}
                    className={`flex flex-col items-center gap-0.5 rounded-[5px] px-1 py-1.5 text-[10px] font-bold transition-colors ${
                      active
                        ? 'bg-[#047857] text-white'
                        : 'bg-[#F6FAF8] text-[#042419]/75 hover:bg-[#ECFDF5] hover:text-[#047857]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Panel Scroll Container */}
          <div className="scrollbar-thin flex-1 overflow-y-auto p-3.5">
            {(mode === 'search' || mode === 'fasta') && (
              <DualSearchPanel
                onProjectTaxon={() => {
                  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                    setSidebarOpen(false);
                  }
                }}
              />
            )}
            {mode === 'darkspot' && <DarkSpotPanel biogeography={biogeography} />}
            {mode === 'edna' && <EdnaProfilerPanel />}
            {mode === 'coupling' && <CouplingPanel />}
          </div>
        </aside>

        {/* Full-Bleed Map Viewport */}
        <main className="relative min-w-0 flex-1">
          {/* Floating Sidebar Open Button when collapsed */}
          {!sidebarOpen && (
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="absolute left-3 top-3 z-20 inline-flex items-center gap-1.5 rounded-md border border-[rgba(4,36,25,0.16)] bg-white/95 px-3 py-2 text-xs font-bold text-[#042419] shadow-sm backdrop-blur-sm transition-colors hover:border-[#047857] hover:text-[#047857]"
            >
              <PanelLeftOpen className="h-4 w-4 text-[#047857]" />
              Panel Analitik
            </button>
          )}

          {/* Active Taxon Filter Chip (quick return to full Nusantara grid) */}
          {selectedTaxonId && taxonDetail && !darkspotOn && (
            <div
              className={`absolute top-3 z-20 flex items-center gap-2 rounded-full border border-[#047857]/30 bg-[#042419]/92 py-1 pl-3 pr-2 text-xs text-white shadow-sm backdrop-blur-sm ${
                sidebarOpen ? 'left-3' : 'left-40'
              }`}
            >
              <button
                type="button"
                onClick={() => setInspectorOpen(true)}
                className="italic font-semibold text-[#34D399] hover:underline"
              >
                {taxonDetail.taxon.scientific_name}
              </button>
              <span className="font-mono text-[10px] text-white/70">
                ({fmtInt(taxonDetail.occurrence_count)})
              </span>
              <button
                type="button"
                onClick={handleClearSelectedTaxon}
                title="Tampilkan kembali seluruh taksa Nusantara"
                aria-label="Hapus filter takson"
                className="rounded-full p-0.5 text-white/70 hover:bg-white/15 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          <BioMapCanvas
            cells={h3Data?.cells ?? []}
            maxObservations={h3Data?.max_observations ?? 1}
            biogeography={biogeography}
            taxonGeoJson={activeTaxonGeoJson}
            selectedTaxonName={taxonDetail?.taxon.scientific_name ?? null}
            loading={h3Loading}
          />

          {/* Floating Bottom Telemetry & Legend Bar */}
          <div
            className={`pointer-events-auto absolute bottom-3 left-3 z-20 flex max-w-[calc(100%-24px)] flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-[rgba(4,36,25,0.16)] bg-white/95 px-3.5 py-2 shadow-md backdrop-blur-sm transition-all duration-200 ${
              inspectorOpen ? 'lg:max-w-[calc(100%-396px)]' : 'lg:max-w-[calc(100%-96px)]'
            }`}
          >
            {/* Telemetry Counts */}
            <div className="flex items-center gap-3 font-mono text-[11px] text-[#042419]">
              <span className="rounded bg-[#042419] px-1.5 py-0.5 text-[10px] font-semibold text-[#34D399]">
                H3 R{h3Data?.resolution ?? h3Resolution}
              </span>
              <span>
                <strong className="font-semibold">
                  {fmtInt(h3Data?.total_cells ?? 0)}
                </strong>{' '}
                <span className="text-[#042419]/60">sel</span>
              </span>
              <span>
                <strong className="font-semibold">
                  {fmtInt(h3Data?.total_observations ?? 0)}
                </strong>{' '}
                <span className="text-[#042419]/60">obs</span>
              </span>
            </div>

            <div className="hidden h-4 w-px bg-[rgba(4,36,25,0.14)] sm:block" />

            {/* Color Ramp Legend */}
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] font-semibold text-[#042419]/75">
                {darkspotOn ? 'Dark-Spot Dᵢ' : 'Kerapatan'}
              </span>
              <span className="font-mono text-[9px] text-[#042419]/55">
                {darkspotOn ? '0,0' : 'Rendah'}
              </span>
              <div
                className="h-2 w-24 rounded-full"
                style={{
                  background: darkspotOn
                    ? 'linear-gradient(90deg, #FEF3C7 0%, #F59E0B 35%, #EA580C 70%, #E11D48 100%)'
                    : 'linear-gradient(90deg, #D1FAE5 0%, #10B981 35%, #047857 70%, #042419 100%)',
                }}
              />
              <span className="font-mono text-[9px] text-[#042419]/55">
                {darkspotOn ? '1,0' : 'Tinggi'}
              </span>
            </div>

            {/* Biogeography Line Legend (desktop) */}
            <div className="hidden items-center gap-2.5 border-l border-[rgba(4,36,25,0.14)] pl-3 font-mono text-[10px] text-[#042419]/70 xl:flex">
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

            {/* Provenance Pill */}
            {h3Data?.provenance && (
              <div className="hidden items-center gap-2 md:flex">
                <ProvenancePill provenance={h3Data.provenance} />
                {darkspotOn && (
                  <span className="rounded-full border border-[#D97706]/30 bg-[#FFFBEB] px-2 py-0.5 font-mono text-[10px] text-[#B45309]">
                    Termasuk sel perbatasan sintetis
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Collapsible Right Taxon Inspector Drawer (360px) */}
          <TaxonInspectorDrawer
            open={inspectorOpen && Boolean(selectedTaxonId)}
            loading={taxonLoading}
            detail={taxonDetail}
            error={taxonError}
            onClose={handleCloseInspector}
          />
        </main>
      </div>
    </div>
  );
}

export default function ExplorerPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh flex-col bg-canvas">
          <Navbar />
          <div className="flex flex-1 items-center justify-center font-mono text-xs text-[#047857]">
            Menyiapkan BIO Explorer Nusantara…
          </div>
        </div>
      }
    >
      <ExplorerWorkbenchInner />
    </Suspense>
  );
}
