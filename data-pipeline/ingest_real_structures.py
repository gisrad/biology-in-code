"""Ingest curated, verified 3D protein structures (RCSB PDB & UniProt/AlphaFold DB v6)
for real Indonesian species in backend/data/bio_v2.sqlite.

Quality & Scientific Integrity Rules:
1. Strict anti-fragment filter: length_aa >= 80 (unless verified experimental RCSB PDB) and no truncated 'fragment' TrEMBL junk.
2. Honest relation labeling:
   - 'BARCODE_GENE': ONLY when the protein gene matches the species' DNA barcode gene (COI/rbcL/matK/cytb); never ITS.
   - 'SPECIES_PROTEIN': functional/ecological protein from the same organism.
3. Verify HTTP 200 for every BinaryCIF (.bcif) & PAE image URL before storing.
4. Extract real UniProt domain/active-site ranges for residue-based 3D camera focus.
"""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = ROOT / "backend" / "data" / "bio_v2.sqlite"
SEED_PATH = ROOT / "worker" / "seed_06_structures.sql"
DOCS_PROV = ROOT / "docs" / "DATA_PROVENANCE.md"

HEADERS = {
    "User-Agent": "bio-transbulent-structures/3.0 (https://bio.transbulent.id; research)",
    "Accept": "application/json",
}

