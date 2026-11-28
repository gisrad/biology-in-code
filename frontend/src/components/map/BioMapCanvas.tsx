'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { H3HexagonLayer } from '@deck.gl/geo-layers';
import { GeoJsonLayer, ScatterplotLayer } from '@deck.gl/layers';
import type { PickingInfo } from '@deck.gl/core';
import { Compass, Layers, Box, RotateCcw } from 'lucide-react';
import type {
  BiogeographyResponse,
  EdnaStation,
  GeoJsonFeatureCollection,
  H3Cell,
  H3Resolution,
} from '@/lib/types';
import { useBioStore } from '@/store/useBioStore';
import { fmtFixed, fmtInt, REALM_LABEL, TIER_STYLE } from '@/lib/format';

export interface BioMapCanvasProps {
  cells: H3Cell[];
  maxObservations: number;
  biogeography: BiogeographyResponse | null;
  taxonGeoJson: GeoJsonFeatureCollection | null;
  selectedTaxonName?: string | null;
  loading?: boolean;
}

interface OccurrencePoint {
  lon: number;
  lat: number;
  scientific_name: string;
  vernacular_name?: string;
  province?: string;
  island?: string;
  elevation_m?: number;
  year?: number;
  basis_of_record?: string;
}

type HoverPayload =
  | { kind: 'h3'; x: number; y: number; cell: H3Cell }
  | { kind: 'occurrence'; x: number; y: number; point: OccurrencePoint }
  | { kind: 'edna'; x: number; y: number; station: EdnaStation }
  | { kind: 'bio'; x: number; y: number; name: string; subtitle: string };

const POSITRON_STYLE =
  'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

const FALLBACK_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  name: 'BIO Transbulent Botanical Fallback',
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
      paint: { 'background-color': '#EAF3EF' },
    },
    {
      id: 'indonesia-land',
      type: 'fill',
      source: 'indonesia',
      paint: {
        'fill-color': '#FFFFFF',
        'fill-opacity': 0.96,
      },
    },
    {
      id: 'indonesia-coast',
      type: 'line',
      source: 'indonesia',
      paint: {
        'line-color': '#047857',
        'line-opacity': 0.28,
        'line-width': 1.1,
      },
    },
  ],
};

const NUSANTARA_BOUNDS: [[number, number], [number, number]] = [
  [94.5, -11.2],
  [141.5, 6.2],
];

function getFitPadding() {
  if (typeof window !== 'undefined' && window.innerWidth < 640) {
    return { top: 56, bottom: 84, left: 10, right: 10 };
  }
  return { top: 44, bottom: 72, left: 24, right: 24 };
}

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

const PULSE_BASE_RADIUS_M: Record<H3Resolution, number> = {
  4: 18000,
  5: 7500,
  6: 3000,
};

const PULSE_PERIOD_MS = 2600;
const PULSE_FRAME_INTERVAL_MS = 1000 / 24;

// Biodiversity Richness/Density emerald ramp: #D1FAE5 -> #10B981 -> #047857 -> #042419
const EMERALD_RAMP: Array<[number, number, number, number]> = [
  [209, 250, 229, 175],
  [16, 185, 129, 200],
  [4, 120, 87, 220],
  [4, 36, 25, 235],
];

// Dark-Spot Priority Radar ramp: #FEF3C7 -> #F59E0B -> #EA580C -> #E11D48
const DARKSPOT_RAMP: Array<[number, number, number, number]> = [
  [254, 243, 199, 175],
  [245, 158, 11, 205],
  [234, 88, 12, 225],
  [225, 29, 72, 240],
];

// Shannon H' color ramp for eDNA stations
const SHANNON_RAMP: Array<[number, number, number, number]> = [
  [245, 158, 11, 230],
  [16, 185, 129, 235],
  [4, 120, 87, 245],
  [4, 36, 25, 250],
];

/** Subdivide a LineString into dashed MultiLineString segments (zero extra deck.gl extensions). */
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
        if (draw) {
          currentSeg.push([x2, y2]);
        }
        remaining -= segLen;
        segLen = 0;
      }
    }
  }

  if (draw && currentSeg.length >= 2) {
    segments.push(currentSeg);
  }
  return segments;
}

