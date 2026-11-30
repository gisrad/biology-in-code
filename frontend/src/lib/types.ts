/** Types mirroring docs/API_CONTRACT.md v2.0. Fields not guaranteed by the contract are optional. */

export type Kingdom = "Plantae" | "Animalia" | "Fungi";
export type Bioregion = "Sundaland" | "Wallacea" | "Sahul";
export type IucnStatus = "CR" | "EN" | "VU" | "NT" | "LC" | "DD" | "NE";
export type GapTier = "Low" | "Moderate" | "High" | "Critical";
export type LabRegion = "ID" | "ASEAN" | "GLOBAL";
export type OrganTag = "daun" | "bunga" | "buah" | "kulit_batang" | "habitus" | "morfologi" | "habitat";
export type H3Resolution = 4 | 5;
export type Flag = 0 | 1 | boolean;

export interface DataSource {
  id: string;
  name: string;
  api_type: string;
  url?: string;
  endpoint_url?: string;
  portal_url: string;
  status?: number;
  status_code?: number;
  region?: string;
  license?: string | null;
  verified_at?: string;
  notes_id?: string | null;
  notes_en?: string | null;
}

export interface HealthCounts {
  species: number;
  species_with_barcode: number;
  occurrences: number;
  h3_r4: number;
  h3_r5: number;
  genomic_labs: number;
  brin_datasets: number;
  id_publishers: number;
  protein_structures?: number;
}

export interface HealthResponse {
  status: string;
  version: string;
  database: string;
  updated_at: string;
  counts: HealthCounts;
  data_sources: DataSource[];
}

export interface SpeciesPhoto {
  url: string;
  thumb_url?: string;
  attribution?: string | null;
  license?: string | null;
  source?: string | null;
}

export interface SpeciesItem {
  id?: number;
  slug: string;
  gbif_usage_key?: number;
  scientific_name: string;
  common_name_id: string;
  common_name_en?: string | null;
  kingdom: Kingdom;
  phylum?: string | null;
  class_name?: string | null;
  order_name?: string | null;
  family?: string | null;
  genus?: string | null;
  bioregion: Bioregion;
  bioregions?: Bioregion[];
  iucn_status: IucnStatus;
  endemic: Flag;
  protected_ri?: Flag;
  habit?: string | null;
  organ_tags?: string[];
  gbif_id_count?: number;
  occurrence_count: number;
  primary_photo_url: string;
  primary_photo_thumb: string;
  primary_photo_attribution?: string | null;
  primary_photo_license?: string | null;
  photos?: SpeciesPhoto[];
  has_barcode: Flag;
  accession?: string | null;
  accession_url?: string | null;
  gene?: string | null;
  bp_length?: number | null;
  gc_percent?: number | null;
  plantnet_url?: string | null;
  gbif_species_url: string;
  summary_id?: string | null;
}

export interface SpeciesListResponse {
  total: number;
  items: SpeciesItem[];
}

export interface SpeciesOccurrence {
  gbif_id: string;
  lat: number;
  lon: number;
  event_date?: string | null;
  state_province?: string | null;
  bioregion?: Bioregion;
  institution_code?: string | null;
  basis_of_record?: string | null;
  recorded_by?: string | null;
  occurrence_url: string;
}

export interface H3Cell {
  h3_index: string;
  resolution?: number;
  center_lat: number;
  center_lon: number;
  occurrence_count: number;
  species_count: number;
  barcode_species_count: number;
  endemic_count: number;
  bioregion: Bioregion;
  gap_score: number;
  gap_tier: GapTier;
}

export interface SpeciesDetailResponse extends SpeciesItem {
  definition?: string | null;
  sequence?: string | null;
  photos: SpeciesPhoto[];
  occurrences: SpeciesOccurrence[];
  h3_r5?: H3Cell[];
}

export interface OccurrencePoint {
  gbif_id: string;
  lat: number;
  lon: number;
  event_date?: string | null;
  state_province?: string | null;
  bioregion: Bioregion;
  institution_code?: string | null;
  publishing_country?: string | null;
  occurrence_url: string;
  slug: string;
  scientific_name: string;
  common_name_id: string;
  kingdom: Kingdom;
  primary_photo_thumb?: string;
  primary_photo_url?: string;
}

export interface OccurrencesResponse {
  total?: number;
  items: OccurrencePoint[];
}

export interface H3SummaryResponse {
  resolution?: number;
  total?: number;
  cells: H3Cell[];
}

export type GeoJsonFeatureCollection = import("geojson").FeatureCollection<
  import("geojson").Geometry,
  import("geojson").GeoJsonProperties
>;

export interface TurnoverResponse {
  regions?: Array<{ name: Bioregion; species_count: number; endemic_count?: number }>;
  matrix: Array<{ pair: string; whittaker_beta: number; jaccard_similarity?: number; shared_taxa?: number }>;
  formula_note?: string;
  lines?: GeoJsonFeatureCollection;
  geojson?: GeoJsonFeatureCollection;
}

export interface SequencingReferral {
  title?: string;
  text?: string;
  elsa_url?: string;
  news_url?: string;
  [k: string]: unknown;
}

export interface DnaMatch {
  slug: string;
  scientific_name: string;
  common_name_id: string;
  primary_photo_url?: string;
  primary_photo_thumb?: string;
  accession?: string | null;
  accession_url?: string | null;
  gene?: string | null;
  identity_pct: number;
  overlap_bp: number;
  alignment?: { query_aligned: string; match_line: string; ref_aligned: string };
}

