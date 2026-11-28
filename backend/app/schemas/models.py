"""Strict Pydantic v2 request and response models matching docs/API_CONTRACT.md."""

from __future__ import annotations

from typing import Any, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


class HealthResponse(BaseModel):
    status: str = "ok"
    duckdb_ready: bool
    total_occurrences: int
    total_taxa: int
    h3_cells_r5: int
    provenance: str = "curated_geoparquet"
    version: str = "1.0.0"


class PlantTraits(BaseModel):
    root_depth_cm: Optional[float] = None
    wood_density_g_cm3: Optional[float] = None
    sla_cm2_g: Optional[float] = None


class TaxonSearchItem(BaseModel):
    taxon_id: str
    gbif_taxon_key: int
    scientific_name: str
    vernacular_name: str
    kingdom: str
    family: str
    iucn_status: str
    endemic_id: bool
    realms: list[str]
    marker_gene: str
    accession_id: str
    bold_bin: str
    occurrence_count: int
    elevation_min_m: int
    elevation_max_m: int


class TaxonSearchResponse(BaseModel):
    query: str
    total_taxa: int
    total_occurrences: int
    provenance: str
    live_gbif_count: int = 0
    items: list[TaxonSearchItem]


class TaxonMetadata(BaseModel):
    taxon_id: str
    gbif_taxon_key: int
    scientific_name: str
    vernacular_name: str
    kingdom: str
    family: str
    iucn_status: str
    endemic_id: bool
    realms: list[str]
    marker_gene: str
    accession_id: str
    bold_bin: str
    reference_sequence: str
    ecological_notes_id: str
    elevation_min_m: int
    elevation_max_m: int


class ElevationBin(BaseModel):
    bin_label: str
    min_m: int
    max_m: int
    count: int


class TaxonCitations(BaseModel):
    apa7: str
    bibtex: str


class GeoJSONFeatureCollection(BaseModel):
    model_config = ConfigDict(extra="allow")

    type: Literal["FeatureCollection"] = "FeatureCollection"
    features: list[dict[str, Any]] = Field(default_factory=list)


class TaxonDetailResponse(BaseModel):
    taxon: TaxonMetadata
    occurrence_count: int
    realms_present: list[str]
    elevation_histogram: list[ElevationBin]
    traits: Optional[PlantTraits] = None
    citations: TaxonCitations
    geojson: GeoJSONFeatureCollection
    provenance: str = "curated_geoparquet"


class SequenceMatchRequest(BaseModel):
    fasta: str = Field(..., min_length=1, description="FASTA sequence (header optional)")
    include_live_lookup: bool = Field(default=False)


class SequenceMatchHit(BaseModel):
    taxon_id: str
    scientific_name: str
    vernacular_name: str
    identity_pct: float
    e_value: float
    bit_score: float
    marker_gene: str
    accession_id: str
    bold_bin: str
    iucn_status: str
    realm: str
    occurrence_count: int


class SequenceMatchResponse(BaseModel):
    valid: bool = True
    sequence_id: str
    sequence_length: int
    gc_content_pct: float
    detected_marker: str
    provenance: str = "curated_barcode_library"
    matches: list[SequenceMatchHit]
    top_taxon_geojson: GeoJSONFeatureCollection


class H3CellItem(BaseModel):
    h3_index: str
    center_lat: float
    center_lon: float
    realm: str
    region_label: str
    observation_count: int
    species_richness: int
    mean_elevation_m: float
    env_heterogeneity: float
    darkspot_score: float
    priority_tier: str
    is_synthetic: bool = False
    top_species: Optional[str] = None


class H3GridResponse(BaseModel):
    resolution: int
    total_cells: int
    total_observations: int
    max_observations: int
    provenance: str = "curated_geoparquet"
    cells: list[H3CellItem]


class RealmSummary(BaseModel):
    name: str
    area_label: str
    taxon_count: int
    endemic_count: int
    occurrence_count: int
    mean_darkspot: float


class BetaDiversityPair(BaseModel):
    pair: str
    whittaker_beta: float
    jaccard_similarity: float
    shared_taxa: int


class BetaDiversityBlock(BaseModel):
    formula_note: str
    matrix: list[BetaDiversityPair]


class BiogeographyResponse(BaseModel):
    geojson: GeoJSONFeatureCollection
    realms: list[RealmSummary]
    beta_diversity: BetaDiversityBlock


class DarkSpotScoreResponse(BaseModel):
    resolution: int
    formula: str = "D_i = (1 - ln(N_i + 1) / ln(N_max + 1)) * H_env_i"
    n_max: int
    total_cells: int
    critical_count: int
    high_count: int
    cells: list[H3CellItem]
    top_priorities: list[H3CellItem]


class EdnaSampleResponse(BaseModel):
    filename: str
    csv_text: str
    description: str


class EdnaProfileRequest(BaseModel):
    csv_text: str = Field(..., min_length=1)


class EdnaCompositionItem(BaseModel):
    taxon: str
    reads: int
    rel_abundance: float


class EdnaStationProfile(BaseModel):
    station_id: str
    station_name: str
    lat: float
    lon: float
    habitat: str
    total_reads: int
    richness: int
    shannon_h: float
    simpson_1_d: float
    pielou_j: float
    dominant_taxon: str
    composition: list[EdnaCompositionItem]


class BrayCurtisMatrix(BaseModel):
    station_ids: list[str]
    matrix: list[list[float]]


class TopTaxonOverall(BaseModel):
    taxon: str
    total_reads: int


class EdnaProfileResponse(BaseModel):
    station_count: int
    total_reads: int
    unique_taxa: int
    stations: list[EdnaStationProfile]
    bray_curtis: BrayCurtisMatrix
    top_taxa_overall: list[TopTaxonOverall]


class MorphoCouplingNode(BaseModel):
    h3_index: str
    center_lat: float
    center_lon: float
    realm: str
    region_label: str
    flora_observations: int
    mean_root_depth_cm: float
    mean_wood_density_g_cm3: float
    mean_sla_cm2_g: float
    root_cohesion_kpa: float
    canopy_cover_proxy: float
    slope_stabilization_tier: str
    dominant_flora: str


class DroughtCouplingNode(BaseModel):
    h3_index: str
    center_lat: float
    center_lon: float
    realm: str
    region_label: str
    observation_count: int
    species_richness: int
    threatened_ratio: float
    endemic_ratio: float
    mean_elevation_m: float
    darkspot_score: float
    habitat_vulnerability_index: float
    drought_sensitivity_tier: str


class WindCouplingNode(BaseModel):
    h3_index: str
    center_lat: float
    center_lon: float
    realm: str
    region_label: str
    source_observations: int
    source_taxa_count: int
    source_taxa: list[str]
    mean_elevation_m: float
    emission_potential_index: float
    dispersal_vector: str


class CouplingResponse(BaseModel):
    source_subdomain: str = "bio.transbulent.id"
    target_subdomain: str
    coupling_domain: str
    schema_version: str = "1.0.0"
    realm_filter: Optional[str] = None
    total_nodes: int
    provenance: str = "curated_geoparquet"
    summary: dict[str, Any]
    nodes: list[dict[str, Any]]
    geojson: GeoJSONFeatureCollection