function getLineStyle(lineId: string): {
  color: [number, number, number, number];
  width: number;
  dash: [number, number] | null;
} {
  if (lineId === 'wallace_line') {
    // Solid crimson-rose stroke
    return { color: [225, 29, 72, 235], width: 3, dash: null };
  }
  if (lineId === 'weber_line') {
    // Long-dashed deep amber stroke
    return { color: [217, 119, 6, 235], width: 2.6, dash: [0.55, 0.32] };
  }
  // Lydekker Line: short-dashed deep teal-emerald stroke
  return { color: [13, 148, 136, 235], width: 2.6, dash: [0.28, 0.24] };
}

export default function BioMapCanvas({
  cells,
  maxObservations,
  biogeography,
  taxonGeoJson,
  selectedTaxonName,
  loading = false,
}: BioMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const fallbackAppliedRef = useRef(false);

  const [hover, setHover] = useState<HoverPayload | null>(null);
  const [layerMenuOpen, setLayerMenuOpen] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [pulsePhase, setPulsePhase] = useState(0);

  const darkspotOn = useBioStore((s) => s.darkspotOn);
  const h3Resolution = useBioStore((s) => s.h3Resolution);
  const extruded = useBioStore((s) => s.extruded);
  const layers = useBioStore((s) => s.layers);
  const ednaResult = useBioStore((s) => s.ednaResult);
  const selectedCell = useBioStore((s) => s.selectedCell);
  const selectedStationId = useBioStore((s) => s.selectedStationId);
  const flyTarget = useBioStore((s) => s.flyTarget);
  const sidebarOpen = useBioStore((s) => s.sidebarOpen);
  const inspectorOpen = useBioStore((s) => s.inspectorOpen);
  const setExtruded = useBioStore((s) => s.setExtruded);
  const toggleLayer = useBioStore((s) => s.toggleLayer);
  const selectCell = useBioStore((s) => s.selectCell);
  const selectStation = useBioStore((s) => s.selectStation);
  const flyTo = useBioStore((s) => s.flyTo);

  // Data-driven critical dark-spot cells for radar pulse overlay
  const criticalCells = useMemo(
    () => cells.filter((c) => c.priority_tier === 'Critical'),
    [cells],
  );

  // Throttled ~24 FPS cyclic pulse (0 -> 1, ~2.6s period) for Critical Dark-Spot cells
  useEffect(() => {
    const active = darkspotOn && layers.h3 && criticalCells.length > 0;
    if (!active || typeof window === 'undefined') {
      setPulsePhase(0);
      return;
    }

    const reducedMotionQuery = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    );
    if (reducedMotionQuery.matches) {
      setPulsePhase(0.2);
      return;
    }

    let rafId: number | null = null;
    let startTime = performance.now();
    let lastEmit = 0;

    const tick = (now: number) => {
      if (document.hidden || reducedMotionQuery.matches) {
        rafId = null;
        return;
      }
      if (now - lastEmit >= PULSE_FRAME_INTERVAL_MS) {
        lastEmit = now;
        const nextPhase = ((now - startTime) % PULSE_PERIOD_MS) / PULSE_PERIOD_MS;
        setPulsePhase(nextPhase);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafId !== null || document.hidden || reducedMotionQuery.matches) return;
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

    const handleVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        stopLoop();
        setPulsePhase(0.2);
      } else {
        startLoop();
      }
    };

    startLoop();
    document.addEventListener('visibilitychange', handleVisibility);
    reducedMotionQuery.addEventListener('change', handleMotionChange);

    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', handleVisibility);
      reducedMotionQuery.removeEventListener('change', handleMotionChange);
    };
  }, [darkspotOn, layers.h3, criticalCells.length]);

  // Parse taxon occurrence GeoJSON points
  const occurrencePoints = useMemo<OccurrencePoint[]>(() => {
    if (!taxonGeoJson?.features) return [];
    const pts: OccurrencePoint[] = [];
    for (const f of taxonGeoJson.features) {
      if (f.geometry?.type !== 'Point') continue;
      const coords = f.geometry.coordinates as number[];
      if (!Array.isArray(coords) || coords.length < 2) continue;
      const p = (f.properties ?? {}) as Record<string, unknown>;
      pts.push({
        lon: Number(coords[0]),
        lat: Number(coords[1]),
        scientific_name:
          String(p.scientific_name ?? selectedTaxonName ?? 'Takson Terpilih'),
        vernacular_name: p.vernacular_name ? String(p.vernacular_name) : undefined,
        province: p.province ? String(p.province) : undefined,
        island: p.island ? String(p.island) : undefined,
        elevation_m:
          p.elevation_m !== undefined && p.elevation_m !== null
            ? Number(p.elevation_m)
            : undefined,
        year: p.year !== undefined && p.year !== null ? Number(p.year) : undefined,
        basis_of_record: p.basis_of_record ? String(p.basis_of_record) : undefined,
      });
    }
    return pts;
  }, [taxonGeoJson, selectedTaxonName]);

  // Split biogeography features into realms vs lines (with dashed geometry preprocessing)
  const { realmFeatures, lineFeatures } = useMemo(() => {
    const rawFeatures = biogeography?.geojson?.features ?? [];
    const realms: GeoJsonFeatureCollection['features'] = [];
    const lines: GeoJsonFeatureCollection['features'] = [];

    for (const f of rawFeatures) {
      const props = (f.properties ?? {}) as Record<string, unknown>;
      const fType = String(props.feature_type ?? '');
      const fid = String(
        (f as { id?: unknown }).id ?? props.id ?? props.realm_key ?? '',
      );

      if (fType === 'realm') {
        realms.push({
          ...f,
          properties: { ...props, _id: fid },
        });
      } else if (fType === 'line') {
        const lineKey = fid.toLowerCase();
        const enabled =
          (lineKey.includes('wallace') && layers.wallace) ||
          (lineKey.includes('weber') && layers.weber) ||
          (lineKey.includes('lydekker') && layers.lydekker);

        if (!enabled) continue;

        const style = getLineStyle(lineKey);
        if (style.dash && f.geometry?.type === 'LineString') {
          const dashed = toDashedMultiLine(
            f.geometry.coordinates as number[][],
            style.dash[0],
            style.dash[1],
          );
          lines.push({
            type: 'Feature',
            geometry: {
              type: 'MultiLineString',
              coordinates: dashed,
            },
            properties: { ...props, _lineKey: lineKey },
          });
        } else {
          lines.push({
            ...f,
            properties: { ...props, _lineKey: lineKey },
          });
        }
      }
    }

    return { realmFeatures: realms, lineFeatures: lines };
  }, [biogeography, layers.wallace, layers.weber, layers.lydekker]);

  // Initialize MapLibre GL + MapboxOverlay once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const padding = getFitPadding();
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: POSITRON_STYLE,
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

    const overlay = new MapboxOverlay({
      interleaved: false,
      layers: [],
    });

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
    const readyFallbackTimer = setTimeout(markReady, 2200);

    map.on('error', () => {
      if (!fallbackAppliedRef.current) {
        fallbackAppliedRef.current = true;
        map.setStyle(FALLBACK_STYLE);
      }
      markReady();
    });

    map.addControl(overlay as unknown as maplibregl.IControl);
    mapRef.current = map;
    overlayRef.current = overlay;

    // Resize observer so collapsing sidebar/inspector never leaves blank canvas strips
    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(containerRef.current);

    return () => {
      clearTimeout(readyFallbackTimer);
      ro.disconnect();
      overlayRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  // Ensure MapLibre resizes cleanly after sidebar / inspector collapse transitions
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = setTimeout(() => map.resize(), 220);
    return () => clearTimeout(t);
  }, [sidebarOpen, inspectorOpen]);

  // Animate pitch smoothly on 2D/3D extrusion toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      pitch: extruded ? 45 : 0,
      bearing: extruded ? -8 : 0,
      duration: 650,
    });
  }, [extruded]);

  // Smooth flyTo when flyTarget updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyTarget) return;
    map.flyTo({
      center: [flyTarget.lon, flyTarget.lat],
      zoom: flyTarget.zoom ?? 6.8,
      duration: 1100,
      essential: true,
    });
  }, [flyTarget]);

  // Update deck.gl overlay layers reactively
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;

    const safeMaxObs = Math.max(maxObservations, 1);
    const activeLayers = [];

    // 1. Biogeography Realm Polygons (Sunda / Wallacea / Sahul)
    if (layers.realms && realmFeatures.length > 0) {
      activeLayers.push(
        new GeoJsonLayer({
          id: 'biogeography-realms',
          data: {
            type: 'FeatureCollection',
            features: realmFeatures,
          },
          stroked: true,
          filled: true,
          lineWidthMinPixels: 1.2,
          getFillColor: (f) => {
            const props = (f.properties ?? {}) as Record<string, unknown>;
            const key = String(props.realm_key ?? props._id ?? '').toLowerCase();
            if (key.includes('wallacea')) return [217, 119, 6, 24];
            if (key.includes('sahul')) return [13, 148, 136, 22];
            return [4, 120, 87, 20];
          },
          getLineColor: (f) => {
            const props = (f.properties ?? {}) as Record<string, unknown>;
            const key = String(props.realm_key ?? props._id ?? '').toLowerCase();
            if (key.includes('wallacea')) return [217, 119, 6, 95];
            if (key.includes('sahul')) return [13, 148, 136, 90];
            return [4, 120, 87, 85];
          },
          pickable: false,
        }),
      );
    }

    // 2. H3 Hexagon Layer (Biodiversity Richness vs Dark-Spot Radar)
    if (layers.h3 && cells.length > 0) {
      activeLayers.push(
        new H3HexagonLayer<H3Cell>({
          id: 'h3-biodiversity-grid',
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
            if (darkspotOn) {
              return interpolateColor(DARKSPOT_RAMP, d.darkspot_score);
            }
            const norm =
              Math.log1p(d.observation_count) / Math.log1p(safeMaxObs);
            return interpolateColor(EMERALD_RAMP, norm);
          },
          getLineColor: (d) => {
            if (selectedCell && d.h3_index === selectedCell.h3_index) {
              return [4, 36, 25, 255];
            }
            return darkspotOn ? [255, 255, 255, 165] : [4, 36, 25, 90];
          },
          lineWidthMinPixels: 0.75,
          getLineWidth: (d) =>
            selectedCell && d.h3_index === selectedCell.h3_index ? 2.5 : 1,
          getElevation: (d) => {
            if (!extruded) return 0;
            if (darkspotOn) {
              return Math.max(8000, d.darkspot_score * 165000);
            }
            const norm =
              Math.log1p(d.observation_count) / Math.log1p(safeMaxObs);
            return Math.max(6000, norm * 145000);
          },
          updateTriggers: {
            getFillColor: [darkspotOn, safeMaxObs],
            getElevation: [extruded, darkspotOn, safeMaxObs],
            getLineColor: [selectedCell?.h3_index, darkspotOn],
            getLineWidth: [selectedCell?.h3_index],
          },
          onHover: (info: PickingInfo<H3Cell>) => {
            if (info.object) {
              setHover({
                kind: 'h3',
                x: info.x,
                y: info.y,
                cell: info.object,
              });
            } else {
              setHover((prev) => (prev?.kind === 'h3' ? null : prev));
            }
          },
          onClick: (info: PickingInfo<H3Cell>) => {
            if (info.object) {
              selectCell(info.object);
              flyTo(info.object.center_lat, info.object.center_lon, 6.8);
            }
          },
        }),
      );
    }

    // 2b. Dark-Spot Critical Radar Pulse Rings (active only in Dark-Spot mode)
    if (darkspotOn && layers.h3 && criticalCells.length > 0) {
      const baseRadius = PULSE_BASE_RADIUS_M[h3Resolution] ?? 18000;
      const eased = 1 - Math.pow(1 - pulsePhase, 2);
      const pulseRadius = baseRadius * (1 + eased * 1.1);
      const pulseAlpha = Math.max(0, Math.round(185 * (1 - pulsePhase)));

      activeLayers.push(
        new ScatterplotLayer<H3Cell>({
          id: 'darkspot-critical-pulse',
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
            d.darkspot_score >= 0.82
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

    // 3. Biogeography Lines (Wallace / Weber / Lydekker)
    if (lineFeatures.length > 0) {
      activeLayers.push(
        new GeoJsonLayer({
          id: 'biogeography-lines',
          data: {
            type: 'FeatureCollection',
            features: lineFeatures,
          },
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
                subtitle: String(p.description ?? p.year ?? 'Batas Faunal Nusantara'),
              });
            } else {
              setHover((prev) => (prev?.kind === 'bio' ? null : prev));
            }
          },
        }),
      );
    }

    // 4. Selected Taxon Occurrence Points
    if (layers.occurrences && occurrencePoints.length > 0) {
      activeLayers.push(
        new ScatterplotLayer<OccurrencePoint>({
          id: 'taxon-occurrences',
          data: occurrencePoints,
          pickable: true,
          stroked: true,
          filled: true,
          radiusUnits: 'pixels',
          radiusMinPixels: 4.5,
          radiusMaxPixels: 9,
          lineWidthMinPixels: 1.5,
          getPosition: (d) => [d.lon, d.lat],
          getRadius: 5.5,
          getFillColor: [4, 120, 87, 235],
          getLineColor: [255, 255, 255, 245],
          onHover: (info: PickingInfo<OccurrencePoint>) => {
            if (info.object) {
              setHover({
                kind: 'occurrence',
                x: info.x,
                y: info.y,
                point: info.object,
              });
            } else {
              setHover((prev) => (prev?.kind === 'occurrence' ? null : prev));
            }
          },
        }),
      );
    }

    // 5. eDNA Stations Scatterplot (sized by total_reads, colored by Shannon H')
    if (ednaResult && ednaResult.stations.length > 0) {
      const maxReads = Math.max(
        ...ednaResult.stations.map((s) => s.total_reads),
        1,
      );
      const maxH = Math.max(
        ...ednaResult.stations.map((s) => s.shannon_h),
        2.5,
      );
      activeLayers.push(
        new ScatterplotLayer<EdnaStation>({
          id: 'edna-stations',
          data: ednaResult.stations,
          pickable: true,
          stroked: true,
          filled: true,
          radiusUnits: 'pixels',
          radiusMinPixels: 7,
          radiusMaxPixels: 22,
          lineWidthUnits: 'pixels',
          getPosition: (d) => [d.lon, d.lat],
          getRadius: (d) => 7 + Math.sqrt(d.total_reads / maxReads) * 14,
          getFillColor: (d) =>
            interpolateColor(SHANNON_RAMP, d.shannon_h / maxH),
          getLineColor: (d) =>
            d.station_id === selectedStationId
              ? [225, 29, 72, 255]
              : [255, 255, 255, 250],
          getLineWidth: (d) => (d.station_id === selectedStationId ? 3 : 2),
          updateTriggers: {
            getLineColor: [selectedStationId],
            getLineWidth: [selectedStationId],
          },
          onHover: (info: PickingInfo<EdnaStation>) => {
            if (info.object) {
              setHover({
                kind: 'edna',
                x: info.x,
                y: info.y,
                station: info.object,
              });
            } else {
              setHover((prev) => (prev?.kind === 'edna' ? null : prev));
            }
          },
          onClick: (info: PickingInfo<EdnaStation>) => {
            if (info.object) {
              selectStation(info.object.station_id);
              flyTo(info.object.lat, info.object.lon, 11.5);
            }
          },
        }),
      );
    }

    overlay.setProps({ layers: activeLayers });
  }, [
    cells,
    criticalCells,
    maxObservations,
    darkspotOn,
    h3Resolution,
    pulsePhase,
    extruded,
    layers,
    realmFeatures,
    lineFeatures,
    occurrencePoints,
    ednaResult,
    selectedCell,
    selectedStationId,
    selectCell,
    selectStation,
    flyTo,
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
    <div className="relative h-full w-full overflow-hidden bg-[#EAF3EF]">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-right Map Controls */}
      <div
        className={`pointer-events-auto absolute top-3 z-20 flex flex-col items-end gap-2 transition-all duration-200 ${
          inspectorOpen ? 'right-3 lg:right-[372px]' : 'right-3'
        }`}
      >
        <div className="flex items-center gap-1.5 rounded-md border border-[rgba(4,36,25,0.16)] bg-white/95 p-1 shadow-sm backdrop-blur-sm">
          <button
            type="button"
            onClick={() => setExtruded(!extruded)}
            title="Beralih tampilan 2D / 3D H3"
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 font-mono text-[11px] font-medium transition-colors ${
              extruded
                ? 'bg-[#042419] text-[#34D399]'
                : 'text-[#042419] hover:bg-[#F6FAF8]'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            {extruded ? '3D' : '2D'}
          </button>

          <div className="h-4 w-px bg-[rgba(4,36,25,0.14)]" />

          <button
            type="button"
            onClick={() => setLayerMenuOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              layerMenuOpen
                ? 'bg-[#047857] text-white'
                : 'text-[#042419] hover:bg-[#F6FAF8]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Lapisan
          </button>

          <div className="h-4 w-px bg-[rgba(4,36,25,0.14)]" />

          <button
            type="button"
            onClick={handleResetView}
            title="Atur ulang kamera ke Nusantara"
            className="inline-flex items-center gap-1 rounded px-2 py-1.5 text-xs font-medium text-[#042419]/80 transition-colors hover:bg-[#F6FAF8] hover:text-[#042419]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Nusantara</span>
          </button>
        </div>

        {/* Collapsible Layer Toggles Popover */}
        {layerMenuOpen && (
          <div className="w-60 rounded-md border border-[rgba(4,36,25,0.16)] bg-white/95 p-3 shadow-md backdrop-blur-sm">
            <div className="mb-2 flex items-center justify-between border-b border-[rgba(4,36,25,0.1)] pb-1.5">
              <span className="eyebrow text-[10px] text-[#042419]/70">
                Lapisan Geospasial
              </span>
              <Compass className="h-3.5 w-3.5 text-[#047857]" />
            </div>

            <div className="space-y-1.5 text-xs">
              <LayerToggleRow
                label="Grid Heksagonal H3"
                checked={layers.h3}
                swatch={darkspotOn ? '#EA580C' : '#047857'}
                onToggle={() => toggleLayer('h3')}
              />
              <LayerToggleRow
                label="Titik Observasi Takson"
                checked={layers.occurrences}
                swatch="#10B981"
                onToggle={() => toggleLayer('occurrences')}
              />
              <div className="my-1.5 border-t border-[rgba(4,36,25,0.08)]" />
              <LayerToggleRow
                label="Garis Wallace (1859)"
                checked={layers.wallace}
                swatch="#E11D48"
                onToggle={() => toggleLayer('wallace')}
              />
              <LayerToggleRow
                label="Garis Weber (1902)"
                checked={layers.weber}
                swatch="#D97706"
                dashed
                onToggle={() => toggleLayer('weber')}
              />
              <LayerToggleRow
                label="Garis Lydekker (1896)"
                checked={layers.lydekker}
                swatch="#0D9488"
                dashed
                onToggle={() => toggleLayer('lydekker')}
              />
              <LayerToggleRow
                label="Zona Sunda · Wallacea · Sahul"
                checked={layers.realms}
                swatch="#6EE7B7"
                onToggle={() => toggleLayer('realms')}
              />
            </div>
          </div>
        )}
      </div>

      {/* Subtle Loading Pill */}
      {(loading || !mapReady) && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full border border-[rgba(4,36,25,0.16)] bg-[#042419]/92 px-3 py-1 font-mono text-[11px] text-[#34D399] shadow-sm">
          {mapReady ? 'Memuat lapisan spasial H3…' : 'Menyiapkan kanvas peta…'}
        </div>
      )}

      {/* Floating Hover Tooltip */}
      {hover && (
        <div
          className="pointer-events-none absolute z-30 w-64 rounded-md border border-[rgba(52,211,153,0.3)] bg-[#042419]/96 p-2.5 text-white shadow-lg backdrop-blur-sm"
          style={{
            left: Math.min(hover.x + 14, (containerRef.current?.clientWidth ?? 800) - 274),
            top: Math.max(12, Math.min(hover.y + 14, (containerRef.current?.clientHeight ?? 600) - 180)),
          }}
        >
          {hover.kind === 'h3' && (
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-white">
                    {hover.cell.region_label}
                  </div>
                  <div className="font-mono text-[10px] text-[#34D399]">
                    H3 · {hover.cell.h3_index}
                  </div>
                </div>
                <span
                  className="rounded px-1.5 py-0.5 font-mono text-[10px] font-medium"
                  style={{
                    backgroundColor: `${TIER_STYLE[hover.cell.priority_tier]?.color ?? '#10B981'}26`,
                    color: TIER_STYLE[hover.cell.priority_tier]?.color ?? '#34D399',
                  }}
                >
                  {TIER_STYLE[hover.cell.priority_tier]?.label ?? hover.cell.priority_tier}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-white/12 pt-1.5 font-mono text-[10px]">
                <div className="flex justify-between">
                  <span className="text-white/60">Nᵢ</span>
                  <span>{fmtInt(hover.cell.observation_count)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/60">Richness</span>
                  <span>{fmtInt(hover.cell.species_richness)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/60">Elevasi</span>
                  <span>{fmtInt(hover.cell.mean_elevation_m)} m</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/60">Zona</span>
                  <span>{hover.cell.realm}</span>
                </div>
                <div className="col-span-2 flex justify-between border-t border-white/10 pt-1">
                  <span className="text-white/60">Skor Dark-Spot (Dᵢ)</span>
                  <span className="font-semibold text-[#F59E0B]">
                    {fmtFixed(hover.cell.darkspot_score, 3)}
                  </span>
                </div>
              </div>
              {(hover.cell.is_synthetic || hover.cell.observation_count === 0) && (
                <div className="rounded bg-[#F59E0B]/20 px-1.5 py-0.5 font-mono text-[9.5px] text-[#FEF3C7]">
                  Sel perbatasan sintetis (N=0 · kalibrasi)
                </div>
              )}
              {hover.cell.top_species && (
                <div className="truncate text-[10px] text-white/75">
                  Dominan: <span className="italic text-[#34D399]">{hover.cell.top_species}</span>
                </div>
              )}
            </div>
          )}

          {hover.kind === 'occurrence' && (
            <div className="space-y-1">
              <div className="text-xs font-semibold italic text-[#34D399]">
                {hover.point.scientific_name}
              </div>
              {hover.point.vernacular_name && (
                <div className="text-[11px] text-white/80">
                  {hover.point.vernacular_name}
                </div>
              )}
              <div className="grid grid-cols-2 gap-1 border-t border-white/12 pt-1.5 font-mono text-[10px] text-white/80">
                <span>
                  {hover.point.province ?? hover.point.island ?? 'Indonesia'}
                </span>
                <span className="text-right">
                  {hover.point.elevation_m !== undefined
                    ? `${fmtInt(hover.point.elevation_m)} mdpl`
                    : '—'}
                </span>
                <span>{hover.point.year ? `Tahun ${hover.point.year}` : ''}</span>
                <span className="text-right text-white/60">
                  {hover.point.lat.toFixed(2)}, {hover.point.lon.toFixed(2)}
                </span>
              </div>
            </div>
          )}

          {hover.kind === 'edna' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] text-[#34D399]">
                  {hover.station.station_id}
                </span>
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/85">
                  {hover.station.habitat}
                </span>
              </div>
              <div className="text-xs font-semibold">{hover.station.station_name}</div>
              <div className="grid grid-cols-2 gap-1 border-t border-white/12 pt-1.5 font-mono text-[10px]">
                <div className="flex justify-between">
                  <span className="text-white/60">H&apos;</span>
                  <span className="text-[#34D399]">
                    {fmtFixed(hover.station.shannon_h, 2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/60">Reads</span>
                  <span>{fmtInt(hover.station.total_reads)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/60">1-D</span>
                  <span>{fmtFixed(hover.station.simpson_1_d, 2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/60">Richness</span>
                  <span>{hover.station.richness}</span>
                </div>
              </div>
            </div>
          )}

          {hover.kind === 'bio' && (
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[#34D399]">
                {hover.name}
              </div>
              <div className="text-[11px] leading-snug text-white/80">
                {hover.subtitle}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Subtle Realm Watermark Badges */}
      {selectedCell && (
        <div className="pointer-events-auto absolute left-3 top-3 z-20 hidden items-center gap-2 rounded-md border border-[rgba(4,36,25,0.16)] bg-white/95 px-2.5 py-1.5 text-xs shadow-sm backdrop-blur-sm sm:flex">
          <span className="font-mono text-[10px] font-medium text-[#047857]">
            {selectedCell.h3_index}
          </span>
          <span className="text-[#042419]/30">·</span>
          <span className="font-medium text-[#042419]">
            {selectedCell.region_label} ({REALM_LABEL[selectedCell.realm]})
          </span>
          <button
            type="button"
            onClick={() => selectCell(null)}
            className="ml-1 rounded px-1 text-[10px] text-[#042419]/50 hover:bg-[#F6FAF8] hover:text-[#042419]"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}

function LayerToggleRow({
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
    <label className="flex cursor-pointer items-center justify-between gap-2 rounded px-1 py-1 hover:bg-[#F6FAF8]">
      <span className="flex items-center gap-2 text-[#042419]/85">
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
        className="h-3.5 w-3.5 accent-[#047857]"
      />
    </label>
  );
}