export interface DnaMatchResponse {
  sequence_length?: number;
  gc_percent?: number;
  matches: DnaMatch[];
  gc_window?: Array<{ start: number; end?: number; gc: number; gc_percent?: number }>;
  sequencing_referral?: SequencingReferral;
}

export interface EdnaTaxon {
  taxon: string;
  reads: number;
  rel_abundance?: number;
  slug?: string | null;
  primary_photo_thumb?: string | null;
  kingdom?: Kingdom | null;
  bioregion?: Bioregion | null;
  accession?: string | null;
}

export interface EdnaAnalyzeResponse {
  total_reads: number;
  richness?: number;
  shannon_h: number;
  simpson_1_d: number;
  chao1: number;
  taxa?: EdnaTaxon[];
  rank_abundance?: Array<{ rank: number; taxon: string; reads: number }>;
  matched?: number;
  unmatched?: string[];
  sequencing_referral?: SequencingReferral;
}

export interface PhyloNode {
  name: string;
  rank: string;
  children?: PhyloNode[];
  slug?: string;
  common_name_id?: string;
  primary_photo_thumb?: string;
  iucn_status?: IucnStatus;
  has_barcode?: Flag;
  bioregion?: Bioregion;
  species_count?: number;
}

export interface PhylogenyResponse {
  tree: PhyloNode;
  total?: number;
}

export interface GenomicLab {
  slug: string;
  name: string;
  short_name: string;
  region: LabRegion;
  org_type: string;
  city: string;
  country: string;
  address: string;
  lat: number;
  lon: number;
  maps_url: string;
  website_url: string;
  service_portal_url?: string | null;
  news_reference_url?: string | null;
  platforms: string[];
  services_id: string;
  services_en: string;
  photo_url: string;
  photo_source_url: string;
  photo_attribution: string;
  photo_license: string;
  is_featured?: Flag;
  sort_order?: number;
}

export interface LabsResponse {
  total: number;
  items: GenomicLab[];
}

export interface BrinDataset {
  global_id: string;
  title: string;
  url: string;
  published_at?: string | null;
  publisher?: string | null;
  authors?: string[];
  subjects?: string[];
  description?: string | null;
  category?: string;
}

export interface BrinDatasetsResponse {
  total?: number;
  live?: boolean;
  items: BrinDataset[];
}

export interface IdPublisher {
  org_key: string;
  title: string;
  city?: string | null;
  num_datasets: number;
  homepage?: string | null;
  gbif_url: string;
  datasets?: Array<{ key?: string; title?: string; url?: string }>;
}

export interface PublishersResponse {
  publishers: IdPublisher[];
  data_sources: DataSource[];
}

export interface GbifLiveItem {
  gbif_id: string;
  scientific_name: string;
  decimalLatitude?: number | null;
  decimalLongitude?: number | null;
  stateProvince?: string | null;
  eventDate?: string | null;
  institutionCode?: string | null;
  occurrence_url: string;
  image_url?: string | null;
}

export interface GbifLiveResponse {
  total?: number;
  items: GbifLiveItem[];
}

export interface SpeciesFilters {
  q?: string;
  kingdom?: Kingdom | "";
  bioregion?: Bioregion | "";
  iucn?: string;
  endemic?: Flag | "";
  has_barcode?: Flag | "";
  organ?: string;
  habit?: string;
  sort?: "occurrences" | "name" | "endemic";
  limit?: number;
  offset?: number;
}

export type StructureSourceType = "PDB" | "ALPHAFOLD";
export type StructureRelationType = "BARCODE_GENE" | "SPECIES_PROTEIN";

export interface StructureDomain {
  type: string;
  description: string;
  start: number;
  end: number;
}

export interface StructureSpeciesBrief {
  slug: string;
  scientific_name: string;
  common_name_id: string;
  common_name_en?: string | null;
  kingdom: Kingdom;
  bioregion: Bioregion;
  primary_photo_url: string;
  primary_photo_thumb: string;
  gene?: string | null;
  accession?: string | null;
  accession_url?: string | null;
}

export interface ProteinStructure {
  id: string;
  species_id: number;
  slug: string;
  source_type: StructureSourceType;
  relation_type: StructureRelationType;
  category: string;
  pdb_id?: string | null;
  uniprot_acc?: string | null;
  gene_name?: string | null;
  protein_name: string;
  organism_name: string;
  method?: string | null;
  resolution_angstrom?: number | null;
  mean_plddt?: number | null;
  length_aa: number;
  bcif_url: string;
  cif_url: string;
  pae_image_url?: string | null;
  source_url: string;
  uniprot_url?: string | null;
  pubmed_doi?: string | null;
  domains: StructureDomain[];
  summary_id: string;
  summary_en: string;
  is_featured: Flag;
  sort_order: number;
  verified_at: string;
  species?: StructureSpeciesBrief;
}

export interface ProteinStructureDetail extends ProteinStructure {
  sequence_aa?: string | null;
  url_resolution?: string;
}

export interface StructuresListResponse {
  total: number;
  items: ProteinStructure[];
}

export interface LiveStructureHit {
  id: string;
  source_type: StructureSourceType;
  pdb_id?: string | null;
  uniprot_acc?: string | null;
  protein_name: string;
  organism_name: string;
  method?: string | null;
  resolution_angstrom?: number | null;
  mean_plddt?: number | null;
  bcif_url: string;
  cif_url: string;
  pae_image_url?: string | null;
  source_url: string;
}

export interface StructuresLiveResponse {
  query: string;
  source: string;
  total: number;
  items: LiveStructureHit[];
}
