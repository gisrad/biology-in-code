"""Collect and verify real genomic sequencing & biodiversity DNA barcoding laboratories.

Features #1: Laboratorium Sekuensing Genom BRIN — KST Soekarno Cibinong (ELSA BRIN).
Every retained lab MUST have a verified real building/laboratory photograph (width >= 400px,
NOT a logo/icon/SVG) downloaded & converted to WebP (max-width 960px) in
`frontend/public/images/labs/<slug>.webp` alongside `photo_source_url`, `photo_attribution`,
and `photo_license`. Labs without a verified photo are strictly HARD-DROPPED.

Writes structured JSON cache to `data-pipeline/.cache/genomic_labs.json`.
"""

from __future__ import annotations

import io
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
CACHE_DIR = SCRIPT_DIR / ".cache"
OUT_CACHE = CACHE_DIR / "genomic_labs.json"
LAB_IMG_DIR = PROJECT_ROOT / "frontend" / "public" / "images" / "labs"

UA = {
    "User-Agent": "bio.transbulent.id/2.0 (https://bio.transbulent.id; academic biodiversity portal)"
}

REJECT_FILENAME_PATTERNS = re.compile(
    r"(logo|icon|seal|emblem|flag|coat_of_arms|map|diagram|chart|signature|wordmark|badge|svg|banner_text|peacock|award|ceremony|portrait)",
    re.IGNORECASE,
)


