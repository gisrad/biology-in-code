'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { H3HexagonLayer } from '@deck.gl/geo-layers';
import { GeoJsonLayer, ScatterplotLayer } from '@deck.gl/layers';
import type { PickingInfo } from '@deck.gl/core';
import { Box, Compass, Layers, Moon, RotateCcw, Sun } from 'lucide-react';
import type {
  GeoJsonFeatureCollection,
  GenomicLab,
  H3Cell,
  H3Resolution,
  OccurrencePoint,
} from '@/lib/types';
import { useI18n } from '@/lib/i18n';
import { BIOREGION_COLOR, fmtFixed, fmtInt, GAP_STYLE, isTrue } from '@/lib/format';

export interface MapLayerFlags {
  occurrences: boolean;
  h3: boolean;
  wallace: boolean;
  weber: boolean;
  lydekker: boolean;
  labs: boolean;
}

export interface FlyTarget {
  lat: number;
  lon: number;
  zoom?: number;
  nonce: number;
}

export interface BioMapCanvasProps {
  occurrences: OccurrencePoint[];
  cells: H3Cell[];
  h3Resolution: H3Resolution;
  h3Metric: 'density' | 'gap';
  extruded: boolean;
  biogeographyLines: GeoJsonFeatureCollection | null;
  labs: GenomicLab[];
  layers: MapLayerFlags;
  basemap: 'light' | 'dark';
  selectedOccurrence: OccurrencePoint | null;
  selectedCell: H3Cell | null;
  selectedLab: GenomicLab | null;
  flyTarget: FlyTarget | null;
  sidebarOpen: boolean;
  inspectorOpen: boolean;
  loading?: boolean;
  onSelectOccurrence: (occ: OccurrencePoint) => void;
  onSelectCell: (cell: H3Cell) => void;
  onSelectLab: (lab: GenomicLab) => void;
  onToggleExtruded: () => void;
  onToggleBasemap: () => void;
  onToggleLayer: (k: keyof MapLayerFlags) => void;
}

type HoverPayload =
  | { kind: 'h3'; x: number; y: number; cell: H3Cell }
  | { kind: 'occurrence'; x: number; y: number; occ: OccurrencePoint }
  | { kind: 'lab'; x: number; y: number; lab: GenomicLab }
  | { kind: 'bio'; x: number; y: number; name: string; subtitle: string };

const CARTO_LIGHT =
  'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';
const CARTO_DARK =
  'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

function makeFallbackStyle(mode: 'light' | 'dark'): maplibregl.StyleSpecification {
  const dark = mode === 'dark';
  return {
    version: 8,
    name: dark ? 'BIO Fallback Dark' : 'BIO Fallback Light',
    sources: {
      indonesia: {
        type: 'geojson',
        data: '/data/indonesia-basemap-fallback.geojson',
      },
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': dark ? '#0B1220' : '#EAF3EF' },
      },
      {
        id: 'indonesia-land',
        type: 'fill',
        source: 'indonesia',
        paint: {
          'fill-color': dark ? '#162235' : '#FFFFFF',
          'fill-opacity': 0.96,
        },
      },
      {
        id: 'indonesia-coast',
        type: 'line',
        source: 'indonesia',
        paint: {
          'line-color': dark ? '#34D399' : '#047857',
          'line-opacity': dark ? 0.35 : 0.28,
          'line-width': 1.1,
        },
      },
    ],
  };
}

const NUSANTARA_BOUNDS: [[number, number], [number, number]] = [
  [94.5, -11.2],
  [141.5, 6.2],
];

function getFitPadding() {
  if (typeof window !== 'undefined' && window.innerWidth < 640) {
    return { top: 56, bottom: 86, left: 10, right: 10 };
  }
  return { top: 44, bottom: 76, left: 24, right: 24 };
}

const PULSE_BASE_RADIUS_M: Record<H3Resolution, number> = {
  4: 18000,
  5: 7500,
};

const PULSE_PERIOD_MS = 2600;
const PULSE_FRAME_INTERVAL_MS = 1000 / 24;

