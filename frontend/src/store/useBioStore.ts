"use client";

import { create } from "zustand";
import type {
  EdnaProfileResponse,
  ExplorerMode,
  H3Cell,
  H3Resolution,
  SequenceMatchResponse,
  TaxonFilters,
} from "@/lib/types";

export const DEFAULT_FILTERS: TaxonFilters = {
  q: "",
  realm: "",
  iucn: "",
  minElev: null,
  maxElev: null,
  yearFrom: null,
  yearTo: null,
};

export interface FlyTarget {
  lat: number;
  lon: number;
  zoom?: number;
  /** bump to re-trigger flyTo to the same coordinates */
  nonce: number;
}

export interface LayerToggles {
  wallace: boolean;
  weber: boolean;
  lydekker: boolean;
  realms: boolean;
  occurrences: boolean;
  h3: boolean;
}

interface BioState {
  mode: ExplorerMode;
  selectedTaxonId: string | null;
  filters: TaxonFilters;

  h3Resolution: H3Resolution;
  extruded: boolean;
  darkspotOn: boolean;
  layers: LayerToggles;

  sidebarOpen: boolean;
  inspectorOpen: boolean;

  fasta: string;
  sequenceResult: SequenceMatchResponse | null;
  ednaResult: EdnaProfileResponse | null;

  selectedCell: H3Cell | null;
  selectedStationId: string | null;
  flyTarget: FlyTarget | null;

  setMode: (m: ExplorerMode) => void;
  selectTaxon: (id: string | null) => void;
  setFilters: (patch: Partial<TaxonFilters>) => void;
  resetFilters: () => void;
  setH3Resolution: (r: H3Resolution) => void;
  setExtruded: (v: boolean) => void;
  setDarkspotOn: (v: boolean) => void;
  toggleLayer: (k: keyof LayerToggles) => void;
  setSidebarOpen: (v: boolean) => void;
  setInspectorOpen: (v: boolean) => void;
  setFasta: (s: string) => void;
  setSequenceResult: (r: SequenceMatchResponse | null) => void;
  setEdnaResult: (r: EdnaProfileResponse | null) => void;
  selectCell: (c: H3Cell | null) => void;
  selectStation: (id: string | null) => void;
  flyTo: (lat: number, lon: number, zoom?: number) => void;
}

export const useBioStore = create<BioState>((set) => ({
  mode: "search",
  selectedTaxonId: null,
  filters: DEFAULT_FILTERS,

  h3Resolution: 4,
  extruded: false,
  darkspotOn: false,
  layers: {
    wallace: true,
    weber: true,
    lydekker: true,
    realms: true,
    occurrences: true,
    h3: true,
  },

  sidebarOpen: true,
  inspectorOpen: false,

  fasta: "",
  sequenceResult: null,
  ednaResult: null,

  selectedCell: null,
  selectedStationId: null,
  flyTarget: null,

  setMode: (mode) => set({ mode, darkspotOn: mode === "darkspot" }),
  selectTaxon: (id) => set({ selectedTaxonId: id, inspectorOpen: id !== null }),
  setFilters: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
  resetFilters: () => set({ filters: DEFAULT_FILTERS }),
  setH3Resolution: (h3Resolution) => set({ h3Resolution }),
  setExtruded: (extruded) => set({ extruded }),
  setDarkspotOn: (darkspotOn) => set({ darkspotOn }),
  toggleLayer: (k) => set((s) => ({ layers: { ...s.layers, [k]: !s.layers[k] } })),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  setFasta: (fasta) => set({ fasta }),
  setSequenceResult: (sequenceResult) => set({ sequenceResult }),
  setEdnaResult: (ednaResult) => set({ ednaResult }),
  selectCell: (selectedCell) => set({ selectedCell }),
  selectStation: (selectedStationId) => set({ selectedStationId }),
  flyTo: (lat, lon, zoom) =>
    set({ flyTarget: { lat, lon, zoom, nonce: Date.now() } }),
}));