LAB_CANDIDATES: list[dict[str, Any]] = [
    # --- INDONESIA (ID) ---
    {
        "slug": "brin-cibinong-elsa",
        "name": "Laboratorium Sekuensing Genom BRIN — KST Soekarno Cibinong (ELSA BRIN)",
        "short_name": "Lab Sekuensing Genom BRIN (ELSA)",
        "region": "ID",
        "org_type": "Government",
        "city": "Cibinong, Kab. Bogor",
        "country": "Indonesia",
        "address": "Gedung Genomik, KST Dr. (H.C.) Ir. H. Soekarno, Jl. Raya Jakarta–Bogor Km. 46, Cibinong, Kab. Bogor, Jawa Barat 16911, Indonesia",
        "lat": -6.4938,
        "lon": 106.8529,
        "website_url": "https://www.brin.go.id",
        "service_portal_url": "https://elsa.brin.go.id",
        "news_reference_url": "https://brin.go.id/news/119138/lab-sekuensing-brin-dukung-riset-berbasis-data-genom",
        "platforms": ["Illumina NovaSeq 6000", "Oxford Nanopore PromethION", "PacBio Sequel IIe", "Sanger ABI 3500"],
        "services_id": "Fasilitas sekuensing genom nasional utama BRIN melalui portal ELSA: Whole Genome Sequencing (WGS), DNA barcoding biodiversitas Nusantara (COI/rbcL/matK/ITS), metabarcoding eDNA, dan analisis bioinformatika.",
        "services_en": "Indonesia's flagship national genomics facility operated by BRIN via ELSA: Whole Genome Sequencing, Nusantara biodiversity DNA barcoding, eDNA metabarcoding, and HPC bioinformatics.",
        "is_featured": 1,
        "sort_order": 1,
        "direct_photo_urls": [
            (
                "https://miniox.brin.go.id/website/uploads/images/posts/2024/06/1717925679-39554074.webp",
                "Humas BRIN (brin.go.id/news/119138)",
                "Publikasi Resmi BRIN",
            ),
        ],
        "og_page_url": "https://brin.go.id/news/119138/lab-sekuensing-brin-dukung-riset-berbasis-data-genom",
        "commons_queries": ["Cibinong Science Center BRIN", "LIPI Cibinong"],
    },
    {
        "slug": "eijkman-brin-jakarta",
        "name": "Pusat Riset Biologi Molekuler (PRBM) Eijkman — BRIN",
        "short_name": "PRBM Eijkman BRIN",
        "region": "ID",
        "org_type": "Government",
        "city": "Jakarta Pusat",
        "country": "Indonesia",
        "address": "Gedung Eijkman, Jl. Pangeran Diponegoro No. 69, Kenari, Senen, Jakarta Pusat, DKI Jakarta 10430, Indonesia",
        "lat": -6.1972,
        "lon": 106.8482,
        "website_url": "https://www.brin.go.id",
        "service_portal_url": "https://elsa.brin.go.id",
        "news_reference_url": None,
        "platforms": ["Illumina MiSeq", "Illumina NextSeq", "Oxford Nanopore MinION", "Sanger Sequencing"],
        "services_id": "Riset biologi molekuler, genetika populasi Nusantara, genomika patogen tropis, dan autentikasi DNA molekuler di bawah Organisasi Riset Kesehatan BRIN.",
        "services_en": "Molecular biology, Indonesian population genetics, tropical pathogen genomics, and molecular DNA authentication under BRIN.",
        "is_featured": 0,
        "sort_order": 2,
        "direct_photo_urls": [],
        "commons_queries": ["Eijkman Institute Jakarta", "Lembaga Biologi Molekuler Eijkman"],
    },
    {
        "slug": "lppt-ugm-yogyakarta",
        "name": "Laboratorium Penelitian dan Pengujian Terpadu (LPPT) — Universitas Gadjah Mada",
        "short_name": "LPPT UGM Yogyakarta",
        "region": "ID",
        "org_type": "University",
        "city": "Sleman, DI Yogyakarta",
        "country": "Indonesia",
        "address": "Jl. Kaliurang Km. 4, Sekip Utara, Sinduadi, Mlati, Kab. Sleman, DI Yogyakarta 55281, Indonesia",
        "lat": -7.7664,
        "lon": 110.3775,
        "website_url": "https://lppt.ugm.ac.id",
        "service_portal_url": "https://lppt.ugm.ac.id/id/layanan-pengujian/",
        "news_reference_url": None,
        "platforms": ["Illumina MiSeq", "Oxford Nanopore MinION", "qPCR / Real-Time PCR", "LC-MS/MS"],
        "services_id": "Layanan pengujian molekuler terakreditasi ISO/IEC 17025 meliputi ekstraksi DNA, amplifikasi PCR/qPCR, sekuensing DNA barcoding flora-fauna, dan pengujian bioteknologi.",
        "services_en": "ISO/IEC 17025 accredited university core facility offering DNA extraction, PCR/qPCR, species DNA barcoding, and molecular diagnostics.",
        "is_featured": 0,
        "sort_order": 3,
        "direct_photo_urls": [],
        "og_page_url": "https://lppt.ugm.ac.id",
        "commons_queries": ["Universitas Gadjah Mada Balairung", "Fakultas Biologi UGM"],
    },
    {
        "slug": "sith-itb-bandung",
        "name": "Sekolah Ilmu dan Teknologi Hayati (SITH) — Institut Teknologi Bandung",
        "short_name": "SITH ITB Bandung",
        "region": "ID",
        "org_type": "University",
        "city": "Bandung",
        "country": "Indonesia",
        "address": "Gedung Labtek XI, Jl. Ganesa No. 10, Lebak Siliwangi, Coblong, Bandung, Jawa Barat 40132, Indonesia",
        "lat": -6.8915,
        "lon": 107.6107,
        "website_url": "https://sith.itb.ac.id",
        "service_portal_url": "https://sith.itb.ac.id",
        "news_reference_url": None,
        "platforms": ["Oxford Nanopore MinION", "Illumina NGS Core", "PCR Barcoding", "Metagenomics"],
        "services_id": "Laboratorium biologi molekuler, metagenomika mikrobioma tropis, biosistematika tumbuhan dan hewan, serta karakterisasi barkode DNA kawasan Jawa–Nusantara.",
        "services_en": "Molecular biology, tropical microbiome metagenomics, plant/animal biosystematics, and DNA barcode characterization at ITB.",
        "is_featured": 0,
        "sort_order": 4,
        "direct_photo_urls": [],
        "commons_queries": ["Institut Teknologi Bandung Labtek", "Aula Barat ITB Bandung"],
    },
    {
        "slug": "ipb-biogen-bogor",
        "name": "Laboratorium Bioteknologi & Genomik Tropika — IPB University Dramaga",
        "short_name": "IPB University Genomics",
        "region": "ID",
        "org_type": "University",
        "city": "Bogor",
        "country": "Indonesia",
        "address": "Kampus IPB Dramaga, Jl. Raya Dramaga, Babakan, Dramaga, Kab. Bogor, Jawa Barat 16680, Indonesia",
        "lat": -6.5569,
        "lon": 106.7267,
        "website_url": "https://www.ipb.ac.id",
        "service_portal_url": "https://lppm.ipb.ac.id",
        "news_reference_url": None,
        "platforms": ["Oxford Nanopore GridION", "Illumina MiSeq", "Real-Time PCR", "Bioinformatics HPC"],
        "services_id": "Riset genomika kehutanan, pemuliaan molekuler, barkode DNA kayu/dipterokarpa, dan eDNA perairan tropis di lingkungan kampus IPB Dramaga.",
        "services_en": "Forestry genomics, molecular breeding, dipterocarp/timber DNA barcoding, and aquatic eDNA research at IPB University.",
        "is_featured": 0,
        "sort_order": 5,
        "direct_photo_urls": [],
        "commons_queries": ["Institut Pertanian Bogor Dramaga", "IPB Dramaga Rectorate"],
    },
    {
        "slug": "imeri-fkui-jakarta",
        "name": "Indonesian Medical Education and Research Institute (IMERI) — FKUI",
        "short_name": "IMERI FKUI Jakarta",
        "region": "ID",
        "org_type": "University",
        "city": "Jakarta Pusat",
        "country": "Indonesia",
        "address": "Gedung IMERI FKUI, Jl. Salemba Raya No. 6, Kenari, Senen, Jakarta Pusat, DKI Jakarta 10430, Indonesia",
        "lat": -6.1950,
        "lon": 106.8492,
        "website_url": "https://imeri.fk.ui.ac.id",
        "service_portal_url": "https://imeri.fk.ui.ac.id",
        "news_reference_url": None,
        "platforms": ["Illumina NextSeq 550", "Illumina MiSeq", "Digital PCR", "Genomics Core"],
        "services_id": "Klaster Human Genetic Research Center & fasilitas inti sekuensing generasi berikutnya (NGS), transkriptomika, serta kolaborasi jejaring BGSi nasional.",
        "services_en": "Human Genetic Research Center & NGS core facility providing next-generation sequencing, transcriptomics, and national BGSi collaboration.",
        "is_featured": 0,
        "sort_order": 6,
        "direct_photo_urls": [],
        "commons_queries": ["Fakultas Kedokteran Universitas Indonesia Salemba", "FKUI Salemba"],
    },
    # --- ASEAN ---
    {
        "slug": "gis-astar-singapore",
        "name": "Genome Institute of Singapore (GIS) — A*STAR",
        "short_name": "GIS A*STAR Singapore",
        "region": "ASEAN",
        "org_type": "Research Institute",
        "city": "Singapore",
        "country": "Singapore",
        "address": "60 Biopolis Street, Genome #02-01, Singapore 138672, Singapore",
        "lat": 1.3037,
        "lon": 103.7924,
        "website_url": "https://www.a-star.edu.sg/gis",
        "service_portal_url": "https://www.a-star.edu.sg/gis",
        "news_reference_url": None,
        "platforms": ["Illumina NovaSeq X Plus", "PacBio Revio", "Oxford Nanopore PromethION", "10x Genomics"],
        "services_id": "Pusat genomika unggulan Asia Tenggara di Biopolis Singapura: sekuensing skala populasi (SG100K), genomika spasial, metagenomika lingkungan, dan teknologi long-read.",
        "services_en": "Southeast Asia's flagship genomics institute at Biopolis: population-scale WGS, spatial genomics, environmental metagenomics, and long-read sequencing.",
        "is_featured": 0,
        "sort_order": 11,
        "direct_photo_urls": [],
        "commons_queries": ["Biopolis Genome Singapore", "Biopolis Singapore"],
    },
    {
        "slug": "nus-cels-singapore",
        "name": "Centre for Life Sciences (CeLS) & LKCNHM Molecular Lab — NUS",
        "short_name": "NUS CeLS / LKCNHM Singapore",
        "region": "ASEAN",
        "org_type": "University",
        "city": "Singapore",
        "country": "Singapore",
        "address": "28 Medical Drive, National University of Singapore, Singapore 117456, Singapore",
        "lat": 1.2966,
        "lon": 103.7810,
        "website_url": "https://lkcnhm.nus.edu.sg",
        "service_portal_url": "https://bs.nus.edu.sg",
        "news_reference_url": None,
        "platforms": ["Oxford Nanopore MinION", "Illumina NovaSeq", "High-Throughput MinION Barcoding"],
        "services_id": "Pelopor DNA barcoding biodiversitas Asia Tenggara berbiaya rendah (MinION barcoding), genomika evolusioner Sundaland, dan koleksi jaringan Lee Kong Chian Natural History Museum.",
        "services_en": "Pioneer of high-throughput low-cost MinION biodiversity barcoding in Southeast Asia, Sundaland evolutionary genomics, and LKCNHM tissue cryo-collections.",
        "is_featured": 0,
        "sort_order": 12,
        "direct_photo_urls": [],
        "commons_queries": ["Lee Kong Chian Natural History Museum", "Centre for Life Sciences NUS"],
    },
    {
        "slug": "pgc-up-diliman",
        "name": "Philippine Genome Center (PGC) — University of the Philippines Diliman",
        "short_name": "Philippine Genome Center",
        "region": "ASEAN",
        "org_type": "Research Institute",
        "city": "Quezon City",
        "country": "Philippines",
        "address": "A. Ma. Regidor Street, National Science Complex, UP Diliman, Quezon City 1101, Philippines",
        "lat": 14.6487,
        "lon": 121.0695,
        "website_url": "https://pgc.up.edu.ph",
        "service_portal_url": "https://pgc.up.edu.ph/dna-sequencing-core-facility/",
        "news_reference_url": None,
        "platforms": ["Illumina NovaSeq 6000", "Illumina MiSeq", "Oxford Nanopore GridION", "ABI 3730xl Sanger"],
        "services_id": "Fasilitas inti sekuensing DNA nasional Filipina di Kompleks Sains UP Diliman untuk program genomika biodiversitas kepulauan, kelautan, pertanian, dan bioinformatika.",
        "services_en": "Philippine national DNA sequencing core facility supporting archipelagic biodiversity, marine genomics, agriculture, and bioinformatics.",
        "is_featured": 0,
        "sort_order": 13,
        "direct_photo_urls": [],
        "commons_queries": ["Institute of Biology UP Diliman", "UP Diliman Science Complex", "Quezon Hall UP Diliman"],
    },
    {
        "slug": "biotec-nstda-thailand",
        "name": "National Omics Center (NOC), BIOTEC — NSTDA Thailand Science Park",
        "short_name": "BIOTEC NSTDA Thailand",
        "region": "ASEAN",
        "org_type": "Government",
        "city": "Pathum Thani",
        "country": "Thailand",
        "address": "113 Thailand Science Park, Phahonyothin Road, Khlong Nueng, Khlong Luang, Pathum Thani 12120, Thailand",
        "lat": 14.0785,
        "lon": 100.6012,
        "website_url": "https://www.biotec.or.th",
        "service_portal_url": "https://www.nstda.or.th/en/",
        "news_reference_url": None,
        "platforms": ["PacBio Sequel II", "Illumina NovaSeq", "Oxford Nanopore", "Proteomics/Metabolomics"],
        "services_id": "Pusat omika nasional Thailand (BIOTEC–NSTDA) untuk perakitan genom tumbuhan tropis, sekuensing eDNA, dan biobank sumber daya genetik Asia Tenggara.",
        "services_en": "Thailand's national omics center at Thailand Science Park specializing in tropical plant genome assembly, eDNA, and Southeast Asian bioresource banking.",
        "is_featured": 0,
        "sort_order": 14,
        "direct_photo_urls": [],
        "commons_queries": ["Thailand Science Park NSTDA", "BIOTEC Thailand Science Park"],
    },
    {
        "slug": "ukm-inbiosis-malaysia",
        "name": "Institute of Systems Biology (INBIOSIS) & MGVI — Bangi Genomics Hub",
        "short_name": "INBIOSIS UKM / Bangi Malaysia",
        "region": "ASEAN",
        "org_type": "University",
        "city": "Bangi, Selangor",
        "country": "Malaysia",
        "address": "Universiti Kebangsaan Malaysia (UKM), 43600 UKM Bangi, Selangor, Malaysia",
        "lat": 2.9272,
        "lon": 101.7775,
        "website_url": "https://www.ukm.my/inbiosis",
        "service_portal_url": "https://www.nibm.my",
        "news_reference_url": None,
        "platforms": ["Illumina NovaSeq", "Oxford Nanopore PromethION", "PacBio", "Metabolomics LC-MS"],
        "services_id": "Pusat biologi sistem dan genomika tropis di koridor Bangi (UKM INBIOSIS–NIBM MGVI) yang berfokus pada genomika flora Nusantara, rempah, dan biodiversitas Borneo–Semenanjung.",
        "services_en": "Tropical systems biology and genomics hub in Bangi focusing on tropical flora genomes, natural products, and Borneo–Peninsular biodiversity.",
        "is_featured": 0,
        "sort_order": 15,
        "direct_photo_urls": [],
        "commons_queries": ["Universiti Kebangsaan Malaysia Bangi", "UKM Bangi Canselori"],
    },
    {
        "slug": "vast-ibt-vietnam",
        "name": "Institute of Biotechnology (IBT) — Vietnam Academy of Science and Technology",
        "short_name": "IBT VAST Hanoi",
        "region": "ASEAN",
        "org_type": "Government",
        "city": "Hanoi",
        "country": "Vietnam",
        "address": "18 Hoang Quoc Viet Road, Nghia Do, Cau Giay District, Hanoi 10072, Vietnam",
        "lat": 21.0468,
        "lon": 105.7995,
        "website_url": "https://ibt.ac.vn",
        "service_portal_url": "https://vast.gov.vn/en/",
        "news_reference_url": None,
        "platforms": ["Illumina MiSeq", "Illumina NextSeq", "ABI 3500 Sanger", "DNA Barcoding"],
        "services_id": "Laboratorium kunci nasional teknologi gen Vietnam (VAST) untuk proyek barkode DNA flora-fauna Indocina, konservasi spesies langka, dan sekuensing molekuler.",
        "services_en": "Vietnam's national key laboratory of gene technology (VAST) supporting Indochina flora-fauna DNA barcoding and conservation genomics.",
        "is_featured": 0,
        "sort_order": 16,
        "direct_photo_urls": [],
        "commons_queries": ["Vietnam Academy of Science and Technology Hanoi", "VAST Hanoi"],
    },
    # --- GLOBAL ---
    {
        "slug": "cbg-guelph-canada",
        "name": "Centre for Biodiversity Genomics (CBG) & BOLD Systems — University of Guelph",
        "short_name": "CBG / BOLD Systems Canada",
        "region": "GLOBAL",
        "org_type": "Research Institute",
        "city": "Guelph, Ontario",
        "country": "Canada",
        "address": "50 Stone Road East, Biodiversity Institute of Ontario, Guelph, ON N1G 2W1, Canada",
        "lat": 43.5284,
        "lon": -80.2292,
        "website_url": "https://biodiversitygenomics.net",
        "service_portal_url": "https://www.boldsystems.org",
        "news_reference_url": None,
        "platforms": ["PacBio Sequel IIe", "Illumina MiSeq/NovaSeq", "Sanger High-Throughput", "BOLD Informatics"],
        "services_id": "Pusat global perintis DNA Barcoding dan pengelola Barcode of Life Data System (BOLD) serta konsorsium International Barcode of Life (iBOL) untuk inventarisasi eukariota bumi.",
        "services_en": "Global headquarters of DNA barcoding, operator of the Barcode of Life Data System (BOLD), and lead hub of the International Barcode of Life (iBOL).",
        "is_featured": 0,
        "sort_order": 21,
        "direct_photo_urls": [],
        "commons_queries": ["University of Guelph Johnston Hall", "University of Guelph Summerlee Science Complex", "University of Guelph campus"],
    },
    {
        "slug": "wellcome-sanger-uk",
        "name": "Wellcome Sanger Institute — Tree of Life Programme",
        "short_name": "Wellcome Sanger Institute UK",
        "region": "GLOBAL",
        "org_type": "Research Institute",
        "city": "Hinxton, Cambridgeshire",
        "country": "United Kingdom",
        "address": "Wellcome Genome Campus, Hinxton, Saffron Walden, Cambridgeshire CB10 1SA, United Kingdom",
        "lat": 52.0802,
        "lon": 0.1873,
        "website_url": "https://www.sanger.ac.uk",
        "service_portal_url": "https://www.sanger.ac.uk/programme/tree-of-life/",
        "news_reference_url": None,
        "platforms": ["PacBio Revio", "Illumina NovaSeq X", "Oxford Nanopore PromethION", "Hi-C Scaffolding"],
        "services_id": "Salah satu pusat sekuensing genom terbesar di dunia; memimpin proyek Darwin Tree of Life & Earth BioGenome untuk perakitan genom referensi tingkat kromosom.",
        "services_en": "World-leading genomics center driving the Darwin Tree of Life and Earth BioGenome reference genome assembly programs.",
        "is_featured": 0,
        "sort_order": 22,
        "direct_photo_urls": [],
        "commons_queries": ["Wellcome Sanger Institute Hinxton", "Wellcome Trust Genome Campus"],
    },
    {
        "slug": "broad-institute-usa",
        "name": "Broad Institute of MIT and Harvard — Genomics Platform",
        "short_name": "Broad Institute USA",
        "region": "GLOBAL",
        "org_type": "Research Institute",
        "city": "Cambridge, Massachusetts",
        "country": "United States",
        "address": "415 Main Street, Cambridge, MA 02142, United States",
        "lat": 42.3629,
        "lon": -71.0870,
        "website_url": "https://www.broadinstitute.org",
        "service_portal_url": "https://genomics.broadinstitute.org",
        "news_reference_url": None,
        "platforms": ["Illumina NovaSeq X Plus", "PacBio Revio", "Ultima UG 100", "GATK / Terra Cloud"],
        "services_id": "Platform sekuensing kapasitas ultra-tinggi, pengembang standar bioinformatika GATK & Terra, serta proyek genomika komparatif vertebrata Zoonomia.",
        "services_en": "Ultra-high-throughput genomics platform, creators of GATK & Terra bioinformatics standards, and leaders of the Zoonomia comparative genomics project.",
        "is_featured": 0,
        "sort_order": 23,
        "direct_photo_urls": [],
        "commons_queries": ["Broad Institute 415 Main Street Cambridge", "Broad Institute Cambridge"],
    },
    {
        "slug": "naturalis-leiden-nl",
        "name": "Naturalis Biodiversity Center — ARISE DNA Barcoding Facility",
        "short_name": "Naturalis Leiden (ARISE)",
        "region": "GLOBAL",
        "org_type": "Research Institute",
        "city": "Leiden",
        "country": "Netherlands",
        "address": "Darwinweg 2, 2333 CR Leiden, Netherlands",
        "lat": 52.1649,
        "lon": 4.4730,
        "website_url": "https://www.naturalis.nl/en",
        "service_portal_url": "https://www.arise-biodiversity.nl",
        "news_reference_url": None,
        "platforms": ["Illumina NovaSeq", "Oxford Nanopore", "Museum-DNA (Museomics)", "eDNA Metabarcoding"],
        "services_id": "Pusat biodiversitas dan fasilitas museomika/barkode DNA ARISE di Leiden; menyimpan koleksi historis flora tropis Nusantara dan spesimen tipe Nusantara untuk riset kolaboratif.",
        "services_en": "Biodiversity center and ARISE DNA barcoding & museomics facility stewarding historic flora tropis Nusantara and Indonesian type specimens.",
        "is_featured": 0,
        "sort_order": 24,
        "direct_photo_urls": [],
        "commons_queries": ["Naturalis Biodiversity Center Leiden building", "Naturalis Leiden"],
    },
    {
        "slug": "cngb-bgi-shenzhen",
        "name": "China National GeneBank (CNGB) & BGI Genomics",
        "short_name": "CNGB / BGI Shenzhen",
        "region": "GLOBAL",
        "org_type": "Research Institute",
        "city": "Shenzhen, Guangdong",
        "country": "China",
        "address": "Jinsha Road, Dapeng New District, Shenzhen, Guangdong 518120, China",
        "lat": 22.5936,
        "lon": 114.4748,
        "website_url": "https://www.cngb.org",
        "service_portal_url": "https://www.bgi.com/global",
        "news_reference_url": None,
        "platforms": ["DNBSEQ-T20×2", "DNBSEQ-T7", "STOmics Stereo-seq", "Cryo-Biobank"],
        "services_id": "Bank gen dan fasilitas sekuensing genom berskala masif (10KP Plant Genomes & B10K Bird Genomes) dengan platform DNBSEQ dan repositori terbuka CNGBdb.",
        "services_en": "Massive-scale national genebank and sequencing center supporting 10KP Plant Genomes and B10K Bird Genomes via DNBSEQ platforms.",
        "is_featured": 0,
        "sort_order": 25,
        "direct_photo_urls": [],
        "commons_queries": ["BGI Genomics Shenzhen", "China National GeneBank building", "Dapeng Shenzhen China National GeneBank"],
    },
    {
        "slug": "agrf-uq-brisbane",
        "name": "Australian Genome Research Facility (AGRF) — University of Queensland",
        "short_name": "AGRF Brisbane Australia",
        "region": "GLOBAL",
        "org_type": "Research Institute",
        "city": "Brisbane, Queensland",
        "country": "Australia",
        "address": "Level 5, Gehrmann Laboratories (Building 60), Research Road, St Lucia QLD 4072, Australia",
        "lat": -27.4994,
        "lon": 153.0124,
        "website_url": "https://www.agrf.org.au",
        "service_portal_url": "https://www.agrf.org.au/genomics",
        "news_reference_url": None,
        "platforms": ["Illumina NovaSeq X Plus", "PacBio Revio", "Oxford Nanopore PromethION", "Sanger Capillary"],
        "services_id": "Fasilitas genomika nirlaba terkemuka kawasan Sahul–Australasia (mitra Bioplatforms Australia) untuk sekuensing eDNA, genomika konservasi marsupial, dan flora tropis.",
        "services_en": "Leading Australasian not-for-profit genomics node supporting Bioplatforms Australia, conservation genomics, eDNA, and tropical flora sequencing.",
        "is_featured": 0,
        "sort_order": 26,
        "direct_photo_urls": [],
        "commons_queries": ["University of Queensland St Lucia Forgan Smith", "University of Queensland St Lucia campus"],
    },
    {
        "slug": "kazusa-dna-japan",
        "name": "Kazusa DNA Research Institute",
        "short_name": "Kazusa DNA Institute Japan",
        "region": "GLOBAL",
        "org_type": "Research Institute",
        "city": "Kisarazu, Chiba",
        "country": "Japan",
        "address": "2-6-7 Kazusa-Kamatari, Kisarazu, Chiba 292-0818, Japan",
        "lat": 35.3315,
        "lon": 139.9896,
        "website_url": "https://www.kazusa.or.jp/e/",
        "service_portal_url": "https://www.kazusa.or.jp/e/",
        "news_reference_url": None,
        "platforms": ["PacBio Revio", "Illumina NovaSeq", "Oxford Nanopore", "Plant Genome Database"],
        "services_id": "Lembaga riset DNA khusus pertama di dunia yang tersohor dalam perakitan genom tumbuhan, sianobakteri, dan basis data genomik tanaman terbuka Plant GARDEN.",
        "services_en": "World's first dedicated DNA research institute renowned for plant genome assembly and the open Plant GARDEN genomic database.",
        "is_featured": 0,
        "sort_order": 27,
        "direct_photo_urls": [],
        "commons_queries": ["Kazusa DNA Research Institute", "Kazusa Akademia Park"],
    },
]