// Density emerald ramp: #D1FAE5 -> #10B981 -> #047857 -> #042419
const DENSITY_RAMP: Array<[number, number, number, number]> = [
  [209, 250, 229, 175],
  [16, 185, 129, 200],
  [4, 120, 87, 220],
  [4, 36, 25, 238],
];

// Sampling gap ramp: #FEF3C7 -> #F59E0B -> #EA580C -> #E11D48
const GAP_RAMP: Array<[number, number, number, number]> = [
  [254, 243, 199, 175],
  [245, 158, 11, 205],
  [234, 88, 12, 225],
  [225, 29, 72, 240],
];

function interpolateColor(
  stops: Array<[number, number, number, number]>,
  tRaw: number,
): [number, number, number, number] {
  const t = Math.max(0, Math.min(1, tRaw));
  const scaled = t * (stops.length - 1);
  const idx = Math.min(Math.floor(scaled), stops.length - 2);
  const local = scaled - idx;
  const a = stops[idx];
  const b = stops[idx + 1];
  return [
    Math.round(a[0] + (b[0] - a[0]) * local),
    Math.round(a[1] + (b[1] - a[1]) * local),
    Math.round(a[2] + (b[2] - a[2]) * local),
    Math.round(a[3] + (b[3] - a[3]) * local),
  ];
}

function hexToRgba(hex: string, alpha: number): [number, number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 4;
  const g = parseInt(clean.slice(2, 4), 16) || 120;
  const b = parseInt(clean.slice(4, 6), 16) || 87;
  return [r, g, b, alpha];
}

function toDashedMultiLine(
  coords: number[][],
  dashLenDeg: number,
  gapLenDeg: number,
): number[][][] {
  const segments: number[][][] = [];
  if (!Array.isArray(coords) || coords.length < 2) return segments;

  let draw = true;
  let remaining = dashLenDeg;
  let currentSeg: number[][] = [coords[0]];

  for (let i = 0; i < coords.length - 1; i++) {
    let [x1, y1] = coords[i];
    const [x2, y2] = coords[i + 1];
    let dx = x2 - x1;
    let dy = y2 - y1;
    let segLen = Math.hypot(dx, dy);

    while (segLen > 1e-6) {
      if (segLen >= remaining) {
        const ratio = remaining / segLen;
        const nx = x1 + dx * ratio;
        const ny = y1 + dy * ratio;
        if (draw) {
          currentSeg.push([nx, ny]);
          if (currentSeg.length >= 2) segments.push(currentSeg);
          currentSeg = [];
        }
        draw = !draw;
        remaining = draw ? dashLenDeg : gapLenDeg;
        if (draw) currentSeg = [[nx, ny]];
        x1 = nx;
        y1 = ny;
        dx = x2 - x1;
        dy = y2 - y1;
        segLen = Math.hypot(dx, dy);
      } else {
        if (draw) currentSeg.push([x2, y2]);
        remaining -= segLen;
        segLen = 0;
      }
    }
  }
  if (draw && currentSeg.length >= 2) segments.push(currentSeg);
  return segments;
}

function getLineStyle(lineId: string): {
  color: [number, number, number, number];
  width: number;
  dash: [number, number] | null;
} {
  if (lineId.includes('wallace')) {
    return { color: [225, 29, 72, 235], width: 2.8, dash: null };
  }
  if (lineId.includes('weber')) {
    return { color: [217, 119, 6, 235], width: 2.5, dash: [0.55, 0.32] };
  }
  return { color: [13, 148, 136, 235], width: 2.5, dash: [0.28, 0.24] };
}

