/** Types mirroring docs/API_CONTRACT.md (single source of truth). */

export type Kingdom = "Plantae" | "Animalia" | "Fungi";
export type IucnStatus = "CR" | "EN" | "VU" | "NT" | "LC";
export type Realm = "Sunda" | "Wallacea" | "Sahul";
export type MarkerGene = "rbcL" | "matK" | "COI" | "ITS" | "16S";
export type PriorityTier = "Critical" | "High" | "Moderate" | "Surveyed";
export type H3Resolution = 4 | 5 | 6;

export type Provenance =
  | "curated_geoparquet"
  | "curated_barcode_library"
  | "hybrid_live_curated"
  | "live_gbif"
  | string;

export interface HealthResponse {
  status: string;
  duckdb_ready: boolean;
  total_occurrences: number;
  total_taxa: number;
  h3_cells_r5: number;
  provenance: Provenance;
  version: string;
}

export interface TaxonSummary {
  taxon_id: string;
  gbif_taxon_key: number | null;
  scientific_name: string;
  vernacular_name: string;
  kingdom: Kingdom;
  family: string;
  iucn_status: IucnStatus;
  endemic_id: boolean;
  realms: Realm[];
  marker_gene: MarkerGene;
  accession_id: string;
  bold_bin: string;
  occurrence_count: number;
  elevation_min_m: number;
  elevation_max_m: number;
}

export interface TaxonSearchResponse {
  query: string;
  total_taxa: number;
  total_occurrences: number;
  provenance: Provenance;
  live_gbif_count: number;
  items: TaxonSummary[];
}

export interface TaxonFull {
  taxon_id: string;
  gbif_taxon_key: number | null;
  scientific_name: string;
  vernacular_name: string;
  kingdom: Kingdom;
  family: string;
  iucn_status: IucnStatus;
  endemic_id: boolean;
  realms: Realm[];
  marker_gene: MarkerGene;
  accession_id: string;
  bold_bin: string;
  reference_sequence: string;
  ecological_notes_id: string;
  elevation_min_m: number;
  elevation_max_m: number;
}

export interface ElevationBin {
  bin_label: string;
  min_m: number;
  max_m: number;
  count: number;
}

export interface TaxonTraits {
  root_depth_cm: number | null;
  wood_density_g_cm3: number | null;
  sla_cm2_g: number | null;
}

export type GeoJsonFeatureCollection = import("geojson").FeatureCollection<
  import("geojson").Geometry,
  import("geojson").GeoJsonProperties
>;

export interface TaxonDetailResponse {
  taxon: TaxonFull;
  occurrence_count: number;
  realms_present: Realm[];
  elevation_histogram: ElevationBin[];
  traits: TaxonTraits | null;
  citations: { apa7: string; bibtex: string };
  geojson: GeoJsonFeatureCollection;
  provenance: Provenance;
}

export interface SequenceMatch {
  taxon_id: string;
  scientific_name: string;
  vernacular_name: string;
  identity_pct: number;
  e_value: number;
  bit_score: number;
  marker_gene: MarkerGene;
  accession_id: string;
  bold_bin: string;
  iucn_status: IucnStatus;
  realm: Realm;
  occurrence_count: number;
}

export interface SequenceMatchResponse {
  valid: boolean;
  sequence_id: string;
  sequence_length: number;
  gc_content_pct: number;
  detected_marker: MarkerGene | null;
  provenance: Provenance;
  matches: SequenceMatch[];
  top_taxon_geojson: GeoJsonFeatureCollection;
  error?: string | null;
}

export interface H3Cell {
  h3_index: string;
  center_lat: number;
  center_lon: number;
  realm: Realm;
  region_label: string;
  observation_count: number;
  species_richness: number;
  mean_elevation_m: number;
  env_heterogeneity: number;
  darkspot_score: number;
  priority_tier: PriorityTier;
  top_species?: string | null;
  /** true untuk sel perbatasan sintetis (kalibrasi Dark-Spot), bukan rekaman observasi */
  is_synthetic?: boolean;
}

export interface H3GridResponse {
  resolution: H3Resolution;
  total_cells: number;
  total_observations: number;
  max_observations: number;
  provenance: Provenance;
  cells: H3Cell[];
}

export interface RealmSummary {
  name: Realm;
  area_label: string;
  taxon_count: number;
  endemic_count: number;
  occurrence_count: number;
  mean_darkspot: number;
}

export interface BetaPair {
  pair: string;
  whittaker_beta: number;
  jaccard_similarity: number;
  shared_taxa: number;
}

export interface BiogeographyResponse {
  geojson: GeoJsonFeatureCollection;
  realms: RealmSummary[];
  beta_diversity: { formula_note: string; matrix: BetaPair[] };
}

export interface DarkspotResponse {
  resolution: H3Resolution;
  formula: string;
  n_max: number;
  total_cells: number;
  critical_count: number;
  high_count: number;
  cells: H3Cell[];
  top_priorities: H3Cell[];
}

export interface EdnaSampleResponse {
  filename: string;
  csv_text: string;
  description: string;
}

export interface EdnaComposition {
  taxon: string;
  reads: number;
  rel_abundance: number;
}

export interface EdnaStation {
  station_id: string;
  station_name: string;
  lat: number;
  lon: number;
  habitat: string;
  total_reads: number;
  richness: number;
  shannon_h: number;
  simpson_1_d: number;
  pielou_j: number;
  dominant_taxon: string;
  composition: EdnaComposition[];
}

export interface EdnaProfileResponse {
  station_count: number;
  total_reads: number;
  unique_taxa: number;
  stations: EdnaStation[];
  bray_curtis: { station_ids: string[]; matrix: number[][] };
  top_taxa_overall: Array<{ taxon: string; total_reads: number }>;
}

export type CouplingTarget = "morpho" | "drought" | "wind";

export interface TaxonFilters {
  q: string;
  realm: Realm | "";
  iucn: IucnStatus | "";
  minElev: number | null;
  maxElev: number | null;
  yearFrom: number | null;
  yearTo: number | null;
}

export type ExplorerMode = "search" | "fasta" | "darkspot" | "edna" | "coupling";
