export interface BioModule {
  id: string;
  href: string;
  labelId: string;
  labelEn: string;
  descId: string;
  descEn: string;
  badgeId: string;
  badgeEn: string;
  sourceNote: string;
  /** tampil di navigasi utama */
  nav?: boolean;
}

/** Registri modul aktif. Tambah modul baru di sini; Navbar, Footer, dan Beranda membacanya. */
export const BIO_MODULES: BioModule[] = [
  {
    id: "spesies",
    href: "/spesies",
    labelId: "Spesies",
    labelEn: "Species",
    descId: "Katalog spesies berfoto dengan barkode NCBI GenBank dan catatan lapangan GBIF Indonesia.",
    descEn: "Photo-first species catalogue with NCBI GenBank barcodes and GBIF Indonesia field records.",
    badgeId: "Katalog",
    badgeEn: "Catalogue",
    sourceNote: "GBIF · iNaturalist · NCBI GenBank",
    nav: true,
  },
  {
    id: "peta",
    href: "/peta",
    labelId: "Peta",
    labelEn: "Map",
    descId: "Titik GBIF nyata, kepadatan H3, celah sampling, garis biogeografi, dan pin lab genom.",
    descEn: "Real GBIF points, H3 density, sampling gaps, biogeographic lines, and genomic lab pins.",
    badgeId: "Geospasial",
    badgeEn: "Geospatial",
    sourceNote: "GBIF Indonesia · H3",
    nav: true,
  },
  {
    id: "identifikasi",
    href: "/identifikasi",
    labelId: "Identifikasi",
    labelEn: "Identify",
    descId: "Kunci morfologi flora Malesia dan pencocokan sekuens DNA terhadap barkode NCBI.",
    descEn: "Malesian flora morphology key and DNA sequence matching against NCBI barcodes.",
    badgeId: "Laboratorium",
    badgeEn: "Lab",
    sourceNote: "Pl@ntNet Malesia · NCBI GenBank",
    nav: true,
  },
  {
    id: "edna",
    href: "/edna",
    labelId: "eDNA",
    labelEn: "eDNA",
    descId: "Analisis metabarcoding: Shannon, Simpson, Chao1, dan kelimpahan peringkat dari CSV Anda.",
    descEn: "Metabarcoding analysis: Shannon, Simpson, Chao1, and rank abundance from your CSV.",
    badgeId: "Studio",
    badgeEn: "Studio",
    sourceNote: "Katalog spesies BIO",
    nav: true,
  },
  {
    id: "filogeni",
    href: "/filogeni",
    labelId: "Filogeni",
    labelEn: "Phylogeny",
    descId: "Pohon taksonomi Kingdom hingga spesies dengan filter bioregion dan barkode.",
    descEn: "Taxonomy tree from kingdom to species with bioregion and barcode filters.",
    badgeId: "Taksonomi",
    badgeEn: "Taxonomy",
    sourceNote: "GBIF Backbone",
    nav: true,
  },
  {
    id: "data-ri",
    href: "/data-ri",
    labelId: "Data RI",
    labelEn: "Indonesian data",
    descId: "Repositori BRIN RIN, 17 penerbit GBIF Indonesia, dan portal data resmi kementerian.",
    descEn: "BRIN RIN repository, 17 GBIF Indonesia publishers, and official ministry data portals.",
    badgeId: "Data terbuka",
    badgeEn: "Open data",
    sourceNote: "data.brin.go.id · GBIF",
    nav: true,
  },
  {
    id: "layanan-genom",
    href: "/layanan-genom",
    labelId: "Layanan Genom",
    labelEn: "Genomic services",
    descId: "Direktori laboratorium sekuensing Indonesia, ASEAN, dan internasional, dipimpin ELSA BRIN.",
    descEn: "Directory of Indonesian, ASEAN, and international sequencing labs, led by ELSA BRIN.",
    badgeId: "Direktori",
    badgeEn: "Directory",
    sourceNote: "elsa.brin.go.id",
    nav: true,
  },
  {
    id: "sumber-data",
    href: "/sumber-data",
    labelId: "Sumber Data",
    labelEn: "Data sources",
    descId: "Provenans, status API langsung, dan referensi endpoint REST v2.",
    descEn: "Provenance, live API status, and the v2 REST endpoint reference.",
    badgeId: "Provenans",
    badgeEn: "Provenance",
    sourceNote: "/api/v1/health",
    nav: false,
  },
];

export const moduleById = (id: string) => BIO_MODULES.find((m) => m.id === id);