export default function BioMapCanvas({
  occurrences,
  cells,
  h3Resolution,
  h3Metric,
  extruded,
  biogeographyLines,
  labs,
  layers,
  basemap,
  selectedOccurrence,
  selectedCell,
  selectedLab,
  flyTarget,
  sidebarOpen,
  inspectorOpen,
  loading = false,
  onSelectOccurrence,
  onSelectCell,
  onSelectLab,
  onToggleExtruded,
  onToggleBasemap,
  onToggleLayer,
}: BioMapCanvasProps) {
  const { lang, t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const fallbackAppliedRef = useRef(false);
  const lastBasemapRef = useRef<'light' | 'dark'>(basemap);

  const [hover, setHover] = useState<HoverPayload | null>(null);
  const [layerMenuOpen, setLayerMenuOpen] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [pulsePhase, setPulsePhase] = useState(0);

  const criticalCells = useMemo(
    () => cells.filter((c) => c.gap_tier === 'Critical'),
    [cells],
  );

  // Throttled ~24 FPS pulse for Critical sampling-gap cells (active only in H3 Gap mode)
  useEffect(() => {
    const active = layers.h3 && h3Metric === 'gap' && criticalCells.length > 0;
    if (!active || typeof window === 'undefined') {
      setPulsePhase(0);
      return;
    }

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) {
      setPulsePhase(0.22);
      return;
    }

    let rafId: number | null = null;
    let startTime = performance.now();
    let lastEmit = 0;

    const tick = (now: number) => {
      if (document.hidden || mq.matches) {
        rafId = null;
        return;
      }
      if (now - lastEmit >= PULSE_FRAME_INTERVAL_MS) {
        lastEmit = now;
        setPulsePhase(((now - startTime) % PULSE_PERIOD_MS) / PULSE_PERIOD_MS);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafId !== null || document.hidden || mq.matches) return;
      startTime = performance.now();
      lastEmit = 0;
      rafId = window.requestAnimationFrame(tick);
    };
    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };
    const onVisibility = () => (document.hidden ? stopLoop() : startLoop());
    const onMotion = (e: MediaQueryListEvent) => {
      if (e.matches) {
        stopLoop();
        setPulsePhase(0.22);
      } else {
        startLoop();
      }
    };

    startLoop();
    document.addEventListener('visibilitychange', onVisibility);
    mq.addEventListener('change', onMotion);
    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibility);
      mq.removeEventListener('change', onMotion);
    };
  }, [layers.h3, h3Metric, criticalCells.length]);

  // Preprocess Wallace / Weber / Lydekker GeoJSON lines
  const lineFeatures = useMemo(() => {
    const raw = biogeographyLines?.features ?? [];
    const out: GeoJsonFeatureCollection['features'] = [];

    for (const f of raw) {
      const props = (f.properties ?? {}) as Record<string, unknown>;
      const fType = String(props.feature_type ?? 'line');
      if (fType === 'realm') continue;

      const rawId = String(
        (f as { id?: unknown }).id ?? props.id ?? props.name ?? '',
      ).toLowerCase();

      const enabled =
        (rawId.includes('wallace') && layers.wallace) ||
        (rawId.includes('weber') && layers.weber) ||
        (rawId.includes('lydekker') && layers.lydekker);

      if (!enabled) continue;

      const style = getLineStyle(rawId);
      if (style.dash && f.geometry?.type === 'LineString') {
        const dashed = toDashedMultiLine(
          f.geometry.coordinates as number[][],
          style.dash[0],
          style.dash[1],
        );
        out.push({
          type: 'Feature',
          geometry: { type: 'MultiLineString', coordinates: dashed },
          properties: { ...props, _lineKey: rawId },
        });
      } else {
        out.push({
          ...f,
          properties: { ...props, _lineKey: rawId },
        });
      }
    }
    return out;
  }, [biogeographyLines, layers.wallace, layers.weber, layers.lydekker]);

  // Initialize MapLibre GL + MapboxOverlay once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const padding = getFitPadding();
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: basemap === 'dark' ? CARTO_DARK : CARTO_LIGHT,
      bounds: NUSANTARA_BOUNDS,
      fitBoundsOptions: { padding },
      minZoom: 1.8,
      maxZoom: 15,
      pitch: 0,
      bearing: 0,
      attributionControl: false,
    });

    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      'bottom-right',
    );
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }),
      'bottom-right',
    );

    const overlay = new MapboxOverlay({ interleaved: false, layers: [] });

    let readyMarked = false;
    const markReady = () => {
      if (readyMarked) return;
      readyMarked = true;
      setMapReady(true);
    };

    map.once('load', () => {
      markReady();
      map.fitBounds(NUSANTARA_BOUNDS, { padding: getFitPadding(), duration: 0 });
    });
    map.once('render', markReady);
    map.once('styledata', markReady);
    const timer = setTimeout(markReady, 2200);

    map.on('error', () => {
      if (!fallbackAppliedRef.current) {
        fallbackAppliedRef.current = true;
        map.setStyle(makeFallbackStyle(lastBasemapRef.current));
      }
      markReady();
    });

    map.addControl(overlay as unknown as maplibregl.IControl);
    mapRef.current = map;
    overlayRef.current = overlay;

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(containerRef.current);

    return () => {
      clearTimeout(timer);
      ro.disconnect();
      overlayRef.current = null;
      mapRef.current = null;
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap cleanly between CARTO Positron & Dark Matter
  useEffect(() => {
    const map = mapRef.current;
    if (!map || lastBasemapRef.current === basemap) return;
    lastBasemapRef.current = basemap;
    fallbackAppliedRef.current = false;
    map.setStyle(basemap === 'dark' ? CARTO_DARK : CARTO_LIGHT);
  }, [basemap]);

  // Resize map cleanly after drawer toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = setTimeout(() => map.resize(), 220);
    return () => clearTimeout(t);
  }, [sidebarOpen, inspectorOpen]);

  // Smooth pitch transition on 2D/3D toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      pitch: extruded ? 45 : 0,
      bearing: extruded ? -8 : 0,
      duration: 600,
    });
  }, [extruded]);

  // Smooth flyTo camera transitions
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyTarget) return;
    map.flyTo({
      center: [flyTarget.lon, flyTarget.lat],
      zoom: flyTarget.zoom ?? 6.8,
      duration: 1000,
      essential: true,
    });
  }, [flyTarget]);

  // Update deck.gl overlay layers
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;

    const maxCellOcc = Math.max(...cells.map((c) => c.occurrence_count), 1);
    const activeLayers = [];

    // 1. H3 Hexagon Layer (100% real GBIF occurrences)
    if (layers.h3 && cells.length > 0) {
      activeLayers.push(
        new H3HexagonLayer<H3Cell>({
          id: 'h3-gbif-grid',
          data: cells,
          pickable: true,
          wireframe: false,
          filled: true,
          stroked: true,
          extruded,
          coverage: 0.92,
          highPrecision: false,
          elevationScale: 1,
          getHexagon: (d) => d.h3_index,
          getFillColor: (d) => {
            if (h3Metric === 'gap') {
              return interpolateColor(GAP_RAMP, d.gap_score);
            }
            const norm = Math.log1p(d.occurrence_count) / Math.log1p(maxCellOcc);
            return interpolateColor(DENSITY_RAMP, norm);
          },
          getLineColor: (d) => {
            if (selectedCell && d.h3_index === selectedCell.h3_index) {
              return basemap === 'dark' ? [52, 211, 153, 255] : [4, 36, 25, 255];
            }
            return h3Metric === 'gap'
              ? [255, 255, 255, 165]
              : basemap === 'dark'
                ? [52, 211, 153, 95]
                : [4, 36, 25, 90];
          },
          lineWidthMinPixels: 0.75,
          getLineWidth: (d) =>
            selectedCell && d.h3_index === selectedCell.h3_index ? 2.5 : 1,
          getElevation: (d) => {
            if (!extruded) return 0;
            if (h3Metric === 'gap') {
              return Math.max(8000, d.gap_score * 165000);
            }
            const norm = Math.log1p(d.occurrence_count) / Math.log1p(maxCellOcc);
            return Math.max(6000, norm * 145000);
          },
          updateTriggers: {
            getFillColor: [h3Metric, maxCellOcc],
            getElevation: [extruded, h3Metric, maxCellOcc],
            getLineColor: [selectedCell?.h3_index, h3Metric, basemap],
            getLineWidth: [selectedCell?.h3_index],
          },
          onHover: (info: PickingInfo<H3Cell>) => {
            if (info.object) {
              setHover({ kind: 'h3', x: info.x, y: info.y, cell: info.object });
            } else {
              setHover((prev) => (prev?.kind === 'h3' ? null : prev));
            }
          },
          onClick: (info: PickingInfo<H3Cell>) => {
            if (info.object) {
              onSelectCell(info.object);
            }
          },
        }),
      );

      // 1b. Critical sampling-gap pulse rings (only when gap metric active)
      if (h3Metric === 'gap' && criticalCells.length > 0) {
        const baseRadius = PULSE_BASE_RADIUS_M[h3Resolution] ?? 18000;
        const eased = 1 - Math.pow(1 - pulsePhase, 2);
        const pulseRadius = baseRadius * (1 + eased * 1.1);
        const pulseAlpha = Math.max(0, Math.round(185 * (1 - pulsePhase)));

        activeLayers.push(
          new ScatterplotLayer<H3Cell>({
            id: 'h3-critical-gap-pulse',
            data: criticalCells,
            filled: false,
            stroked: true,
            pickable: false,
            radiusUnits: 'meters',
            lineWidthUnits: 'pixels',
            lineWidthMinPixels: 1.5,
            getPosition: (d) => [d.center_lon, d.center_lat],
            getRadius: () => pulseRadius,
            getLineWidth: () => 2.2 - pulsePhase * 0.7,
            getLineColor: (d) =>
              d.gap_score >= 0.82
                ? [225, 29, 72, pulseAlpha]
                : [245, 158, 11, pulseAlpha],
            updateTriggers: {
              getRadius: [pulseRadius],
              getLineWidth: [pulsePhase],
              getLineColor: [pulseAlpha],
            },
          }),
        );
      }
    }

    // 2. Biogeography Lines (Wallace / Weber / Lydekker)
    if (lineFeatures.length > 0) {
      activeLayers.push(
        new GeoJsonLayer({
          id: 'biogeography-lines',
          data: { type: 'FeatureCollection', features: lineFeatures },
          stroked: true,
          filled: false,
          pickable: true,
          lineWidthUnits: 'pixels',
          lineCapRounded: true,
          lineJointRounded: true,
          getLineColor: (f) => {
            const key = String(
              ((f.properties ?? {}) as Record<string, unknown>)._lineKey ?? '',
            );
            return getLineStyle(key).color;
          },
          getLineWidth: (f) => {
            const key = String(
              ((f.properties ?? {}) as Record<string, unknown>)._lineKey ?? '',
            );
            return getLineStyle(key).width;
          },
          onHover: (info) => {
            if (info.object) {
              const p = ((info.object as { properties?: Record<string, unknown> })
                .properties ?? {}) as Record<string, unknown>;
              setHover({
                kind: 'bio',
                x: info.x,
                y: info.y,
                name: String(p.name ?? 'Garis Biogeografi'),
                subtitle: String(
                  p.description ?? p.year ?? 'Batas Faunal Nusantara',
                ),
              });
            } else {
              setHover((prev) => (prev?.kind === 'bio' ? null : prev));
            }
          },
        }),
      );
    }

    // 3. Real GBIF Occurrence Points
    if (layers.occurrences && occurrences.length > 0) {
      activeLayers.push(
        new ScatterplotLayer<OccurrencePoint>({
          id: 'gbif-occurrences',
          data: occurrences,
          pickable: true,
          stroked: true,
          filled: true,
          radiusUnits: 'pixels',
          radiusMinPixels: 4.5,
          radiusMaxPixels: 10,
          lineWidthUnits: 'pixels',
          getPosition: (d) => [d.lon, d.lat],
          getRadius: (d) =>
            selectedOccurrence?.gbif_id === d.gbif_id ? 8.5 : 5,
          getFillColor: (d) => {
            const color = BIOREGION_COLOR[d.bioregion] ?? '#047857';
            return hexToRgba(color, selectedOccurrence?.gbif_id === d.gbif_id ? 255 : 220);
          },
          getLineColor: (d) =>
            selectedOccurrence?.gbif_id === d.gbif_id
              ? [11, 18, 32, 255]
              : [255, 255, 255, 235],
          getLineWidth: (d) =>
            selectedOccurrence?.gbif_id === d.gbif_id ? 2.5 : 1.25,
          updateTriggers: {
            getRadius: [selectedOccurrence?.gbif_id],
            getFillColor: [selectedOccurrence?.gbif_id],
            getLineColor: [selectedOccurrence?.gbif_id],
            getLineWidth: [selectedOccurrence?.gbif_id],
          },
          onHover: (info: PickingInfo<OccurrencePoint>) => {
            if (info.object) {
              setHover({
                kind: 'occurrence',
                x: info.x,
                y: info.y,
                occ: info.object,
              });
            } else {
              setHover((prev) => (prev?.kind === 'occurrence' ? null : prev));
            }
          },
          onClick: (info: PickingInfo<OccurrencePoint>) => {
            if (info.object) {
              onSelectOccurrence(info.object);
            }
          },
        }),
      );
    }

    // 4. Genomic Sequencing Labs Layer (BRIN & ASEAN)
    if (layers.labs && labs.length > 0) {
      activeLayers.push(
        new ScatterplotLayer<GenomicLab>({
          id: 'genomic-lab-pins',
          data: labs,
          pickable: true,
          stroked: true,
          filled: true,
          radiusUnits: 'pixels',
          radiusMinPixels: 7,
          radiusMaxPixels: 14,
          lineWidthUnits: 'pixels',
          getPosition: (d) => [d.lon, d.lat],
          getRadius: (d) =>
            selectedLab?.slug === d.slug
              ? 12
              : isTrue(d.is_featured)
                ? 10.5
                : 8,
          getFillColor: (d) =>
            isTrue(d.is_featured)
              ? [16, 185, 129, 250]
              : [11, 18, 32, 240],
          getLineColor: (d) =>
            selectedLab?.slug === d.slug
              ? [245, 158, 11, 255]
              : [255, 255, 255, 250],
          getLineWidth: (d) => (selectedLab?.slug === d.slug ? 3 : 2),
          updateTriggers: {
            getRadius: [selectedLab?.slug],
            getLineColor: [selectedLab?.slug],
            getLineWidth: [selectedLab?.slug],
          },
          onHover: (info: PickingInfo<GenomicLab>) => {
            if (info.object) {
              setHover({ kind: 'lab', x: info.x, y: info.y, lab: info.object });
            } else {
              setHover((prev) => (prev?.kind === 'lab' ? null : prev));
            }
          },
          onClick: (info: PickingInfo<GenomicLab>) => {
            if (info.object) {
              onSelectLab(info.object);
            }
          },
        }),
      );
    }

    overlay.setProps({ layers: activeLayers });
  }, [
    cells,
    criticalCells,
    occurrences,
    labs,
    layers,
    h3Metric,
    h3Resolution,
    pulsePhase,
    extruded,
    basemap,
    lineFeatures,
    selectedCell,
    selectedOccurrence,
    selectedLab,
    onSelectCell,
    onSelectOccurrence,
    onSelectLab,
  ]);

  const handleResetView = () => {
    const map = mapRef.current;
    if (!map) return;
    map.fitBounds(NUSANTARA_BOUNDS, {
      padding: getFitPadding(),
      pitch: extruded ? 45 : 0,
      bearing: extruded ? -8 : 0,
      duration: 900,
    });
  };

  return (
    <div
      className={`relative h-full w-full overflow-hidden ${
        basemap === 'dark' ? 'bg-[#0B1220]' : 'bg-[#EAF3EF]'
      }`}
    >
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-right Map Controls */}
      <div
        className={`pointer-events-auto absolute top-3 z-20 flex flex-col items-end gap-2 transition-all duration-200 ${
          inspectorOpen ? 'right-3 lg:right-[376px]' : 'right-3'
        }`}
      >
        <div className="flex items-center gap-1 rounded-md border border-forest/[0.16] bg-white/95 p-1 shadow-sm backdrop-blur-sm">
          <button
            type="button"
            onClick={onToggleBasemap}
            title={t('Ubah gaya peta terang / gelap', 'Toggle light / dark basemap')}
            className="inline-flex items-center gap-1 rounded px-2 py-1.5 text-xs font-semibold text-forest/80 transition-colors hover:bg-canvas hover:text-forest"
          >
            {basemap === 'dark' ? (
              <Sun className="h-3.5 w-3.5 text-amber-500" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-forest/70" />
            )}
          </button>

          <div className="h-4 w-px bg-forest/[0.14]" />

          <button
            type="button"
            onClick={onToggleExtruded}
            title={t('Beralih tampilan H3 2D / 3D', 'Toggle H3 2D / 3D view')}
            className={`inline-flex items-center gap-1 rounded px-2.5 py-1.5 font-mono text-[11px] font-semibold transition-colors ${
              extruded
                ? 'bg-forest text-jade'
                : 'text-forest hover:bg-canvas'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            {extruded ? '3D' : '2D'}
          </button>

          <div className="h-4 w-px bg-forest/[0.14]" />

          <button
            type="button"
            onClick={() => setLayerMenuOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              layerMenuOpen
                ? 'bg-brand text-white'
                : 'text-forest hover:bg-canvas'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            {t('Lapisan', 'Layers')}
          </button>

          <div className="h-4 w-px bg-forest/[0.14]" />

          <button
            type="button"
            onClick={handleResetView}
            title={t('Atur ulang kamera ke Nusantara', 'Reset view to Indonesia')}
            className="inline-flex items-center gap-1 rounded px-2 py-1.5 text-xs font-medium text-forest/80 transition-colors hover:bg-canvas hover:text-forest"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Nusantara</span>
          </button>
        </div>

        {/* Quick Layer Popover */}
        {layerMenuOpen && (
          <div className="w-64 rounded-md border border-forest/[0.16] bg-white/95 p-3 shadow-md backdrop-blur-sm">
            <div className="mb-2 flex items-center justify-between border-b border-forest/[0.1] pb-1.5">
              <span className="eyebrow !text-[10px] text-forest/70">
                {t('Lapisan Peta', 'Map Layers')}
              </span>
              <Compass className="h-3.5 w-3.5 text-brand" />
            </div>
            <div className="space-y-1.5 text-xs">
              <LayerToggle
                label={t('Titik GBIF Riil', 'Real GBIF Occurrences')}
                checked={layers.occurrences}
                swatch="#047857"
                onToggle={() => onToggleLayer('occurrences')}
              />
              <LayerToggle
                label={t('Grid H3 Kepadatan & Celah', 'H3 Density & Sampling Gap')}
                checked={layers.h3}
                swatch={h3Metric === 'gap' ? '#EA580C' : '#10B981'}
                onToggle={() => onToggleLayer('h3')}
              />
              <LayerToggle
                label={t('Pin Lab Genom (BRIN & ASEAN)', 'Genomic Labs (BRIN & ASEAN)')}
                checked={layers.labs}
                swatch="#0B1220"
                onToggle={() => onToggleLayer('labs')}
              />
              <div className="my-1.5 border-t border-forest/[0.08]" />
              <LayerToggle
                label={t('Garis Wallace', 'Wallace Line')}
                checked={layers.wallace}
                swatch="#E11D48"
                onToggle={() => onToggleLayer('wallace')}
              />
              <LayerToggle
                label={t('Garis Weber', 'Weber Line')}
                checked={layers.weber}
                swatch="#D97706"
                dashed
                onToggle={() => onToggleLayer('weber')}
              />
              <LayerToggle
                label={t('Garis Lydekker', 'Lydekker Line')}
                checked={layers.lydekker}
                swatch="#0D9488"
                dashed
                onToggle={() => onToggleLayer('lydekker')}
              />
            </div>
          </div>
        )}
      </div>

      {/* Loading Status Pill */}
      {(loading || !mapReady) && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full border border-forest/[0.16] bg-forest/92 px-3 py-1 font-mono text-[11px] text-jade shadow-sm">
          {mapReady
            ? t('Memuat data spasial GBIF…', 'Loading GBIF spatial layers…')
            : t('Menyiapkan kanvas peta…', 'Preparing map canvas…')}
        </div>
      )}

      {/* Floating Hover Tooltip */}
      {hover && (
        <div
          className="pointer-events-none absolute z-30 w-64 rounded-md border border-jade/30 bg-forest/96 p-2.5 text-white shadow-lg backdrop-blur-sm"
          style={{
            left: Math.min(
              hover.x + 14,
              (containerRef.current?.clientWidth ?? 800) - 274,
            ),
            top: Math.max(
              12,
              Math.min(
                hover.y + 14,
                (containerRef.current?.clientHeight ?? 600) - 180,
              ),
            ),
          }}
        >
          {hover.kind === 'h3' && (
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-white">
                    {hover.cell.bioregion}
                  </div>
                  <div className="font-mono text-[10px] text-jade">
                    H3 R{hover.cell.resolution ?? h3Resolution} · {hover.cell.h3_index}
                  </div>
                </div>
                <span
                  className="rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                  style={{
                    backgroundColor: `${GAP_STYLE[hover.cell.gap_tier]?.color ?? '#10B981'}2A`,
                    color: GAP_STYLE[hover.cell.gap_tier]?.color ?? '#34D399',
                  }}
                >
                  {lang === 'en'
                    ? GAP_STYLE[hover.cell.gap_tier]?.enLabel
                    : GAP_STYLE[hover.cell.gap_tier]?.idLabel}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-white/12 pt-1.5 font-mono text-[10px]">
                <div className="flex justify-between">
                  <span className="text-white/60">GBIF</span>
                  <span>{fmtInt(hover.cell.occurrence_count, lang)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/60">{t('Spesies', 'Species')}</span>
                  <span>{fmtInt(hover.cell.species_count, lang)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/60">Barcode</span>
                  <span>{fmtInt(hover.cell.barcode_species_count, lang)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/60">{t('Celah', 'Gap')}</span>
                  <span className="font-semibold text-amber-300">
                    {fmtFixed(hover.cell.gap_score, 3, lang)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {hover.kind === 'occurrence' && (
            <div className="space-y-1">
              <div className="text-xs font-semibold italic text-jade">
                {hover.occ.scientific_name}
              </div>
              <div className="text-[11px] text-white/80">
                {hover.occ.common_name_id}
              </div>
              <div className="grid grid-cols-2 gap-1 border-t border-white/12 pt-1.5 font-mono text-[10px] text-white/75">
                <span className="truncate">
                  {hover.occ.state_province ?? hover.occ.bioregion}
                </span>
                <span className="text-right">
                  {hover.occ.event_date?.slice(0, 10) ?? '—'}
                </span>
                <span className="col-span-2 text-jade/90">
                  GBIF #{hover.occ.gbif_id} · {t('Klik untuk detail', 'Click for details')}
                </span>
              </div>
            </div>
          )}

          {hover.kind === 'lab' && (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] text-jade">
                  {hover.lab.region} · {hover.lab.city}
                </span>
                {isTrue(hover.lab.is_featured) && (
                  <span className="rounded bg-brand px-1.5 py-0.5 font-mono text-[9px] text-white">
                    ELSA BRIN
                  </span>
                )}
              </div>
              <div className="text-xs font-semibold text-white">
                {hover.lab.short_name}
              </div>
              <div className="text-[10.5px] text-white/75">
                {hover.lab.platforms.slice(0, 3).join(' · ')}
              </div>
            </div>
          )}

          {hover.kind === 'bio' && (
            <div className="space-y-1">
              <div className="text-xs font-semibold text-jade">{hover.name}</div>
              <div className="text-[11px] leading-snug text-white/80">
                {hover.subtitle}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function LayerToggle({
  label,
  checked,
  swatch,
  dashed = false,
  onToggle,
}: {
  label: string;
  checked: boolean;
  swatch: string;
  dashed?: boolean;
  onToggle: () => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-2 rounded px-1 py-1 hover:bg-canvas">
      <span className="flex items-center gap-2 text-forest/85">
        {dashed ? (
          <span
            className="inline-block w-3.5 border-t-2 border-dashed"
            style={{ borderColor: swatch }}
          />
        ) : (
          <span
            className="inline-block h-2.5 w-3.5 rounded-[2px]"
            style={{ backgroundColor: swatch }}
          />
        )}
        <span>{label}</span>
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        className="h-3.5 w-3.5 accent-brand"
      />
    </label>
  );
}