# Curated spotlight entries: prioritize biologically iconic Indonesian proteins
# Tuple: (scientific_name, kind: 'PDB'|'ALPHAFOLD', target_id, category, summary_id, summary_en, is_featured, sort_order)
CURATED_SPOTLIGHTS: list[tuple[str, str, str, str, str, str, int, int]] = [
    (
        "Varanus komodoensis",
        "ALPHAFOLD",
        "E2IYB3",
        "VENOM_DEFENSE",
        "Veficolin-1 adalah komponen protein bioaktif pada bisa Komodo (Varanus komodoensis) yang berperan mengganggu agregasi trombosit dan pertahanan mangsa. Model struktur AlphaFold ini menampilkan domain veficolin berkeyakinan tinggi.",
        "Veficolin-1 is a bioactive venom protein from the Komodo dragon (Varanus komodoensis) implicated in platelet interference and prey incapacitation.",
        1,
        1,
    ),
    (
        "Polypedates leucomystax",
        "PDB",
        "2VH3",
        "EXPERIMENTAL_PDB",
        "Ranasmurfin adalah struktur kristal X-ray eksperimental (1,62 Å) dari protein pigmen biru unik yang ditemukan pada sarang busa katak pohon bergaris (Polypedates leucomystax) di Asia Tenggara.",
        "Ranasmurfin is an experimental X-ray crystal structure (1.62 Å) of the striking blue nest-foam chromoprotein secreted by Polypedates leucomystax.",
        1,
        2,
    ),
    (
        "Nasalis larvatus",
        "ALPHAFOLD",
        "P79811",
        "ECOLOGICAL_ENZYME",
        "Lysozyme C lambung Bekantan (Nasalis larvatus) merupakan contoh klasik adaptasi evolusioner molekuler primata pemakan daun (folivor) mangrove Kalimantan untuk mencerna bakteri fermentasi lambung.",
        "Proboscis monkey (Nasalis larvatus) stomach Lysozyme C is a textbook example of molecular convergent adaptation in Kalimantan mangrove folivorous primates.",
        1,
        3,
    ),
    (
        "Gekko gecko",
        "ALPHAFOLD",
        "P35357",
        "SENSORY_PIGMENT",
        "Blue-sensitive opsin P467 adalah reseptor fotopigmen tujuh-transmembran pada retina Tokek Rumah (Gekko gecko) yang memungkinkan persepsi penglihatan warna di kondisi cahaya redup nokturnal.",
        "Blue-sensitive opsin P467 is a seven-transmembrane retinal photopigment enabling nocturnal color discrimination in the Tokay gecko (Gekko gecko).",
        1,
        4,
    ),
    (
        "Pongo pygmaeus",
        "PDB",
        "7SQP",
        "EXPERIMENTAL_PDB",
        "Struktur eksperimental beresolusi atom dari Orangutan Kalimantan (Pongo pygmaeus) di RCSB PDB, relevan bagi kajian genomika dan virologi komparatif primata besar Borneo.",
        "Atomic-resolution experimental structure from the Bornean orangutan (Pongo pygmaeus) in RCSB PDB for comparative great-ape structural genomics.",
        1,
        5,
    ),
    (
        "Pongo abelii",
        "ALPHAFOLD",
        "Q5REX6",
        "ECOLOGICAL_ENZYME",
        "Model AlphaFold terkurasi Swiss-Prot dari Orangutan Sumatra (Pongo abelii), spesies terancam kritis yang terpisah biogeografis di ekosistem hutan Sumatra bagian utara.",
        "Swiss-Prot curated AlphaFold structure from the Critically Endangered Sumatran orangutan (Pongo abelii).",
        1,
        6,
    ),
    (
        "Bruguiera gymnorhiza",
        "ALPHAFOLD",
        "A8CDT3",
        "ECOLOGICAL_ENZYME",
        "Lupeol synthase adalah enzim kunci biosintesis triterpenoid pada mangrove Tanjang Merah (Bruguiera gymnorhiza) yang berperan penting dalam ketahanan salinitas dan pertahanan jaringan pesisir.",
        "Lupeol synthase drives triterpenoid biosynthesis in the black mangrove (Bruguiera gymnorhiza), supporting salinity resilience and coastal tissue defense.",
        1,
        7,
    ),
    (
        "Cocos nucifera",
        "PDB",
        "1XGF",
        "EXPERIMENTAL_PDB",
        "Struktur eksperimental RCSB PDB asal Kelapa Nusantara (Cocos nucifera), menampilkan lipatan protein terkonservasi pada tanaman palem tropis pesisir kepulauan Indonesia.",
        "Experimental RCSB PDB structure derived from Coconut (Cocos nucifera), illustrating conserved folds in tropical archipelagic palms.",
        1,
        8,
    ),
    (
        "Chelonia mydas",
        "PDB",
        "2ZPO",
        "EXPERIMENTAL_PDB",
        "Struktur kristal eksperimental dari Penyu Hijau (Chelonia mydas) asal perairan tropis, bernilai bagi studi fisiologi dan biokimia penyu laut bermigrasi jauh.",
        "Experimental crystal structure from the Green Sea Turtle (Chelonia mydas) for marine reptile physiology and biochemistry.",
        1,
        9,
    ),
    (
        "Macaca fascicularis",
        "PDB",
        "1Z9H",
        "EXPERIMENTAL_PDB",
        "Struktur eksperimental RCSB PDB dari Monyet Ekor Panjang (Macaca fascicularis), salah satu primata Nusantara dengan dokumentasi struktur protein terbanyak di PDB.",
        "Experimental RCSB PDB structure from the Long-tailed Macaque (Macaca fascicularis), one of the best-characterized primates in structural biology.",
        1,
        10,
    ),
    (
        "Troides helena",
        "ALPHAFOLD",
        "Q9GCJ7",
        "BARCODE_PROTEIN",
        "Subunit 1 sitokrom c oksidase mitokondria (COI) dari Kupu-kupu Raja Helena (Troides helena) — produk protein penuh dari gen penanda barkode DNA hewan (segmen parsial tercatat di NCBI GenBank).",
        "Mitochondrial Cytochrome c oxidase subunit 1 (COI) from Common Birdwing (Troides helena) — full protein encoded by the animal DNA barcode locus.",
        1,
        11,
    ),
    (
        "Cacatua galerita",
        "ALPHAFOLD",
        "A0A8A2F7L4",
        "BARCODE_PROTEIN",
        "Subunit 1 sitokrom c oksidase (COI) dari Kakatua Besar Jambul Kuning (Cacatua galerita) di kawasan Sahul Papua, menautkan lokus barkode mitokondria dengan struktur protein transmembran respirasi sel.",
        "Cytochrome c oxidase subunit 1 (COI) from Sulphur-crested Cockatoo (Cacatua galerita), linking the mitochondrial barcode locus to the transmembrane respiratory fold.",
        1,
        12,
    ),
    (
        "Cicinnurus regius",
        "ALPHAFOLD",
        "Q9TAD9",
        "BARCODE_PROTEIN",
        "Protein kompleks IV mitokondria (COI) milik Cenderawasih Raja (Cicinnurus regius) endemik hutan dataran rendah Papua (Sahul).",
        "Mitochondrial complex IV COI protein from the King Bird-of-Paradise (Cicinnurus regius) native to lowland Papua (Sahul).",
        1,
        13,
    ),
    (
        "Rhyticeros cassidix",
        "ALPHAFOLD",
        "M4PVR0",
        "BARCODE_PROTEIN",
        "Sitokrom b mitokondria (CYTB) dari Julang Sulawesi (Rhyticeros cassidix), rangkong endemik Wallacea dengan paruh berselubung khas penyebar biji hutan.",
        "Mitochondrial Cytochrome b (CYTB) from the endemic Sulawesi Knobbed Hornbill (Rhyticeros cassidix), a flagship Wallacean seed disperser.",
        0,
        14,
    ),
]

