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
  /** dikelompokkan di dropdown Lab Bio pada navbar desktop */
  group?: "primary" | "lab" | "footer";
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
    group: "primary",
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
    group: "primary",
  },
  {
    id: "struktur",
    href: "/struktur",
    labelId: "Struktur 3D",
    labelEn: "3D Structures",
    descId: "Atlas protein 3D RCSB PDB & AlphaFold DB Nusantara, fokus domain residu, serta inspektor file lokal.",
    descEn: "Indonesian RCSB PDB & AlphaFold DB 3D protein atlas, domain focus, and private local file inspector.",
    badgeId: "Mol* 3D",
    badgeEn: "Mol* 3D",
    sourceNote: "RCSB PDB · AlphaFold DB · Mol*",
    nav: true,
    group: "lab",
  },
  {
    id: "identifikasi",
    href: "/identifikasi",
    labelId: "Identifikasi",
    labelEn: "Identify",
    descId: "Kunci morfologi flora Nusantara dan pencocokan sekuens DNA terhadap barkode NCBI.",
    descEn: "Indonesian flora morphology key and DNA sequence matching against NCBI barcodes.",
    badgeId: "Laboratorium",
    badgeEn: "Lab",
    sourceNote: "Pl@ntNet · NCBI GenBank",
    nav: true,
    group: "lab",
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
    group: "lab",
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
    group: "lab",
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
    group: "primary",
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
    group: "primary",
  },
  {
    id: "sumber-data",
    href: "/sumber-data",
    labelId: "Sumber Data",
    labelEn: "Data sources",
    descId: "Provenans, status API langsung, dan referensi endpoint REST v3.",
    descEn: "Provenance, live API status, and the v3 REST endpoint reference.",
    badgeId: "Provenans",
    badgeEn: "Provenance",
    sourceNote: "/api/v1/health",
    nav: false,
    group: "footer",
  },
];

export const moduleById = (id: string) => BIO_MODULES.find((m) => m.id === id);
