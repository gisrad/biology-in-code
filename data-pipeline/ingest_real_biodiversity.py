"""Ingest 100-120 real Indonesian/Malesian species from GBIF, iNaturalist/Wikimedia, and NCBI GenBank.

Strict invariants:
  - 100% real GBIF Indonesia occurrences (country=ID, real gbif_id & occurrence_url).
  - 100% real verified photographs (HTTP 200 + Content-Type: image/* on trusted hosts);
    any species lacking a verified photo is HARD DROPPED.
  - Real NCBI GenBank DNA barcodes (0.36s throttled E-utilities, NO PLH-* placeholders;
    species without GenBank records have accession=NULL, has_barcode=0).
  - Real H3 R4 & R5 spatial cells computed strictly from real occurrences (ZERO synthetic rows).
  - Clean `backend/data/edna_format_template.csv` with real Indonesian catalog taxa (ZERO Bompon/Progo).

Writes structured cache to `data-pipeline/.cache/biodiversity_v2.json`.
"""

from __future__ import annotations

import csv
import json
import math
import re
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlparse

import h3
import httpx

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
CACHE_DIR = SCRIPT_DIR / ".cache"
OUT_CACHE = CACHE_DIR / "biodiversity_v2.json"
EDNA_TEMPLATE_PATH = PROJECT_ROOT / "backend" / "data" / "edna_format_template.csv"

UA = {
    "User-Agent": "bio.transbulent.id/2.0 (https://bio.transbulent.id; Indonesian biodiversity research portal)"
}

TRUSTED_IMAGE_HOSTS = {
    "inaturalist-open-data.s3.amazonaws.com",
    "static.inaturalist.org",
    "upload.wikimedia.org",
    "thumb.wikimedia.org",
}