BARCODE_GENE_ALIASES = {
    "coi": {"coi", "cox1", "co1", "mt-co1", "cytochrome c oxidase subunit 1", "cytochrome oxidase subunit i"},
    "cox1": {"coi", "cox1", "co1", "mt-co1"},
    "rbcl": {"rbcl", "ribulose bisphosphate carboxylase large chain"},
    "matk": {"matk", "maturase k"},
    "cytb": {"cytb", "mt-cytb", "cytochrome b"},
    "16s": set(),
    "its": set(),  # Non-coding rRNA: NEVER map as protein barcode!
}


def sql_escape(val: Any) -> str:
    if val is None:
        return "NULL"
    if isinstance(val, bool):
        return "1" if val else "0"
    if isinstance(val, (int, float)):
        return str(val)
    s = str(val).replace("'", "''")
    return f"'{s}'"


def classify_relation(species_gene: str | None, gene_name: str | None, protein_name: str) -> str:
    if not species_gene:
        return "SPECIES_PROTEIN"
    sg = species_gene.strip().lower()
    aliases = BARCODE_GENE_ALIASES.get(sg, set())
    if not aliases:
        return "SPECIES_PROTEIN"
    g_low = (gene_name or "").strip().lower()
    p_low = protein_name.lower()
    if g_low in aliases or any(a in p_low for a in aliases):
        return "BARCODE_GENE"
    return "SPECIES_PROTEIN"


def extract_uniprot_domains(entry: dict[str, Any]) -> list[dict[str, Any]]:
    wanted_types = {"Domain", "Active site", "Binding site", "Transmembrane", "Region", "Signal peptide"}
    domains: list[dict[str, Any]] = []
    for feat in entry.get("features") or []:
        ftype = feat.get("type")
        if ftype not in wanted_types:
            continue
        loc = feat.get("location") or {}
        start = (loc.get("start") or {}).get("value")
        end = (loc.get("end") or {}).get("value")
        if isinstance(start, int) and isinstance(end, int) and start > 0 and end >= start:
            desc = (feat.get("description") or ftype).strip()
            domains.append({
                "type": ftype,
                "description": desc[:90],
                "start": start,
                "end": end,
            })
        if len(domains) >= 8:
            break
    return domains


