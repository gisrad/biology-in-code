import type { IucnStatus, Kingdom, Realm } from "./types";

export type PlateId =
  | "tree" | "mangrove" | "rafflesia" | "titan" | "pitcher" | "orchid"
  | "lizard" | "primate" | "bird" | "cassowary" | "hoofed" | "feline"
  | "bat" | "marsupial" | "tarsier";

export interface CatalogSpecies {
  id: string;
  sci: string;
  vern: string;
  kingdom: Kingdom;
  realm: Realm;
  plate: PlateId;
}

/**
 * Katalog statis 24 takson (nama & zona dominan) sebagai kerangka tampilan.
 * Status IUCN, jumlah rekaman, dan zona aktual SELALU ditimpa data /api/v1/taxon/search bila tersedia.
 */
export const CATALOG: CatalogSpecies[] = [
  { id: "shorea-leprosula", sci: "Shorea leprosula", vern: "Meranti Tembaga", kingdom: "Plantae", realm: "Sunda", plate: "tree" },
  { id: "varanus-komodoensis", sci: "Varanus komodoensis", vern: "Komodo", kingdom: "Animalia", realm: "Wallacea", plate: "lizard" },
  { id: "pongo-tapanuliensis", sci: "Pongo tapanuliensis", vern: "Orangutan Tapanuli", kingdom: "Animalia", realm: "Sunda", plate: "primate" },
  { id: "paradisaea-minor", sci: "Paradisaea minor", vern: "Cenderawasih Kecil", kingdom: "Animalia", realm: "Sahul", plate: "bird" },
  { id: "rafflesia-arnoldii", sci: "Rafflesia arnoldii", vern: "Rafflesia", kingdom: "Plantae", realm: "Sunda", plate: "rafflesia" },
  { id: "babyrousa-celebensis", sci: "Babyrousa celebensis", vern: "Babirusa Sulawesi", kingdom: "Animalia", realm: "Wallacea", plate: "hoofed" },
  { id: "tarsius-spectrum", sci: "Tarsius spectrum", vern: "Tarsius Spektral", kingdom: "Animalia", realm: "Wallacea", plate: "tarsier" },
  { id: "amorphophallus-titanum", sci: "Amorphophallus titanum", vern: "Bunga Bangkai Raksasa", kingdom: "Plantae", realm: "Sunda", plate: "titan" },
  { id: "pongo-pygmaeus", sci: "Pongo pygmaeus", vern: "Orangutan Kalimantan", kingdom: "Animalia", realm: "Sunda", plate: "primate" },
  { id: "bubalus-depressicornis", sci: "Bubalus depressicornis", vern: "Anoa Dataran Rendah", kingdom: "Animalia", realm: "Wallacea", plate: "hoofed" },
  { id: "casuarius-casuarius", sci: "Casuarius casuarius", vern: "Kasuari Selatan", kingdom: "Animalia", realm: "Sahul", plate: "cassowary" },
  { id: "nepenthes-bicalcarata", sci: "Nepenthes bicalcarata", vern: "Kantong Semar Bertaring", kingdom: "Plantae", realm: "Sunda", plate: "pitcher" },
  { id: "rhizophora-mucronata", sci: "Rhizophora mucronata", vern: "Bakau Hitam", kingdom: "Plantae", realm: "Sunda", plate: "mangrove" },
  { id: "dipterocarpus-hasseltii", sci: "Dipterocarpus hasseltii", vern: "Keruing", kingdom: "Plantae", realm: "Sunda", plate: "tree" },
  { id: "macrocephalon-maleo", sci: "Macrocephalon maleo", vern: "Maleo Senkawor", kingdom: "Animalia", realm: "Wallacea", plate: "bird" },
  { id: "dendrolagus-mbaiso", sci: "Dendrolagus mbaiso", vern: "Kanguru Pohon Dingiso", kingdom: "Animalia", realm: "Sahul", plate: "marsupial" },
  { id: "phalaenopsis-amabilis", sci: "Phalaenopsis amabilis", vern: "Anggrek Bulan", kingdom: "Plantae", realm: "Sunda", plate: "orchid" },
  { id: "panthera-tigris-sumatrae", sci: "Panthera tigris sumatrae", vern: "Harimau Sumatra", kingdom: "Animalia", realm: "Sunda", plate: "feline" },
  { id: "ailurops-ursinus", sci: "Ailurops ursinus", vern: "Kuskus Beruang", kingdom: "Animalia", realm: "Wallacea", plate: "marsupial" },
  { id: "eucalyptus-deglupta", sci: "Eucalyptus deglupta", vern: "Leda", kingdom: "Plantae", realm: "Wallacea", plate: "tree" },
  { id: "intsia-bijuga", sci: "Intsia bijuga", vern: "Merbau", kingdom: "Plantae", realm: "Sahul", plate: "tree" },
  { id: "avicennia-marina", sci: "Avicennia marina", vern: "Api-api Putih", kingdom: "Plantae", realm: "Sunda", plate: "mangrove" },
  { id: "pteropus-vampyrus", sci: "Pteropus vampyrus", vern: "Kalong Besar", kingdom: "Animalia", realm: "Sunda", plate: "bat" },
  { id: "spilocuscus-maculatus", sci: "Spilocuscus maculatus", vern: "Kuskus Totol", kingdom: "Animalia", realm: "Sahul", plate: "marsupial" },
];

export const ICONIC_IDS = [
  "shorea-leprosula",
  "varanus-komodoensis",
  "paradisaea-minor",
  "pongo-tapanuliensis",
  "rafflesia-arnoldii",
];

export const catalogById = (id: string) => CATALOG.find((c) => c.id === id);

export type LiveOverlay = { iucn_status?: IucnStatus; occurrence_count?: number; realms?: Realm[]; vernacular_name?: string };