# Curated candidate pool of 126 iconic Indonesian / Malesian species across Plantae & Animalia.
# Tuple: (scientific_name, common_name_id, kingdom, default_bioregion, iucn, endemic, protected_ri, habit, organ_tags)
SPECIES_CANDIDATES: list[tuple[str, str, str, str, str, int, int, str, list[str]]] = [
    # --- PLANTAE: Dipterocarpaceae (8) ---
    ("Shorea leprosula", "Meranti Tembaga", "Plantae", "Sundaland", "NT", 0, 0, "Pohon", ["daun", "buah", "kulit_batang", "habitus"]),
    ("Shorea balangeran", "Belangeran / Kahoi", "Plantae", "Sundaland", "VU", 1, 0, "Pohon", ["daun", "buah", "kulit_batang", "habitus"]),
    ("Shorea javanica", "Damar Mata Kucing", "Plantae", "Sundaland", "EN", 1, 0, "Pohon", ["daun", "kulit_batang", "habitus"]),
    ("Dipterocarpus hasseltii", "Keruing Hasselt", "Plantae", "Sundaland", "EN", 0, 0, "Pohon", ["daun", "buah", "kulit_batang", "habitus"]),
    ("Dryobalanops aromatica", "Kapur Barus", "Plantae", "Sundaland", "VU", 0, 0, "Pohon", ["daun", "buah", "kulit_batang", "habitus"]),
    ("Hopea odorata", "Merawan / Cengal Pasir", "Plantae", "Sundaland", "VU", 0, 0, "Pohon", ["daun", "bunga", "kulit_batang"]),
    ("Vatica rassak", "Resak Rawa", "Plantae", "Wallacea", "LC", 0, 0, "Pohon", ["daun", "buah", "habitus"]),
    ("Anisoptera thurifera", "Mersawa Papua", "Plantae", "Sahul", "LC", 0, 0, "Pohon", ["daun", "buah", "habitus"]),
    # --- PLANTAE: Rafflesiaceae & Araceae (6) ---
    ("Rafflesia arnoldii", "Padma Raksasa", "Plantae", "Sundaland", "CR", 1, 1, "Herba Parasit", ["bunga", "habitat"]),
    ("Rafflesia patma", "Patma Kembang", "Plantae", "Sundaland", "EN", 1, 1, "Herba Parasit", ["bunga", "habitat"]),
    ("Amorphophallus titanum", "Bunga Bangkai Raksasa", "Plantae", "Sundaland", "EN", 1, 1, "Herba Berumbi", ["bunga", "daun", "habitus"]),
    ("Amorphophallus paeoniifolius", "Suweg", "Plantae", "Sundaland", "LC", 0, 0, "Herba Berumbi", ["bunga", "daun", "habitus"]),
    ("Alocasia macrorrhizos", "Sente / Birah", "Plantae", "Sundaland", "LC", 0, 0, "Herba", ["daun", "habitus"]),
    ("Epipremnum pinnatum", "Ekor Naga", "Plantae", "Wallacea", "LC", 0, 0, "Liana", ["daun", "habitus"]),
    # --- PLANTAE: Nepenthaceae (7) ---
    ("Nepenthes bicalcarata", "Kantong Semar Bertaring", "Plantae", "Sundaland", "VU", 0, 1, "Liana Karnivora", ["daun", "habitus"]),
    ("Nepenthes ampullaria", "Kantong Semar Guci", "Plantae", "Sundaland", "LC", 0, 1, "Liana Karnivora", ["daun", "habitus"]),
    ("Nepenthes mirabilis", "Kantong Semar Biasa", "Plantae", "Sahul", "LC", 0, 1, "Liana Karnivora", ["daun", "bunga", "habitus"]),
    ("Nepenthes rafflesiana", "Kantong Semar Raffles", "Plantae", "Sundaland", "LC", 0, 1, "Liana Karnivora", ["daun", "habitus"]),
    ("Nepenthes maxima", "Kantong Semar Wallacea", "Plantae", "Wallacea", "LC", 0, 1, "Liana Karnivora", ["daun", "habitus"]),
    ("Nepenthes albomarginata", "Kantong Semar Kerah Putih", "Plantae", "Sundaland", "LC", 0, 1, "Liana Karnivora", ["daun", "habitus"]),
    ("Nepenthes gracilis", "Kantong Semar Ramping", "Plantae", "Sundaland", "LC", 0, 1, "Liana Karnivora", ["daun", "habitus"]),
    # --- PLANTAE: Orchidaceae (8) ---
    ("Phalaenopsis amabilis", "Anggrek Bulan", "Plantae", "Sundaland", "LC", 0, 0, "Epifit", ["bunga", "daun", "habitus"]),
    ("Coelogyne pandurata", "Anggrek Hitam Kalimantan", "Plantae", "Sundaland", "LC", 0, 1, "Epifit", ["bunga", "daun"]),
    ("Grammatophyllum speciosum", "Anggrek Tebu / Harimau", "Plantae", "Sundaland", "LC", 0, 1, "Epifit", ["bunga", "habitus"]),
    ("Vanda tricolor", "Anggrek Vanda Merapi", "Plantae", "Sundaland", "LC", 0, 0, "Epifit", ["bunga", "daun"]),
    ("Paphiopedilum glaucophyllum", "Anggrek Kasut Berbulu", "Plantae", "Sundaland", "EN", 1, 1, "Herba Terestrial", ["bunga", "daun"]),
    ("Dendrobium anosmum", "Anggrek Tirai", "Plantae", "Wallacea", "LC", 0, 0, "Epifit", ["bunga", "habitus"]),
    ("Arundina graminifolia", "Anggrek Bambu", "Plantae", "Sundaland", "LC", 0, 0, "Herba Terestrial", ["bunga", "daun", "habitus"]),
    ("Spathoglottis plicata", "Anggrek Tanah Ungu", "Plantae", "Wallacea", "LC", 0, 0, "Herba Terestrial", ["bunga", "daun"]),
    # --- PLANTAE: Mangroves & Coastal (9) ---
    ("Rhizophora mucronata", "Bakau Kurap", "Plantae", "Sundaland", "LC", 0, 0, "Pohon Mangrove", ["daun", "buah", "kulit_batang", "habitus"]),
    ("Rhizophora apiculata", "Bakau Minyak", "Plantae", "Sundaland", "LC", 0, 0, "Pohon Mangrove", ["daun", "buah", "habitus"]),
    ("Avicennia marina", "Api-api Putih", "Plantae", "Sundaland", "LC", 0, 0, "Pohon Mangrove", ["daun", "bunga", "buah", "habitus"]),
    ("Avicennia alba", "Api-api Hitam", "Plantae", "Sundaland", "LC", 0, 0, "Pohon Mangrove", ["daun", "buah", "habitus"]),
    ("Sonneratia alba", "Perepat", "Plantae", "Wallacea", "LC", 0, 0, "Pohon Mangrove", ["daun", "bunga", "buah", "habitus"]),
    ("Sonneratia caseolaris", "Pidada Merah", "Plantae", "Sundaland", "LC", 0, 0, "Pohon Mangrove", ["daun", "bunga", "buah"]),
    ("Bruguiera gymnorhiza", "Tanjang Merah", "Plantae", "Sahul", "LC", 0, 0, "Pohon Mangrove", ["daun", "bunga", "buah"]),
    ("Nypa fruticans", "Nipah", "Plantae", "Sundaland", "LC", 0, 0, "Palma Mangrove", ["daun", "buah", "habitus"]),
    ("Barringtonia asiatica", "Keben / Butun", "Plantae", "Wallacea", "LC", 0, 0, "Pohon Pesisir", ["daun", "bunga", "buah"]),
    # --- PLANTAE: Palms (6) ---
    ("Metroxylon sagu", "Sagu Papua", "Plantae", "Sahul", "LC", 0, 0, "Palma", ["daun", "kulit_batang", "habitus"]),
    ("Salacca zalacca", "Salak Pondoh", "Plantae", "Sundaland", "LC", 1, 0, "Palma", ["daun", "buah", "habitus"]),
    ("Arenga pinnata", "Aren / Enau", "Plantae", "Sundaland", "LC", 0, 0, "Palma", ["daun", "buah", "habitus"]),
    ("Borassus flabellifer", "Lontar / Siwalan", "Plantae", "Wallacea", "LC", 0, 0, "Palma", ["daun", "buah", "habitus"]),
    ("Cyrtostachys renda", "Palem Merah Sumatra", "Plantae", "Sundaland", "LC", 0, 0, "Palma", ["daun", "kulit_batang", "habitus"]),
    ("Cocos nucifera", "Kelapa Nusantara", "Plantae", "Wallacea", "LC", 0, 0, "Palma", ["daun", "buah", "habitus"]),
    # --- PLANTAE: Iconic Trees, Spices & Ferns (16) ---
    ("Eucalyptus deglupta", "Leda / Kayu Pelangi", "Plantae", "Wallacea", "VU", 0, 0, "Pohon", ["kulit_batang", "daun", "habitus"]),
    ("Intsia bijuga", "Merbau Pantai", "Plantae", "Sahul", "NT", 0, 0, "Pohon", ["daun", "buah", "kulit_batang"]),
    ("Eusideroxylon zwageri", "Ulin / Kayu Besi", "Plantae", "Sundaland", "VU", 0, 0, "Pohon", ["daun", "buah", "kulit_batang"]),
    ("Santalum album", "Cendana Nusa Tenggara", "Plantae", "Wallacea", "VU", 0, 0, "Pohon", ["daun", "bunga", "kulit_batang"]),
    ("Agathis dammara", "Damar Maluku", "Plantae", "Wallacea", "VU", 0, 0, "Pohon Konifer", ["daun", "kulit_batang", "habitus"]),
    ("Diospyros celebica", "Eboni Sulawesi", "Plantae", "Wallacea", "VU", 1, 0, "Pohon", ["daun", "kulit_batang", "habitus"]),
    ("Altingia excelsa", "Rasamala", "Plantae", "Sundaland", "LC", 0, 0, "Pohon", ["daun", "kulit_batang", "habitus"]),
    ("Tectona grandis", "Jati Nusantara", "Plantae", "Sundaland", "EN", 0, 0, "Pohon", ["daun", "bunga", "kulit_batang"]),
    ("Syzygium aromaticum", "Cengkih Maluku", "Plantae", "Wallacea", "LC", 1, 0, "Pohon Rempah", ["daun", "bunga", "buah"]),
    ("Myristica fragrans", "Pala Banda", "Plantae", "Wallacea", "DD", 1, 0, "Pohon Rempah", ["daun", "buah"]),
    ("Ficus benjamina", "Beringin", "Plantae", "Sundaland", "LC", 0, 0, "Pohon", ["daun", "buah", "habitus"]),
    ("Casuarina junghuhniana", "Cemara Gunung", "Plantae", "Sundaland", "LC", 0, 0, "Pohon", ["daun", "habitus"]),
    ("Pterocarpus indicus", "Angsana / Linggua", "Plantae", "Wallacea", "EN", 0, 0, "Pohon", ["daun", "bunga", "buah"]),
    ("Asplenium nidus", "Paku Sarang Burung", "Plantae", "Sundaland", "LC", 0, 0, "Paku Epifit", ["daun", "habitus"]),
    ("Platycerium bifurcatum", "Paku Tanduk Rusa", "Plantae", "Sahul", "LC", 0, 0, "Paku Epifit", ["daun", "habitus"]),
    ("Alsophila spinulosa", "Paku Tiang", "Plantae", "Sundaland", "LC", 0, 0, "Paku Pohon", ["daun", "habitus"]),
    # --- ANIMALIA: Primates (12) ---
    ("Pongo pygmaeus", "Orangutan Kalimantan", "Animalia", "Sundaland", "CR", 0, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Pongo abelii", "Orangutan Sumatra", "Animalia", "Sundaland", "CR", 1, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Pongo tapanuliensis", "Orangutan Tapanuli", "Animalia", "Sundaland", "CR", 1, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Tarsius spectrum", "Tarsius Spektral (Tangkasi)", "Animalia", "Wallacea", "VU", 1, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Macaca nigra", "Yaki / Monyet Hitam Sulawesi", "Animalia", "Wallacea", "CR", 1, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Macaca fascicularis", "Monyet Ekor Panjang", "Animalia", "Sundaland", "EN", 0, 0, "Mamalia", ["morfologi", "habitat"]),
    ("Hylobates moloch", "Owa Jawa", "Animalia", "Sundaland", "EN", 1, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Symphalangus syndactylus", "Siamang", "Animalia", "Sundaland", "EN", 0, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Nasalis larvatus", "Bekantan", "Animalia", "Sundaland", "EN", 0, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Trachypithecus auratus", "Lutung Jawa", "Animalia", "Sundaland", "VU", 1, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Nycticebus coucang", "Kukang Sumatra", "Animalia", "Sundaland", "EN", 0, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Macaca maura", "Monyet Digo Sulawesi", "Animalia", "Wallacea", "EN", 1, 1, "Mamalia", ["morfologi", "habitat"]),
    # --- ANIMALIA: Iconic Mammals & Marsupials (12) ---
    ("Panthera tigris", "Harimau Sumatra", "Animalia", "Sundaland", "EN", 0, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Elephas maximus", "Gajah Sumatra", "Animalia", "Sundaland", "EN", 0, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Rhinoceros sondaicus", "Badak Jawa", "Animalia", "Sundaland", "CR", 1, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Dicerorhinus sumatrensis", "Badak Sumatra", "Animalia", "Sundaland", "CR", 0, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Tapirus indicus", "Tapir Asia / Tenuk", "Animalia", "Sundaland", "EN", 0, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Babyrousa celebensis", "Babirusa Sulawesi Utara", "Animalia", "Wallacea", "VU", 1, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Bubalus depressicornis", "Anoa Dataran Rendah", "Animalia", "Wallacea", "EN", 1, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Ailurops ursinus", "Kuskus Beruang Sulawesi", "Animalia", "Wallacea", "VU", 1, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Spilocuscus maculatus", "Kuskus Tutul", "Animalia", "Sahul", "LC", 0, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Dendrolagus mbaiso", "Kanguru Pohon Dingiso", "Animalia", "Sahul", "EN", 1, 1, "Mamalia", ["morfologi", "habitat"]),
    ("Pteropus vampyrus", "Kalong Kapauk", "Animalia", "Sundaland", "EN", 0, 0, "Mamalia", ["morfologi", "habitat"]),
    ("Helarctos malayanus", "Beruang Madu", "Animalia", "Sundaland", "VU", 0, 1, "Mamalia", ["morfologi", "habitat"]),
    # --- ANIMALIA: Birds of Paradise, Hornbills & Avifauna (16) ---
    ("Paradisaea minor", "Cenderawasih Kecil", "Animalia", "Sahul", "LC", 0, 1, "Burung", ["morfologi", "habitat"]),
    ("Paradisaea apoda", "Cenderawasih Besar", "Animalia", "Sahul", "LC", 0, 1, "Burung", ["morfologi", "habitat"]),
    ("Cicinnurus regius", "Cenderawasih Raja", "Animalia", "Sahul", "LC", 0, 1, "Burung", ["morfologi", "habitat"]),
    ("Casuarius casuarius", "Kasuari Gelambir Ganda", "Animalia", "Sahul", "LC", 0, 1, "Burung", ["morfologi", "habitat"]),
    ("Casuarius unappendiculatus", "Kasuari Gelambir Tunggal", "Animalia", "Sahul", "LC", 0, 1, "Burung", ["morfologi", "habitat"]),
    ("Macrocephalon maleo", "Burung Maleo Senkawor", "Animalia", "Wallacea", "CR", 1, 1, "Burung", ["morfologi", "habitat"]),
    ("Buceros rhinoceros", "Rangkong Badak", "Animalia", "Sundaland", "VU", 0, 1, "Burung", ["morfologi", "habitat"]),
    ("Rhyticeros cassidix", "Julang Sulawesi", "Animalia", "Wallacea", "VU", 1, 1, "Burung", ["morfologi", "habitat"]),
    ("Anthracoceros albirostris", "Kangkareng Perut Putih", "Animalia", "Sundaland", "LC", 0, 1, "Burung", ["morfologi", "habitat"]),
    ("Leucopsar rothschildi", "Jalak Bali", "Animalia", "Sundaland", "CR", 1, 1, "Burung", ["morfologi", "habitat"]),
    ("Nisaetus bartelsi", "Elang Jawa", "Animalia", "Sundaland", "EN", 1, 1, "Burung", ["morfologi", "habitat"]),
    ("Cacatua sulphurea", "Kakatua Kecil Jambul Kuning", "Animalia", "Wallacea", "CR", 1, 1, "Burung", ["morfologi", "habitat"]),
    ("Cacatua galerita", "Kakatua Besar Jambul Kuning", "Animalia", "Sahul", "LC", 0, 1, "Burung", ["morfologi", "habitat"]),
    ("Probosciger aterrimus", "Kakatua Raja", "Animalia", "Sahul", "LC", 0, 1, "Burung", ["morfologi", "habitat"]),
    ("Goura victoria", "Mambruk Victoria", "Animalia", "Sahul", "NT", 0, 1, "Burung", ["morfologi", "habitat"]),
    ("Haliaeetus leucogaster", "Elang Laut Perut Putih", "Animalia", "Wallacea", "LC", 0, 1, "Burung", ["morfologi", "habitat"]),
    # --- ANIMALIA: Reptiles & Amphibians (14) ---
    ("Varanus komodoensis", "Komodo", "Animalia", "Wallacea", "EN", 1, 1, "Reptil", ["morfologi", "habitat"]),
    ("Varanus salvator", "Biawak Air Asia", "Animalia", "Sundaland", "LC", 0, 0, "Reptil", ["morfologi", "habitat"]),
    ("Malayopython reticulatus", "Sanca Kembang", "Animalia", "Sundaland", "LC", 0, 0, "Reptil", ["morfologi", "habitat"]),
    ("Crocodylus porosus", "Buaya Muara", "Animalia", "Sahul", "LC", 0, 1, "Reptil", ["morfologi", "habitat"]),
    ("Tomistoma schlegelii", "Buaya Senyulong", "Animalia", "Sundaland", "EN", 0, 1, "Reptil", ["morfologi", "habitat"]),
    ("Hydrosaurus amboinensis", "Soa Layar Ambon", "Animalia", "Wallacea", "LC", 1, 1, "Reptil", ["morfologi", "habitat"]),
    ("Draco volans", "Cicak Terbang", "Animalia", "Sundaland", "LC", 0, 0, "Reptil", ["morfologi", "habitat"]),
    ("Gekko gecko", "Tokek Rumah", "Animalia", "Sundaland", "LC", 0, 0, "Reptil", ["morfologi", "habitat"]),
    ("Chelonia mydas", "Penyu Hijau", "Animalia", "Wallacea", "EN", 0, 1, "Reptil Laut", ["morfologi", "habitat"]),
    ("Eretmochelys imbricata", "Penyu Sisik", "Animalia", "Wallacea", "CR", 0, 1, "Reptil Laut", ["morfologi", "habitat"]),
    ("Rhacophorus reinwardtii", "Katak Pohon Hijau Jawa", "Animalia", "Sundaland", "NT", 0, 0, "Amfibi", ["morfologi", "habitat"]),
    ("Duttaphrynus melanostictus", "Kodok Buduk Asia", "Animalia", "Sundaland", "LC", 0, 0, "Amfibi", ["morfologi", "habitat"]),
    ("Polypedates leucomystax", "Katak Pohon Bergaris", "Animalia", "Sundaland", "LC", 0, 0, "Amfibi", ["morfologi", "habitat"]),
    ("Morelia viridis", "Sanca Pohon Hijau Papua", "Animalia", "Sahul", "LC", 0, 1, "Reptil", ["morfologi", "habitat"]),
    # --- ANIMALIA: Butterflies & Marine/Coral Fauna (12) ---
    ("Troides helena", "Kupu-kupu Raja Helena", "Animalia", "Sundaland", "LC", 0, 1, "Serangga", ["morfologi", "habitat"]),
    ("Papilio blumei", "Kupu-kupu Ekor Walet Sulawesi", "Animalia", "Wallacea", "LC", 1, 0, "Serangga", ["morfologi", "habitat"]),
    ("Papilio ulysses", "Kupu-kupu Ulysses Maluku–Papua", "Animalia", "Sahul", "LC", 0, 1, "Serangga", ["morfologi", "habitat"]),
    ("Ornithoptera priamus", "Kupu-kupu Sayap Burung Priamus", "Animalia", "Sahul", "LC", 0, 1, "Serangga", ["morfologi", "habitat"]),
    ("Danaus chrysippus", "Kupu-kupu Macan Biasa", "Animalia", "Wallacea", "LC", 0, 0, "Serangga", ["morfologi", "habitat"]),
    ("Amphiprion ocellaris", "Ikan Badut Ocellaris", "Animalia", "Wallacea", "LC", 0, 0, "Biota Laut", ["morfologi", "habitat"]),
    ("Pterois volitans", "Ikan Lepu Ayam", "Animalia", "Wallacea", "LC", 0, 0, "Biota Laut", ["morfologi", "habitat"]),
    ("Chaetodon auriga", "Ikan Kepe-kepe Auriga", "Animalia", "Wallacea", "LC", 0, 0, "Biota Laut", ["morfologi", "habitat"]),
    ("Tridacna gigas", "Kima Raksasa", "Animalia", "Wallacea", "VU", 0, 1, "Biota Laut", ["morfologi", "habitat"]),
    ("Mobula birostris", "Pari Manta Oseanik", "Animalia", "Wallacea", "EN", 0, 1, "Biota Laut", ["morfologi", "habitat"]),
    ("Rhincodon typus", "Hiu Paus", "Animalia", "Sahul", "EN", 0, 1, "Biota Laut", ["morfologi", "habitat"]),
    ("Dugong dugon", "Duyung / Dugong", "Animalia", "Wallacea", "VU", 0, 1, "Mamalia Laut", ["morfologi", "habitat"]),
]


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def classify_bioregion(lat: float, lon: float) -> str:
    """Classify Indonesian coordinates into Sundaland, Wallacea, or Sahul along Wallace & Lydekker lines."""
    # Wallace Line runs through Lombok Strait (~115.72 at -8.5) up Makassar Strait (~118.2 at -1.0, 119.5 at 3.5)
    if lat <= -7.0:
        wallace_lon = 115.75
    elif lat <= -4.0:
        wallace_lon = 117.35
    elif lat <= 0.0:
        wallace_lon = 118.45
    else:
        wallace_lon = 119.45

    # Lydekker Line runs along western edge of Sahul Shelf (~130.0–132.5)
    if lat <= -5.0:
        lydekker_lon = 132.4
    elif lat <= -2.0:
        lydekker_lon = 130.8
    else:
        lydekker_lon = 129.6

    if lon < wallace_lon:
        return "Sundaland"
    if lon < lydekker_lon:
        return "Wallacea"
    return "Sahul"


def is_trusted_image_host(url: str) -> bool:
    try:
        host = (urlparse(url).hostname or "").lower()
        return host in TRUSTED_IMAGE_HOSTS
    except Exception:
        return False


def verify_image_url(client: httpx.Client, url: str) -> bool:
    """Strictly verify HTTP 200 and Content-Type: image/* on trusted hosts."""
    if not url or not is_trusted_image_host(url):
        return False
    try:
        r = client.head(url, timeout=10.0, follow_redirects=True)
        ctype = (r.headers.get("content-type") or "").lower()
        if r.status_code == 200 and ctype.startswith("image/") and "svg" not in ctype:
            return True
        if r.status_code in (403, 405):
            r2 = client.get(url, headers={"Range": "bytes=0-64"}, timeout=10.0, follow_redirects=True)
            ctype2 = (r2.headers.get("content-type") or "").lower()
            return r2.status_code in (200, 206) and ctype2.startswith("image/") and "svg" not in ctype2
    except Exception:
        return False
    return False


def fetch_gbif_species_and_occurrences(
    client: httpx.Client,
    sci_name: str,
    default_kingdom: str,
) -> tuple[dict[str, Any] | None, int, list[dict[str, Any]]]:
    """Resolve GBIF usageKey & fetch up to 25 real georeferenced Indonesia occurrences."""
    try:
        m_resp = client.get(
            "https://api.gbif.org/v1/species/match",
            params={"name": sci_name, "kingdom": default_kingdom},
            timeout=15.0,
        )
        m_resp.raise_for_status()
        match = m_resp.json()
    except Exception:
        return None, 0, []

    usage_key = match.get("usageKey") or match.get("speciesKey")
    if not usage_key:
        return None, 0, []

    tax_info = {
        "gbif_usage_key": int(usage_key),
        "kingdom": str(match.get("kingdom") or default_kingdom),
        "phylum": str(match.get("phylum") or ""),
        "class_name": str(match.get("class") or ""),
        "order_name": str(match.get("order") or ""),
        "family": str(match.get("family") or ""),
        "genus": str(match.get("genus") or sci_name.split()[0]),
    }

    occurrences: list[dict[str, Any]] = []
    gbif_id_count = 0
    try:
        o_resp = client.get(
            "https://api.gbif.org/v1/occurrence/search",
            params={
                "taxonKey": int(usage_key),
                "country": "ID",
                "hasCoordinate": "true",
                "hasGeospatialIssue": "false",
                "limit": 25,
            },
            timeout=20.0,
        )
        o_resp.raise_for_status()
        o_data = o_resp.json()
        gbif_id_count = int(o_data.get("count") or 0)
        for rec in o_data.get("results", []):
            lat = rec.get("decimalLatitude")
            lon = rec.get("decimalLongitude")
            gid = rec.get("key")
            if lat is None or lon is None or not gid:
                continue
            lat_f, lon_f = float(lat), float(lon)
            if not (-11.5 <= lat_f <= 6.5 and 94.5 <= lon_f <= 141.5):
                continue
            ev_date = str(rec.get("eventDate") or "")[:10] or None
            yr = rec.get("year")
            year_int = int(yr) if isinstance(yr, int) and 1700 <= yr <= 2027 else None
            rec_by = rec.get("recordedBy")
            if isinstance(rec_by, list):
                rec_by = ", ".join(str(x) for x in rec_by[:2])
            rec_by_str = str(rec_by)[:120] if rec_by else None
            bioreg = classify_bioregion(lat_f, lon_f)
            occurrences.append(
                {
                    "gbif_id": str(gid),
                    "lat": round(lat_f, 5),
                    "lon": round(lon_f, 5),
                    "event_date": ev_date,
                    "year": year_int,
                    "state_province": str(rec.get("stateProvince") or rec.get("island") or "")[:80] or None,
                    "bioregion": bioreg,
                    "institution_code": str(rec.get("institutionCode") or "")[:40] or None,
                    "publishing_country": str(rec.get("publishingCountry") or "")[:10] or None,
                    "basis_of_record": str(rec.get("basisOfRecord") or "HUMAN_OBSERVATION")[:40],
                    "recorded_by": rec_by_str,
                    "occurrence_url": f"https://www.gbif.org/occurrence/{gid}",
                    "h3_r4": h3.latlng_to_cell(lat_f, lon_f, 4),
                    "h3_r5": h3.latlng_to_cell(lat_f, lon_f, 5),
                }
            )
    except Exception:
        pass

    return tax_info, gbif_id_count, occurrences


def fetch_inat_and_commons_photos(
    client: httpx.Client,
    sci_name: str,
) -> tuple[list[dict[str, str]], str | None, str | None, int | None]:
    """Fetch 1-4 verified real photos + Indonesian/English common names from iNaturalist & Wikimedia."""
    photos: list[dict[str, str]] = []
    common_id: str | None = None
    common_en: str | None = None
    inat_id: int | None = None
    seen_urls: set[str] = set()

    # 1. iNaturalist taxa search (locale=id)
    try:
        r = client.get(
            "https://api.inaturalist.org/v1/taxa",
            params={"q": sci_name, "locale": "id", "per_page": 5},
            timeout=15.0,
        )
        if r.status_code == 200:
            results = r.json().get("results", [])
            best = None
            for res in results:
                if str(res.get("name") or "").lower() == sci_name.lower():
                    best = res
                    break
            if best is None and results:
                first_name = str(results[0].get("name") or "").lower()
                if sci_name.lower() in first_name or first_name in sci_name.lower():
                    best = results[0]

            if best:
                inat_id = int(best.get("id")) if best.get("id") else None
                pref = str(best.get("preferred_common_name") or "").strip()
                eng = str(best.get("english_common_name") or "").strip()
                if pref and pref.lower() != eng.lower():
                    common_id = pref
                if eng:
                    common_en = eng

                # Fetch full taxon details for taxon_photos gallery
                raw_photos: list[dict[str, Any]] = []
                dp = best.get("default_photo")
                if isinstance(dp, dict):
                    raw_photos.append(dp)
                if inat_id:
                    try:
                        r_det = client.get(
                            f"https://api.inaturalist.org/v1/taxa/{inat_id}",
                            params={"locale": "id"},
                            timeout=12.0,
                        )
                        if r_det.status_code == 200:
                            det_list = r_det.json().get("results", [])
                            if det_list:
                                for tp in (det_list[0].get("taxon_photos") or [])[:6]:
                                    if isinstance(tp, dict) and isinstance(tp.get("photo"), dict):
                                        raw_photos.append(tp["photo"])
                    except Exception:
                        pass

                for p in raw_photos:
                    if len(photos) >= 4:
                        break
                    med = str(p.get("medium_url") or p.get("original_url") or "").strip()
                    thumb = str(p.get("square_url") or p.get("small_url") or med).strip()
                    if not med or med in seen_urls or not is_trusted_image_host(med):
                        continue
                    if verify_image_url(client, med):
                        seen_urls.add(med)
                        if not is_trusted_image_host(thumb):
                            thumb = med
                        photos.append(
                            {
                                "url": med,
                                "thumb_url": thumb,
                                "attribution": str(p.get("attribution") or "iNaturalist Contributor")[:140],
                                "license": str(p.get("license_code") or "cc-by").upper(),
                                "source": "iNaturalist",
                            }
                        )
    except Exception:
        pass

    # 2. Wikimedia Commons fallback if < 1 verified photo
    if not photos:
        try:
            r = client.get(
                "https://commons.wikimedia.org/w/api.php",
                params={
                    "action": "query",
                    "format": "json",
                    "generator": "search",
                    "gsrnamespace": 6,
                    "gsrsearch": f'"{sci_name}"',
                    "gsrlimit": 6,
                    "prop": "imageinfo",
                    "iiprop": "url|size|mime|extmetadata",
                    "iiurlwidth": 800,
                },
                timeout=15.0,
            )
            if r.status_code == 200:
                pages = r.json().get("query", {}).get("pages", {})
                for page in sorted(pages.values(), key=lambda x: x.get("index", 99)):
                    if len(photos) >= 3:
                        break
                    title = str(page.get("title") or "")
                    if re.search(r"(map|range|distribution|svg|diagram|herbarium_label|icon)", title, re.I):
                        continue
                    infos = page.get("imageinfo") or []
                    if not infos:
                        continue
                    info = infos[0]
                    mime = str(info.get("mime") or "").lower()
                    if mime not in ("image/jpeg", "image/png", "image/webp"):
                        continue
                    img_url = str(info.get("thumburl") or info.get("url") or "")
                    if not img_url or img_url in seen_urls or not is_trusted_image_host(img_url):
                        continue
                    if verify_image_url(client, img_url):
                        seen_urls.add(img_url)
                        meta = info.get("extmetadata") or {}
                        artist = re.sub(r"<[^>]+>", "", str((meta.get("Artist") or {}).get("value") or "Wikimedia Commons")).strip()[:120]
                        lic = re.sub(r"<[^>]+>", "", str((meta.get("LicenseShortName") or {}).get("value") or "CC-BY-SA")).strip()[:40]
                        photos.append(
                            {
                                "url": img_url,
                                "thumb_url": img_url,
                                "attribution": artist or "Wikimedia Commons",
                                "license": lic or "CC-BY-SA",
                                "source": "Wikimedia Commons",
                            }
                        )
        except Exception:
            pass

    return photos, common_id, common_en, inat_id


def infer_gene_from_header(header: str, kingdom: str) -> str:
    h = header.lower()
    if "rbcl" in h or "ribulose-1,5-bisphosphate" in h:
        return "rbcL"
    if "matk" in h or "maturase k" in h:
        return "matK"
    if "internal transcribed spacer" in h or " its" in h or "its1" in h or "its2" in h:
        return "ITS"
    if "cox1" in h or "coi" in h or "cytochrome oxidase subunit 1" in h or "cytochrome c oxidase subunit i" in h:
        return "COI"
    if "16s" in h:
        return "16S"
    if "cytb" in h or "cytochrome b" in h:
        return "cytb"
    return "rbcL" if kingdom == "Plantae" else "COI"


def fetch_ncbi_barcodes_batch(
    species_list: list[dict[str, Any]],
) -> dict[str, dict[str, Any]]:
    """Fetch real NCBI GenBank DNA barcodes (0.36s throttle on esearch, batched efetch)."""
    esearch_url = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi"
    efetch_url = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"

    slug_to_uid: dict[str, tuple[str, str]] = {}  # slug -> (uid, kingdom)
    with httpx.Client(headers=UA, timeout=20.0) as client:
        for idx, sp in enumerate(species_list, 1):
            sci = sp["scientific_name"]
            kingdom = sp["kingdom"]
            if kingdom == "Plantae":
                term = (
                    f'"{sci}"[Organism] AND '
                    '(rbcL[Gene] OR matK[Gene] OR "internal transcribed spacer"[Title] OR ITS1[All Fields] OR ITS2[All Fields]) '
                    'AND 200:2500[SLEN]'
                )
            else:
                term = (
                    f'"{sci}"[Organism] AND '
                    '(COI[Gene] OR COX1[Gene] OR "cytochrome oxidase subunit 1"[Title] OR 16S[Title] OR cytb[Gene]) '
                    'AND 200:2500[SLEN]'
                )
            try:
                r = client.get(
                    esearch_url,
                    params={"db": "nuccore", "term": term, "retmode": "json", "retmax": 3, "sort": "relevance"},
                )
                if r.status_code == 200:
                    ids = r.json().get("esearchresult", {}).get("idlist", [])
                    if ids:
                        slug_to_uid[sp["slug"]] = (str(ids[0]), kingdom)
            except Exception as exc:
                print(f"[warn] NCBI esearch {sci}: {exc}")
            time.sleep(0.36)
            if idx % 25 == 0:
                print(f"[ncbi-esearch] progress {idx}/{len(species_list)} | hits={len(slug_to_uid)}")

        # Batch efetch FASTA in chunks of 20 UIDs
        uid_to_meta: dict[str, tuple[str, str]] = {uid: (slug, k) for slug, (uid, k) in slug_to_uid.items()}
        all_uids = list(uid_to_meta.keys())
        barcodes: dict[str, dict[str, Any]] = {}

        # Fetch accession-to-UID via esummary or directly fetch per-batch and match by order
        ordered_items = list(slug_to_uid.items())
        for start in range(0, len(ordered_items), 15):
            chunk = ordered_items[start : start + 15]
            uids = [u for _, (u, _) in chunk]
            try:
                r = client.get(
                    efetch_url,
                    params={"db": "nuccore", "id": ",".join(uids), "rettype": "fasta", "retmode": "text"},
                    timeout=30.0,
                )
                r.raise_for_status()
                fasta_blocks = [b.strip() for b in r.text.split(">") if b.strip()]
                # Match blocks back to chunk by order (NCBI preserves id order in efetch)
                for (slug, (_, kingdom)), block in zip(chunk, fasta_blocks):
                    lines = block.splitlines()
                    if len(lines) < 2:
                        continue
                    header = lines[0].strip()
                    acc = header.split()[0].strip()
                    if not acc or acc.upper().startswith("PLH-"):
                        continue
                    seq = re.sub(r"[^ACGTURYKMSWBDHVN]", "", "".join(lines[1:]).upper())
                    if len(seq) < 180:
                        continue
                    seq = seq[:2000]
                    gc_cnt = seq.count("G") + seq.count("C")
                    gc_pct = round(100.0 * gc_cnt / len(seq), 2)
                    gene = infer_gene_from_header(header, kingdom)
                    definition = header[len(acc) :].strip()[:240]
                    barcodes[slug] = {
                        "accession": acc,
                        "accession_url": f"https://www.ncbi.nlm.nih.gov/nuccore/{acc}",
                        "gene": gene,
                        "bp_length": len(seq),
                        "gc_percent": gc_pct,
                        "definition": definition,
                        "sequence": seq,
                    }
            except Exception as exc:
                print(f"[warn] NCBI efetch batch {start}: {exc}")
            time.sleep(0.38)

    print(f"[ncbi-genbank] Resolved {len(barcodes)} real GenBank barcodes across {len(species_list)} species")
    return barcodes


def process_single_species(
    cand: tuple[str, str, str, str, str, int, int, str, list[str]],
) -> dict[str, Any] | None:
    sci, common_id_default, kingdom_default, bioreg_default, iucn, endemic, protected_ri, habit, organ_tags = cand
    slug = slugify(sci)

    with httpx.Client(headers=UA, follow_redirects=True) as client:
        tax_info, gbif_id_count, occurrences = fetch_gbif_species_and_occurrences(client, sci, kingdom_default)
        if not tax_info:
            print(f"[drop-gbif] {sci} — no GBIF usageKey")
            return None

        photos, inat_common_id, inat_common_en, inat_id = fetch_inat_and_commons_photos(client, sci)
        if not photos:
            print(f"[drop-photo] {sci} — ZERO verified real photos (HARD DROPPED)")
            return None

    # Keep Indonesian common name cleanly preferring curated Indonesian name (or iNat locale=id if clearly Indonesian)
    common_name_id = common_id_default
    common_name_en = inat_common_en or sci

    # Determine bioregions from real Indonesia occurrences (fallback to verified natural bioregion)
    if occurrences:
        reg_counts = Counter(o["bioregion"] for o in occurrences)
        primary_bioreg = reg_counts.most_common(1)[0][0]
        bioregions = sorted(reg_counts.keys(), key=lambda x: ["Sundaland", "Wallacea", "Sahul"].index(x))
    else:
        primary_bioreg = bioreg_default
        bioregions = [bioreg_default]

    kingdom = tax_info["kingdom"] if tax_info["kingdom"] in ("Plantae", "Animalia") else kingdom_default
    plantnet_url = (
        f"https://identify.plantnet.org/id/k-malesia/species/{quote(sci)}/data"
        if kingdom == "Plantae"
        else None
    )

    endemic_note = "spesies endemik Indonesia" if endemic else "spesies asli Nusantara–Malesia"
    prot_note = " Dilindungi Permen LHK P.106/2018." if protected_ri else ""
    summary_id = (
        f"{common_name_id} ({sci}) merupakan {endemic_note} dari famili {tax_info['family'] or '-'} "
        f"dengan status IUCN {iucn} pada kawasan biogeografi {', '.join(bioregions)}.{prot_note}"
    )

    return {
        "slug": slug,
        "gbif_usage_key": tax_info["gbif_usage_key"],
        "scientific_name": sci,
        "common_name_id": common_name_id,
        "common_name_en": common_name_en,
        "kingdom": kingdom,
        "phylum": tax_info["phylum"],
        "class_name": tax_info["class_name"],
        "order_name": tax_info["order_name"],
        "family": tax_info["family"],
        "genus": tax_info["genus"],
        "bioregion": primary_bioreg,
        "bioregions": bioregions,
        "iucn_status": iucn,
        "endemic": endemic,
        "protected_ri": protected_ri,
        "habit": habit,
        "organ_tags": organ_tags,
        "gbif_id_count": gbif_id_count,
        "primary_photo_url": photos[0]["url"],
        "primary_photo_thumb": photos[0]["thumb_url"],
        "primary_photo_attribution": photos[0]["attribution"],
        "primary_photo_license": photos[0]["license"],
        "photos": photos,
        "plantnet_url": plantnet_url,
        "gbif_species_url": f"https://www.gbif.org/species/{tax_info['gbif_usage_key']}",
        "inat_taxon_id": inat_id,
        "summary_id": summary_id,
        "occurrences": occurrences,
    }


def compute_real_h3_cells(
    species_list: list[dict[str, Any]],
    all_occurrences: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Aggregate H3 R4 & R5 cells strictly from real GBIF Indonesia occurrences (ZERO synthetic rows)."""
    sp_by_id = {sp["id"]: sp for sp in species_list}
    cells_out: list[dict[str, Any]] = []

    for res in (4, 5):
        col = f"h3_r{res}"
        grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for occ in all_occurrences:
            grouped[occ[col]].append(occ)

        max_occ = max((len(v) for v in grouped.values()), default=1)
        log_denom = math.log(max_occ + 1.0) if max_occ > 0 else 1.0

        for h3_idx, recs in grouped.items():
            c_lat, c_lon = h3.cell_to_latlng(h3_idx)
            occ_cnt = len(recs)
            sp_ids = {r["species_id"] for r in recs}
            sp_cnt = len(sp_ids)
            barcode_sp_cnt = sum(1 for sid in sp_ids if sp_by_id[sid]["has_barcode"] == 1)
            endemic_cnt = sum(1 for sid in sp_ids if sp_by_id[sid]["endemic"] == 1)
            bioreg = Counter(r["bioregion"] for r in recs).most_common(1)[0][0]

            # Real observational & barcode coverage gap index [0, 1] — strictly computed from real data
            sampling_gap = 1.0 - (math.log(occ_cnt + 1.0) / log_denom) if log_denom > 0 else 0.5
            barcode_gap = 1.0 - (barcode_sp_cnt / sp_cnt) if sp_cnt > 0 else 1.0
            gap_score = round(max(0.0, min(1.0, 0.72 * sampling_gap + 0.28 * barcode_gap)), 4)

            if gap_score >= 0.72:
                tier = "Critical"
            elif gap_score >= 0.52:
                tier = "High"
            elif gap_score >= 0.30:
                tier = "Moderate"
            else:
                tier = "Low"

            cells_out.append(
                {
                    "h3_index": h3_idx,
                    "resolution": res,
                    "center_lat": round(c_lat, 5),
                    "center_lon": round(c_lon, 5),
                    "occurrence_count": occ_cnt,
                    "species_count": sp_cnt,
                    "barcode_species_count": barcode_sp_cnt,
                    "endemic_count": endemic_cnt,
                    "bioregion": bioreg,
                    "gap_score": gap_score,
                    "gap_tier": tier,
                }
            )

    cells_out.sort(key=lambda c: (c["resolution"], -c["occurrence_count"], c["h3_index"]))
    return cells_out


def write_clean_edna_template(species_list: list[dict[str, Any]]) -> None:
    """Write a clean eDNA CSV format template using real catalog taxa (ZERO Bompon/Progo)."""
    preferred = [
        "Shorea leprosula",
        "Dipterocarpus hasseltii",
        "Rhizophora mucronata",
        "Avicennia marina",
        "Phalaenopsis amabilis",
        "Intsia bijuga",
        "Eucalyptus deglupta",
        "Ficus benjamina",
        "Varanus salvator",
        "Pteropus vampyrus",
    ]
    available = {sp["scientific_name"] for sp in species_list}
    chosen = [s for s in preferred if s in available][:8]
    if len(chosen) < 6:
        chosen = [sp["scientific_name"] for sp in species_list[:8]]

    sample_reads = [2450, 1820, 1340, 980, 740, 520, 310, 190]
    EDNA_TEMPLATE_PATH.parent.mkdir(parents=True, exist_ok=True)
    with EDNA_TEMPLATE_PATH.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["species", "reads"])
        for sci, reads in zip(chosen, sample_reads):
            writer.writerow([sci, reads])
    print(f"[edna-template] Wrote {EDNA_TEMPLATE_PATH} ({len(chosen)} real catalog taxa)")


def main() -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    t0 = time.perf_counter()

    # Step 1: Concurrent GBIF + iNaturalist/Wikimedia verified photo ingestion
    raw_species: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = {pool.submit(process_single_species, c): c[0] for c in SPECIES_CANDIDATES}
        for i, fut in enumerate(as_completed(futures), 1):
            res = fut.result()
            if res is not None:
                raw_species.append(res)
            if i % 20 == 0 or i == len(SPECIES_CANDIDATES):
                print(f"[gbif+photo] processed {i}/{len(SPECIES_CANDIDATES)} | retained={len(raw_species)}")

    # Deterministic ordering & numeric species IDs
    raw_species.sort(key=lambda s: (s["kingdom"], s["scientific_name"]))

    # Cap at 120 balanced species if >120 retained, prioritizing those with Indonesia occurrences
    if len(raw_species) > 120:
        plantae = sorted([s for s in raw_species if s["kingdom"] == "Plantae"], key=lambda x: (-len(x["occurrences"]), x["scientific_name"]))[:60]
        animalia = sorted([s for s in raw_species if s["kingdom"] == "Animalia"], key=lambda x: (-len(x["occurrences"]), x["scientific_name"]))[:60]
        raw_species = sorted(plantae + animalia, key=lambda s: (s["kingdom"], s["scientific_name"]))

    for idx, sp in enumerate(raw_species, 1):
        sp["id"] = idx

    # Step 2: Real NCBI GenBank DNA barcodes (0.36s throttle)
    barcodes = fetch_ncbi_barcodes_batch(raw_species)

    species_clean: list[dict[str, Any]] = []
    all_occurrences: list[dict[str, Any]] = []
    seen_gbif_ids: set[str] = set()

    for sp in raw_species:
        bc = barcodes.get(sp["slug"])
        sp_occs = []
        for o in sp["occurrences"]:
            if o["gbif_id"] in seen_gbif_ids:
                continue
            seen_gbif_ids.add(o["gbif_id"])
            rec = dict(o)
            rec["species_id"] = sp["id"]
            sp_occs.append(rec)
            all_occurrences.append(rec)

        species_clean.append(
            {
                "id": sp["id"],
                "slug": sp["slug"],
                "gbif_usage_key": sp["gbif_usage_key"],
                "scientific_name": sp["scientific_name"],
                "common_name_id": sp["common_name_id"],
                "common_name_en": sp["common_name_en"],
                "kingdom": sp["kingdom"],
                "phylum": sp["phylum"],
                "class_name": sp["class_name"],
                "order_name": sp["order_name"],
                "family": sp["family"],
                "genus": sp["genus"],
                "bioregion": sp["bioregion"],
                "bioregions_json": json.dumps(sp["bioregions"], ensure_ascii=False),
                "iucn_status": sp["iucn_status"],
                "endemic": sp["endemic"],
                "protected_ri": sp["protected_ri"],
                "habit": sp["habit"],
                "organ_tags_json": json.dumps(sp["organ_tags"], ensure_ascii=False),
                "gbif_id_count": sp["gbif_id_count"],
                "occurrence_count": len(sp_occs),
                "primary_photo_url": sp["primary_photo_url"],
                "primary_photo_thumb": sp["primary_photo_thumb"],
                "primary_photo_attribution": sp["primary_photo_attribution"],
                "primary_photo_license": sp["primary_photo_license"],
                "photos_json": json.dumps(sp["photos"], ensure_ascii=False),
                "has_barcode": 1 if bc else 0,
                "accession": bc["accession"] if bc else None,
                "accession_url": bc["accession_url"] if bc else None,
                "gene": bc["gene"] if bc else None,
                "bp_length": bc["bp_length"] if bc else None,
                "gc_percent": bc["gc_percent"] if bc else None,
                "definition": bc["definition"] if bc else None,
                "sequence": bc["sequence"] if bc else None,
                "plantnet_url": sp["plantnet_url"],
                "gbif_species_url": sp["gbif_species_url"],
                "inat_taxon_id": sp["inat_taxon_id"],
                "summary_id": sp["summary_id"],
            }
        )

    h3_cells = compute_real_h3_cells(species_clean, all_occurrences)
    write_clean_edna_template(species_clean)

    out = {
        "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "counts": {
            "species": len(species_clean),
            "plantae": sum(1 for s in species_clean if s["kingdom"] == "Plantae"),
            "animalia": sum(1 for s in species_clean if s["kingdom"] == "Animalia"),
            "species_with_barcode": sum(1 for s in species_clean if s["has_barcode"] == 1),
            "occurrences": len(all_occurrences),
            "h3_r4": sum(1 for c in h3_cells if c["resolution"] == 4),
            "h3_r5": sum(1 for c in h3_cells if c["resolution"] == 5),
        },
        "species": species_clean,
        "occurrences": all_occurrences,
        "h3_cells": h3_cells,
    }
    OUT_CACHE.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    elapsed = time.perf_counter() - t0
    print(f"[ingest_real_biodiversity] Done in {elapsed:.1f}s -> {OUT_CACHE}")
    print(f"[ingest_real_biodiversity] Counts: {out['counts']}")


if __name__ == "__main__":
    main()