def categorize_protein(source_type: str, relation_type: str, protein_name: str) -> str:
    if source_type == "PDB":
        return "EXPERIMENTAL_PDB"
    if relation_type == "BARCODE_GENE":
        return "BARCODE_PROTEIN"
    low = protein_name.lower()
    if any(k in low for k in ("venom", "toxin", "veficolin", "defensin", "lectin", "phospholipase")):
        return "VENOM_DEFENSE"
    if any(k in low for k in ("opsin", "receptor", "pigment", "rhodopsin", "hemoglobin", "myoglobin", "smurfin")):
        return "SENSORY_PIGMENT"
    return "ECOLOGICAL_ENZYME"


def verify_url_ok(client: httpx.Client, url: str) -> bool:
    try:
        r = client.head(url, timeout=10, follow_redirects=True)
        return r.status_code == 200
    except Exception:
        return False


def fetch_pdb_structure(
    client: httpx.Client,
    pdb_id: str,
    species_row: sqlite3.Row,
    category: str | None = None,
    summary_id: str | None = None,
    summary_en: str | None = None,
    is_featured: int = 0,
    sort_order: int = 100,
) -> dict[str, Any] | None:
    pdb_up = pdb_id.upper()
    pdb_lo = pdb_id.lower()
    r = client.get(f"https://data.rcsb.org/rest/v1/core/entry/{pdb_up}", timeout=12)
    if r.status_code != 200:
        return None
    entry = r.json()
    struct_title = (entry.get("struct") or {}).get("title") or f"PDB {pdb_up}"
    exptl = ((entry.get("exptl") or [{}])[0]).get("method") or "X-RAY DIFFRACTION"
    res_list = (entry.get("rcsb_entry_info") or {}).get("resolution_combined") or []
    resolution = round(float(res_list[0]), 2) if res_list else None
    polymer_aa = int((entry.get("rcsb_entry_info") or {}).get("deposited_polymer_monomer_count") or 0)
    pubmed_doi = (entry.get("rcsb_primary_citation") or {}).get("pdbx_database_id_doi")

    # Fetch polymer entity 1 details (sequence + UniProt crossref)
    re1 = client.get(f"https://data.rcsb.org/rest/v1/core/polymer_entity/{pdb_up}/1", timeout=12)
    seq_aa = None
    uniprot_acc = None
    gene_name = None
    domains: list[dict[str, Any]] = []
    if re1.status_code == 200:
        pe = re1.json()
        ep = pe.get("entity_poly") or {}
        seq_aa = (ep.get("pdbx_seq_one_letter_code_can") or "").replace("\n", "").strip()
        if seq_aa:
            polymer_aa = len(seq_aa)
        up_ids = (pe.get("rcsb_polymer_entity_container_identifiers") or {}).get("uniprot_ids") or []
        if up_ids:
            uniprot_acc = up_ids[0]
            ru = client.get(f"https://rest.uniprot.org/uniprotkb/{uniprot_acc}.json", timeout=10)
            if ru.status_code == 200:
                ud = ru.json()
                domains = extract_uniprot_domains(ud)
                genes = ud.get("genes") or []
                if genes and genes[0].get("geneName"):
                    gene_name = genes[0]["geneName"].get("value")

    if polymer_aa < 40:
        return None

    bcif_url = f"https://models.rcsb.org/v1/{pdb_lo}/full?encoding=bcif&copy_all_categories=false"
    cif_url = f"https://files.rcsb.org/download/{pdb_up}.cif"
    if not verify_url_ok(client, bcif_url):
        return None

    rel = classify_relation(species_row["gene"], gene_name, struct_title)
    cat = category or categorize_protein("PDB", rel, struct_title)
    res_txt = f"resolusi {resolution} Å" if resolution else "struktur eksperimental"
    res_txt_en = f"{resolution} Å resolution" if resolution else "experimental structure"

    return {
        "id": f"pdb-{pdb_lo}",
        "species_id": species_row["id"],
        "slug": species_row["slug"],
        "source_type": "PDB",
        "relation_type": rel,
        "category": cat,
        "pdb_id": pdb_up,
        "uniprot_acc": uniprot_acc,
        "gene_name": gene_name,
        "protein_name": struct_title[:160],
        "organism_name": species_row["scientific_name"],
        "method": exptl,
        "resolution_angstrom": resolution,
        "mean_plddt": None,
        "length_aa": polymer_aa,
        "sequence_aa": seq_aa[:2000] if seq_aa else None,
        "bcif_url": bcif_url,
        "cif_url": cif_url,
        "pae_image_url": None,
        "source_url": f"https://www.rcsb.org/structure/{pdb_up}",
        "uniprot_url": f"https://www.uniprot.org/uniprotkb/{uniprot_acc}" if uniprot_acc else None,
        "pubmed_doi": pubmed_doi,
        "domains_json": json.dumps(domains, ensure_ascii=False),
        "summary_id": summary_id
        or f"Struktur eksperimental RCSB PDB {pdb_up} ({exptl}, {res_txt}) yang berasal dari {species_row['common_name_id']} ({species_row['scientific_name']}).",
        "summary_en": summary_en
        or f"Experimental RCSB PDB structure {pdb_up} ({exptl}, {res_txt_en}) derived from {species_row['scientific_name']}.",
        "is_featured": is_featured,
        "sort_order": sort_order,
    }