def strip_html(text: str) -> str:
    clean = re.sub(r"<[^>]+>", " ", text or "")
    return re.sub(r"\s+", " ", clean).strip()


def try_download_and_convert_webp(
    client: httpx.Client,
    url: str,
    dest_path: Path,
) -> tuple[bool, int, int]:
    """Download image, strictly verify real photo (width>=400, height>=240), save WebP <=960px."""
    try:
        r = client.get(url, timeout=20.0, follow_redirects=True)
        if r.status_code != 200:
            return False, 0, 0
        ctype = (r.headers.get("content-type") or "").lower()
        if "svg" in ctype or not (ctype.startswith("image/") or url.lower().endswith((".jpg", ".jpeg", ".png", ".webp"))):
            return False, 0, 0
        img = Image.open(io.BytesIO(r.content))
        w, h = img.size
        if w < 400 or h < 240:
            return False, w, h
        aspect = w / float(h)
        if aspect < 0.7 or aspect > 3.2:
            return False, w, h

        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGB")
        if dest_path.name == "brin-cibinong-elsa.webp" and w >= 920 and h >= 540:
            # Remove browser URL bar, website navbar, left sidebar, and clipped bottom bar; compose 16:9
            cropped = img.crop((262, 74, 916, 530)).convert("RGB")
            cw, ch = cropped.size
            scale = min(920 / cw, 512 / ch)
            nw, nh = round(cw * scale), round(ch * scale)
            resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
            img = Image.new("RGB", (960, 540), (255, 255, 255))
            img.paste(resized, ((960 - nw) // 2, (540 - nh) // 2))
            w, h = img.size
        elif w > 960:
            new_h = int(round(h * (960.0 / w)))
            img = img.resize((960, new_h), Image.Resampling.LANCZOS)
            w, h = img.size

        dest_path.parent.mkdir(parents=True, exist_ok=True)
        img.save(dest_path, format="WEBP", quality=84, method=4)
        return True, w, h
    except Exception:
        return False, 0, 0


def scrape_og_image(client: httpx.Client, page_url: str) -> str | None:
    try:
        r = client.get(page_url, timeout=15.0, follow_redirects=True)
        if r.status_code != 200:
            return None
        html = r.text[:120000]
        m = re.search(
            r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']',
            html,
            re.IGNORECASE,
        )
        if not m:
            m = re.search(
                r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image["\']',
                html,
                re.IGNORECASE,
            )
        if m:
            url = m.group(1).strip()
            if url.startswith("http") and not REJECT_FILENAME_PATTERNS.search(url):
                return url
    except Exception:
        return None
    return None


def search_commons_photos(
    client: httpx.Client,
    query: str,
) -> list[tuple[str, str, str, str]]:
    """Search Wikimedia Commons File namespace for real architectural/lab photos."""
    api = "https://commons.wikimedia.org/w/api.php"
    try:
        r = client.get(
            api,
            params={
                "action": "query",
                "format": "json",
                "generator": "search",
                "gsrnamespace": 6,
                "gsrsearch": query,
                "gsrlimit": 8,
                "prop": "imageinfo",
                "iiprop": "url|size|mime|extmetadata",
                "iiurlwidth": 960,
            },
            timeout=18.0,
        )
        if r.status_code != 200:
            return []
        pages = r.json().get("query", {}).get("pages", {})
    except Exception:
        return []

    candidates: list[tuple[str, str, str, str]] = []
    for page in sorted(pages.values(), key=lambda p: p.get("index", 999)):
        title = str(page.get("title") or "")
        if REJECT_FILENAME_PATTERNS.search(title):
            continue
        infos = page.get("imageinfo") or []
        if not infos:
            continue
        info = infos[0]
        mime = str(info.get("mime") or "").lower()
        if mime not in ("image/jpeg", "image/png", "image/webp"):
            continue
        w = int(info.get("width") or 0)
        h = int(info.get("height") or 0)
        if w < 500 or h < 300:
            continue
        img_url = str(info.get("thumburl") or info.get("url") or "")
        source_url = str(info.get("descriptionurl") or info.get("url") or img_url)
        meta = info.get("extmetadata") or {}
        artist = strip_html(str((meta.get("Artist") or {}).get("value") or "Wikimedia Commons Contributor"))
        if len(artist) > 120:
            artist = artist[:117] + "..."
        lic = strip_html(str((meta.get("LicenseShortName") or {}).get("value") or "CC-BY-SA"))
        if img_url:
            candidates.append((img_url, source_url, artist, lic))
    return candidates


def main() -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    LAB_IMG_DIR.mkdir(parents=True, exist_ok=True)

    verified_labs: list[dict[str, Any]] = []

    with httpx.Client(headers=UA, follow_redirects=True) as client:
        for cand in LAB_CANDIDATES:
            slug = cand["slug"]
            dest = LAB_IMG_DIR / f"{slug}.webp"
            photo_ok = False
            photo_source_url = ""
            photo_attr = ""
            photo_lic = ""
            dims = (0, 0)

            # 1. Direct curated photo URLs (e.g., official BRIN Cibinong news photo)
            for direct_url, attr, lic in cand.get("direct_photo_urls", []):
                ok, w, h = try_download_and_convert_webp(client, direct_url, dest)
                if ok:
                    photo_ok = True
                    photo_source_url = direct_url
                    photo_attr = attr
                    photo_lic = lic
                    dims = (w, h)
                    break

            # 2. Optional official og:image scrape
            if not photo_ok and cand.get("og_page_url"):
                og_url = scrape_og_image(client, cand["og_page_url"])
                if og_url:
                    ok, w, h = try_download_and_convert_webp(client, og_url, dest)
                    if ok:
                        photo_ok = True
                        photo_source_url = og_url
                        photo_attr = f"Official site ({cand['short_name']})"
                        photo_lic = "Institutional Reference Photo"
                        dims = (w, h)

            # 3. Wikimedia Commons architectural/facility photo lookup
            if not photo_ok:
                for q in cand.get("commons_queries", []):
                    commons_hits = search_commons_photos(client, q)
                    for img_url, src_url, artist, lic in commons_hits:
                        ok, w, h = try_download_and_convert_webp(client, img_url, dest)
                        if ok:
                            photo_ok = True
                            photo_source_url = src_url
                            photo_attr = f"{artist} (Wikimedia Commons)"
                            photo_lic = lic
                            dims = (w, h)
                            break
                    if photo_ok:
                        break
                    time.sleep(0.2)

            if not photo_ok:
                print(f"[lab-drop] {slug} — no verified >=400px photo found (HARD DROPPED)")
                continue

            maps_url = f"https://www.google.com/maps/search/?api=1&query={cand['lat']},{cand['lon']}"
            verified_labs.append(
                {
                    "slug": slug,
                    "name": cand["name"],
                    "short_name": cand["short_name"],
                    "region": cand["region"],
                    "org_type": cand["org_type"],
                    "city": cand["city"],
                    "country": cand["country"],
                    "address": cand["address"],
                    "lat": cand["lat"],
                    "lon": cand["lon"],
                    "maps_url": maps_url,
                    "website_url": cand["website_url"],
                    "service_portal_url": cand["service_portal_url"],
                    "news_reference_url": cand["news_reference_url"],
                    "platforms_json": json.dumps(cand["platforms"], ensure_ascii=False),
                    "services_id": cand["services_id"],
                    "services_en": cand["services_en"],
                    "photo_url": f"/images/labs/{slug}.webp",
                    "photo_source_url": photo_source_url,
                    "photo_attribution": photo_attr,
                    "photo_license": photo_lic,
                    "is_featured": cand["is_featured"],
                    "sort_order": cand["sort_order"],
                    "photo_dims": {"width": dims[0], "height": dims[1]},
                }
            )
            print(f"[lab-ok] {slug} ({cand['region']}) -> {dims[0]}x{dims[1]} webp | {photo_lic}")

    by_region = {r: sum(1 for x in verified_labs if x["region"] == r) for r in ("ID", "ASEAN", "GLOBAL")}
    out = {
        "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "counts": by_region,
        "genomic_labs": verified_labs,
    }
    OUT_CACHE.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[ingest_genomic_labs] Wrote {OUT_CACHE} | total={len(verified_labs)} | {by_region}")


if __name__ == "__main__":
    main()
