-- Cloudflare D1 & Local SQLite Unified Schema v2.0 for bio.transbulent.id
-- Cloudflare D1 compatible standalone DDL statements

DROP TABLE IF EXISTS protein_structures;
DROP TABLE IF EXISTS occurrences;
DROP TABLE IF EXISTS h3_cells;
DROP TABLE IF EXISTS species;
DROP TABLE IF EXISTS genomic_labs;
DROP TABLE IF EXISTS brin_datasets;
DROP TABLE IF EXISTS id_publishers;
DROP TABLE IF EXISTS data_sources;
DROP TABLE IF EXISTS meta;

CREATE TABLE meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE data_sources (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    region TEXT NOT NULL,
    api_type TEXT NOT NULL,
    endpoint_url TEXT NOT NULL,
    portal_url TEXT NOT NULL,
    license TEXT,
    status_code INTEGER NOT NULL,
    verified_at TEXT NOT NULL,
    notes_id TEXT,
    notes_en TEXT
);

CREATE TABLE species (
    id INTEGER PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    gbif_usage_key INTEGER NOT NULL,
    scientific_name TEXT NOT NULL,
    common_name_id TEXT NOT NULL,
    common_name_en TEXT,
    kingdom TEXT NOT NULL,
    phylum TEXT,
    class_name TEXT,
    order_name TEXT,
    family TEXT,
    genus TEXT,
    bioregion TEXT NOT NULL,
    bioregions_json TEXT NOT NULL,
    iucn_status TEXT NOT NULL,
    endemic INTEGER NOT NULL DEFAULT 0,
    protected_ri INTEGER NOT NULL DEFAULT 0,
    habit TEXT,
    organ_tags_json TEXT NOT NULL,
    gbif_id_count INTEGER NOT NULL DEFAULT 0,
    occurrence_count INTEGER NOT NULL DEFAULT 0,
    primary_photo_url TEXT NOT NULL,
    primary_photo_thumb TEXT NOT NULL,
    primary_photo_attribution TEXT,
    primary_photo_license TEXT,
    photos_json TEXT NOT NULL,
    has_barcode INTEGER NOT NULL DEFAULT 0,
    accession TEXT,
    accession_url TEXT,
    gene TEXT,
    bp_length INTEGER,
    gc_percent REAL,
    definition TEXT,
    sequence TEXT,
    plantnet_url TEXT,
    gbif_species_url TEXT NOT NULL,
    inat_taxon_id INTEGER,
    summary_id TEXT
);

CREATE TABLE occurrences (
    gbif_id TEXT PRIMARY KEY,
    species_id INTEGER NOT NULL REFERENCES species(id),
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    event_date TEXT,
    year INTEGER,
    state_province TEXT,
    bioregion TEXT NOT NULL,
    institution_code TEXT,
    publishing_country TEXT,
    basis_of_record TEXT,
    recorded_by TEXT,
    occurrence_url TEXT NOT NULL,
    h3_r4 TEXT NOT NULL,
    h3_r5 TEXT NOT NULL
);

CREATE TABLE h3_cells (
    h3_index TEXT NOT NULL,
    resolution INTEGER NOT NULL,
    center_lat REAL NOT NULL,
    center_lon REAL NOT NULL,
    occurrence_count INTEGER NOT NULL,
    species_count INTEGER NOT NULL,
    barcode_species_count INTEGER NOT NULL,
    endemic_count INTEGER NOT NULL,
    bioregion TEXT NOT NULL,
    gap_score REAL NOT NULL,
    gap_tier TEXT NOT NULL,
    PRIMARY KEY (h3_index, resolution)
);

CREATE TABLE genomic_labs (
    slug TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    short_name TEXT NOT NULL,
    region TEXT NOT NULL,
    org_type TEXT NOT NULL,
    city TEXT NOT NULL,
    country TEXT NOT NULL,
    address TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    maps_url TEXT NOT NULL,
    website_url TEXT NOT NULL,
    service_portal_url TEXT,
    news_reference_url TEXT,
    platforms_json TEXT NOT NULL,
    services_id TEXT NOT NULL,
    services_en TEXT NOT NULL,
    photo_url TEXT NOT NULL,
    photo_source_url TEXT NOT NULL,
    photo_attribution TEXT NOT NULL,
    photo_license TEXT NOT NULL,
    is_featured INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 100
);

CREATE TABLE brin_datasets (
    global_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    published_at TEXT,
    publisher TEXT,
    authors_json TEXT NOT NULL,
    subjects_json TEXT NOT NULL,
    description TEXT,
    category TEXT NOT NULL
);

CREATE TABLE id_publishers (
    org_key TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    city TEXT,
    num_datasets INTEGER NOT NULL DEFAULT 0,
    homepage TEXT,
    gbif_url TEXT NOT NULL,
    datasets_json TEXT NOT NULL
);

CREATE TABLE protein_structures (
    id TEXT PRIMARY KEY,
    species_id INTEGER NOT NULL REFERENCES species(id),
    slug TEXT NOT NULL,
    source_type TEXT NOT NULL,
    relation_type TEXT NOT NULL,
    category TEXT NOT NULL,
    pdb_id TEXT,
    uniprot_acc TEXT,
    gene_name TEXT,
    protein_name TEXT NOT NULL,
    organism_name TEXT NOT NULL,
    method TEXT,
    resolution_angstrom REAL,
    mean_plddt REAL,
    length_aa INTEGER NOT NULL,
    sequence_aa TEXT,
    bcif_url TEXT NOT NULL,
    cif_url TEXT NOT NULL,
    pae_image_url TEXT,
    source_url TEXT NOT NULL,
    uniprot_url TEXT,
    pubmed_doi TEXT,
    domains_json TEXT NOT NULL,
    summary_id TEXT NOT NULL,
    summary_en TEXT NOT NULL,
    is_featured INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 100,
    verified_at TEXT NOT NULL
);

CREATE INDEX idx_structures_species ON protein_structures(species_id);
CREATE INDEX idx_structures_slug ON protein_structures(slug);
CREATE INDEX idx_structures_source ON protein_structures(source_type);
CREATE INDEX idx_structures_category ON protein_structures(category);

CREATE INDEX idx_species_slug ON species(slug);
CREATE INDEX idx_species_kingdom ON species(kingdom);
CREATE INDEX idx_species_bioregion ON species(bioregion);
CREATE INDEX idx_species_has_barcode ON species(has_barcode);
CREATE INDEX idx_species_endemic ON species(endemic);
CREATE INDEX idx_species_filter ON species(kingdom, bioregion, has_barcode, endemic);

CREATE INDEX idx_occurrences_species ON occurrences(species_id);
CREATE INDEX idx_occurrences_bioregion ON occurrences(bioregion);
CREATE INDEX idx_occurrences_species_bioregion ON occurrences(species_id, bioregion);
CREATE INDEX idx_occurrences_h3_r5 ON occurrences(h3_r5);

CREATE INDEX idx_h3_res_bioregion ON h3_cells(resolution, bioregion);
CREATE INDEX idx_genomic_labs_region_sort ON genomic_labs(region, sort_order);
CREATE INDEX idx_brin_datasets_category ON brin_datasets(category);