def fetch_alphafold_structure(
    client: httpx.Client,
    uniprot_acc: str,
    species_row: sqlite3.Row,
    category: str | None = None,
    summary_id: str | None = None,
    summary_en: str | None = None,
    is_featured: int = 0,
    sort_order: int = 100,
) -> dict[str, Any] | None:
    ru = client.get(f"https://rest.uniprot.org/uniprotkb/{uniprot_acc}.json", timeout=12)
    if ru.status_code != 200:
        return None
    ud = ru.json()
    seq_info = ud.get("sequence") or {}
    length_aa = int(seq_info.get("length") or 0)
    seq_aa = (seq_info.get("value") or "").strip()
    if length_aa < 80:
        return None

    desc = ud.get("proteinDescription") or {}
    rec_name = ((desc.get("recommendedName") or {}).get("fullName") or {}).get("value")
    sub_names = desc.get("submissionNames") or [{}]
    protein_name = (rec_name or (sub_names[0].get("fullName") or {}).get("value") or f"UniProt {uniprot_acc}").strip()
    if "fragment" in protein_name.lower() or desc.get("flag") == "Fragment":
        return None

    genes = ud.get("genes") or []
    gene_name = None
    if genes and genes[0].get("geneName"):
        gene_name = genes[0]["geneName"].get("value")
    domains = extract_uniprot_domains(ud)

    ra = client.get(f"https://alphafold.ebi.ac.uk/api/prediction/{uniprot_acc}", timeout=12)
    if ra.status_code != 200:
        return None
    preds = ra.json()
    if not preds:
        return None
    pred = preds[0]
    bcif_url = pred.get("bcifUrl")
    cif_url = pred.get("cifUrl")
    pae_url = pred.get("paeImageUrl")
    plddt = pred.get("globalMetricValue")
    if not bcif_url or not cif_url or not verify_url_ok(client, bcif_url):
        return None
    if pae_url and not verify_url_ok(client, pae_url):
        pae_url = None

    rel = classify_relation(species_row["gene"], gene_name, protein_name)
    cat = category or categorize_protein("ALPHAFOLD", rel, protein_name)
    plddt_num = round(float(plddt), 2) if plddt is not None else None
    rel_note_id = (
        f" Protein ini bersesuaian dengan lokus barkode {species_row['gene']} (catatan: barkode DNA NCBI mencakup segmen parsial)."
        if rel == "BARCODE_GENE"
        else ""
    )
    rel_note_en = (
        f" Encoded by the {species_row['gene']} barcode locus (note: NCBI DNA barcode covers a partial sequence segment)."
        if rel == "BARCODE_GENE"
        else ""
    )

    return {
        "id": f"af-{uniprot_acc.lower()}",
        "species_id": species_row["id"],
        "slug": species_row["slug"],
        "source_type": "ALPHAFOLD",
        "relation_type": rel,
        "category": cat,
        "pdb_id": None,
        "uniprot_acc": uniprot_acc,
        "gene_name": gene_name,
        "protein_name": protein_name[:160],
        "organism_name": species_row["scientific_name"],
        "method": "AlphaFold DB v6",
        "resolution_angstrom": None,
        "mean_plddt": plddt_num,
        "length_aa": length_aa,
        "sequence_aa": seq_aa[:2000] if seq_aa else None,
        "bcif_url": bcif_url,
        "cif_url": cif_url,
        "pae_image_url": pae_url,
        "source_url": f"https://alphafold.ebi.ac.uk/entry/{uniprot_acc}",
        "uniprot_url": f"https://www.uniprot.org/uniprotkb/{uniprot_acc}",
        "pubmed_doi": None,
        "domains_json": json.dumps(domains, ensure_ascii=False),
        "summary_id": summary_id
        or f"Model prediksi AlphaFold DB untuk {protein_name} pada {species_row['common_name_id']} ({species_row['scientific_name']}, pLDDT rata-rata {plddt_num}, panjang {length_aa} aa).{rel_note_id}",
        "summary_en": summary_en
        or f"AlphaFold DB predicted 3D model of {protein_name} from {species_row['scientific_name']} (mean pLDDT {plddt_num}, {length_aa} aa).{rel_note_en}",
        "is_featured": is_featured,
        "sort_order": sort_order,
    }


def search_best_for_species(client: httpx.Client, row: sqlite3.Row) -> dict[str, Any] | None:
    sci = row["scientific_name"]

    # 1. Try experimental PDB first
    q = {
        "query": {
            "type": "terminal",
            "service": "text",
            "parameters": {
                "attribute": "rcsb_entity_source_organism.taxonomy_lineage.name",
                "operator": "exact_match",
                "value": sci,
            },
        },
        "return_type": "entry",
        "request_options": {"paginate": {"start": 0, "rows": 3}},
    }
    try:
        rp = client.post("https://search.rcsb.org/rcsbsearch/v2/query", json=q, timeout=10)
        if rp.status_code == 200 and rp.text.strip():
            for hit in rp.json().get("result_set", []):
                rec = fetch_pdb_structure(client, hit["identifier"], row)
                if rec:
                    return rec
    except Exception:
        pass

    # 2. Try reviewed Swiss-Prot AlphaFold entry (>= 100 aa), then clean TrEMBL (>= 180 aa)
    queries = [
        f'organism_name:"{sci}" AND reviewed:true AND database:alphafolddb AND length:[90 TO 1500]',
        f'organism_name:"{sci}" AND database:alphafolddb AND length:[220 TO 1200]',
    ]
    for uq in queries:
        try:
            ru = client.get(
                "https://rest.uniprot.org/uniprotkb/search",
                params={"query": uq, "fields": "accession,protein_name,length", "size": 5, "format": "json"},
                timeout=10,
            )
            if ru.status_code != 200:
                continue
            for item in ru.json().get("results", []):
                acc = item["primaryAccession"]
                desc = item.get("proteinDescription") or {}
                pname = ((desc.get("recommendedName") or {}).get("fullName") or {}).get("value") or (
                    ((desc.get("submissionNames") or [{}])[0].get("fullName") or {}).get("value") or ""
                )
                if "fragment" in pname.lower() or "uncharacterized" in pname.lower():
                    continue
                rec = fetch_alphafold_structure(client, acc, row)
                if rec:
                    return rec
        except Exception:
            continue
    return None


def main() -> None:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row

    # Ensure table exists in SQLite
    conn.executescript(
        """
        DROP TABLE IF EXISTS protein_structures;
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
        """
    )

    all_species = {
        r["scientific_name"]: r
        for r in conn.execute("SELECT * FROM species ORDER BY gbif_id_count DESC").fetchall()
    }

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    records: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    seen_species: set[int] = set()

    with httpx.Client(headers=HEADERS) as client:
        print("=== Phase 1: Ingesting 14 Curated Nusantara Spotlights ===")
        for sci, kind, target_id, cat, sum_id, sum_en, feat, order in CURATED_SPOTLIGHTS:
            sp_row = all_species.get(sci)
            if not sp_row:
                print(f"  WARN: {sci} not found in species table")
                continue
            rec = (
                fetch_pdb_structure(client, target_id, sp_row, cat, sum_id, sum_en, feat, order)
                if kind == "PDB"
                else fetch_alphafold_structure(client, target_id, sp_row, cat, sum_id, sum_en, feat, order)
            )
            if rec and rec["id"] not in seen_ids:
                rec["verified_at"] = now_iso
                records.append(rec)
                seen_ids.add(rec["id"])
                seen_species.add(rec["species_id"])
                print(f"  + SPOTLIGHT [{rec['id']}] {sci} -> {rec['protein_name'][:50]} ({rec['length_aa']} aa, {rec['relation_type']})")
            else:
                print(f"  - SKIPPED SPOTLIGHT {sci} ({target_id})")

        print("\n=== Phase 2: Expanding Curated Non-Fragment Atlas (Target >= 36) ===")
        sort_idx = 30
        for sci, sp_row in all_species.items():
            if len(records) >= 42:
                break
            if sp_row["id"] in seen_species:
                continue
            rec = search_best_for_species(client, sp_row)
            if rec and rec["id"] not in seen_ids:
                sort_idx += 1
                rec["sort_order"] = sort_idx
                rec["verified_at"] = now_iso
                records.append(rec)
                seen_ids.add(rec["id"])
                seen_species.add(rec["species_id"])
                print(f"  + [{rec['id']}] {sci} -> {rec['protein_name'][:48]} ({rec['source_type']}, {rec['length_aa']} aa, {rec['relation_type']})")

    assert len(records) >= 24, f"Too few curated real structures: {len(records)}"

    # Insert into SQLite
    cols = [
        "id", "species_id", "slug", "source_type", "relation_type", "category",
        "pdb_id", "uniprot_acc", "gene_name", "protein_name", "organism_name",
        "method", "resolution_angstrom", "mean_plddt", "length_aa", "sequence_aa",
        "bcif_url", "cif_url", "pae_image_url", "source_url", "uniprot_url",
        "pubmed_doi", "domains_json", "summary_id", "summary_en",
        "is_featured", "sort_order", "verified_at",
    ]
    placeholders = ", ".join(["?"] * len(cols))
    for r in records:
        conn.execute(
            f"INSERT OR REPLACE INTO protein_structures ({', '.join(cols)}) VALUES ({placeholders})",
            [r[c] for c in cols],
        )

    # Also update data_sources & meta in SQLite
    conn.execute("INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', '3.0.0')")
    conn.execute("INSERT OR REPLACE INTO meta (key, value) VALUES ('updated_at', ?)", (now_iso,))
    conn.execute(
        """INSERT OR REPLACE INTO data_sources
           (id, name, region, api_type, endpoint_url, portal_url, license, status_code, verified_at, notes_id, notes_en)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            "rcsb-pdb",
            "RCSB Protein Data Bank (ModelServer BinaryCIF)",
            "GLOBAL",
            "OPEN_JSON_API",
            "https://data.rcsb.org/rest/v1/core/entry",
            "https://www.rcsb.org",
            "CC0 1.0 Public Domain",
            200,
            now_iso,
            "Repositori struktur makromolekul biologis eksperimental resolusi atomik (X-Ray, Cryo-EM, NMR) dengan streaming BinaryCIF.",
            "Authoritative archive of experimentally determined atomic biomolecular structures (X-Ray, Cryo-EM, NMR) via BinaryCIF.",
        ),
    )
    conn.execute(
        """INSERT OR REPLACE INTO data_sources
           (id, name, region, api_type, endpoint_url, portal_url, license, status_code, verified_at, notes_id, notes_en)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            "alphafold-db",
            "AlphaFold Protein Structure Database (EMBL-EBI / UniProt)",
            "GLOBAL",
            "OPEN_JSON_API",
            "https://alphafold.ebi.ac.uk/api/prediction",
            "https://alphafold.ebi.ac.uk",
            "CC-BY 4.0",
            200,
            now_iso,
            "Basis data prediksi struktur protein 3D dengan skor keyakinan per residu pLDDT dan matriks PAE yang tertaut ke UniProtKB.",
            "Predicted 3D protein structure database with per-residue pLDDT confidence scores and PAE matrices linked to UniProtKB.",
        ),
    )
    conn.commit()
    conn.close()

    # Export seed_06_structures.sql (NO BEGIN/COMMIT!)
    sql_lines = [
        "-- Seed 06: Curated Real RCSB PDB & AlphaFold DB v6 Structures for Indonesian Species",
        "-- Cloudflare D1 compatible standalone SQL statements (NO BEGIN/COMMIT)",
        "",
        "CREATE TABLE IF NOT EXISTS protein_structures (",
        "    id TEXT PRIMARY KEY,",
        "    species_id INTEGER NOT NULL REFERENCES species(id),",
        "    slug TEXT NOT NULL,",
        "    source_type TEXT NOT NULL,",
        "    relation_type TEXT NOT NULL,",
        "    category TEXT NOT NULL,",
        "    pdb_id TEXT,",
        "    uniprot_acc TEXT,",
        "    gene_name TEXT,",
        "    protein_name TEXT NOT NULL,",
        "    organism_name TEXT NOT NULL,",
        "    method TEXT,",
        "    resolution_angstrom REAL,",
        "    mean_plddt REAL,",
        "    length_aa INTEGER NOT NULL,",
        "    sequence_aa TEXT,",
        "    bcif_url TEXT NOT NULL,",
        "    cif_url TEXT NOT NULL,",
        "    pae_image_url TEXT,",
        "    source_url TEXT NOT NULL,",
        "    uniprot_url TEXT,",
        "    pubmed_doi TEXT,",
        "    domains_json TEXT NOT NULL,",
        "    summary_id TEXT NOT NULL,",
        "    summary_en TEXT NOT NULL,",
        "    is_featured INTEGER NOT NULL DEFAULT 0,",
        "    sort_order INTEGER NOT NULL DEFAULT 100,",
        "    verified_at TEXT NOT NULL",
        ");",
        "CREATE INDEX IF NOT EXISTS idx_structures_species ON protein_structures(species_id);",
        "CREATE INDEX IF NOT EXISTS idx_structures_slug ON protein_structures(slug);",
        "CREATE INDEX IF NOT EXISTS idx_structures_source ON protein_structures(source_type);",
        "CREATE INDEX IF NOT EXISTS idx_structures_category ON protein_structures(category);",
        "DELETE FROM protein_structures;",
        "",
    ]
    col_names_sql = ", ".join(cols)
    for r in records:
        vals_sql = ", ".join(sql_escape(r[c]) for c in cols)
        sql_lines.append(f"INSERT OR REPLACE INTO protein_structures ({col_names_sql}) VALUES ({vals_sql});")

    SEED_PATH.write_text("\n".join(sql_lines) + "\n", encoding="utf-8")
    pdb_cnt = sum(1 for r in records if r["source_type"] == "PDB")
    af_cnt = sum(1 for r in records if r["source_type"] == "ALPHAFOLD")
    bar_cnt = sum(1 for r in records if r["relation_type"] == "BARCODE_GENE")
    print(f"\nDONE! Saved {len(records)} real curated structures (PDB={pdb_cnt}, AlphaFold={af_cnt}, BarcodeGene={bar_cnt}) across {len(seen_species)} species -> {SEED_PATH} ({SEED_PATH.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
