"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { Callout, DocHero, DocSection, Formula } from "./DocParts";

export default function MetodologiContent() {
  const { t } = useI18n();
  const TOC: Array<[string, string]> = [
    ["dna", t("Pencocokan sekuens DNA", "DNA sequence matching")],
    ["h3", t("Skala resolusi H3", "H3 resolution scale")],
    ["celah", t("Skor celah sampling", "Sampling gap score")],
    ["beta", t("β-diversitas Whittaker", "Whittaker β-diversity")],
    ["edna", t("Indeks komunitas eDNA", "eDNA community indices")],
    ["bioregion", t("Penetapan bioregion", "Bioregion assignment")],
  ];

  return (
    <>
      <DocHero
        eyebrow={t("Metodologi", "Methodology")}
        title={
          <>
            {t("Setiap angka punya rumus", "Every number has a formula")}
            <br />
            {t("dan asal-usul.", "and a source.")}
          </>
        }
        lead={t(
          "Cara BIO mencocokkan sekuens, membagi ruang, menghitung celah sampling, dan mengukur keanekaragaman.",
          "How BIO matches sequences, partitions space, scores sampling gaps, and measures diversity.",
        )}
      />

      <div className="mx-auto grid max-w-[1320px] gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[220px_1fr] lg:gap-16 lg:py-24">
        <nav aria-label={t("Daftar isi", "Contents")} className="hidden lg:block">
          <ul className="sticky top-24 space-y-1 border-l border-forest/[0.14]">
            {TOC.map(([id, label], i) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="-ml-px block border-l-2 border-transparent py-1.5 pl-4 text-[14px] font-medium text-forest/65 transition-colors hover:border-brand hover:text-brand"
                >
                  <span className="num-mono mr-2 text-[11px] text-forest/40">{String(i + 1).padStart(2, "0")}</span>
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 max-w-[820px]">
          <DocSection id="dna" n="01" title={t("Pencocokan sekuens DNA", "DNA sequence matching")}>
            <p>
              {t(
                "Kueri (FASTA atau DNA mentah, minimal 30 bp) dibersihkan ke huruf A, C, G, T, N. Tahap pertama menyaring kandidat dengan kemiripan k-mer (k = 6, indeks Jaccard); tahap kedua menyejajarkan kueri terhadap barkode kandidat dan menghitung identitas.",
                "The query (FASTA or raw DNA, at least 30 bp) is cleaned to A, C, G, T, N. The first stage prefilters candidates by k-mer similarity (k = 6, Jaccard index); the second aligns the query against candidate barcodes and computes identity.",
              )}
            </p>
            <Formula label="Identitas persen">
              {t("Identitas", "Identity")} = 100 × <i>n</i>
              <sub>{t("cocok", "match")}</sub> / <i>L</i>
              <sub>{t("sejajar", "aligned")}</sub>
            </Formula>
            <Formula label="Kandungan GC">
              GC% = 100 × (<i>n</i>
              <sub>G</sub> + <i>n</i>
              <sub>C</sub>) / (<i>n</i>
              <sub>A</sub> + <i>n</i>
              <sub>C</sub> + <i>n</i>
              <sub>G</sub> + <i>n</i>
              <sub>T</sub>) &nbsp;·&nbsp; {t("jendela 25 bp, langkah 10 bp", "25 bp window, 10 bp step")}
            </Formula>
            <p>
              {t(
                "Pencocokan hanya dilakukan terhadap barkode NCBI GenBank asli milik spesies katalog yang memilikinya. Sekuens dari takson di luar katalog hanya akan menghasilkan kecocokan terdekat beridentitas rendah, bukan identifikasi pasti.",
                "Matching runs only against the genuine NCBI GenBank barcodes of catalogue species that have one. A sequence from a taxon outside the catalogue yields only a low-identity nearest hit, not a definitive identification.",
              )}
            </p>
            <Callout>
              {t(
                "Untuk sampel fisik yang belum bersekuens, ajukan layanan sekuensing melalui ELSA BRIN (elsa.brin.go.id); lihat direktori laboratorium di Layanan Genom.",
                "For physical samples without a sequence, request sequencing through ELSA BRIN (elsa.brin.go.id); see the lab directory under Genomic services.",
              )}{" "}
              <Link href="/layanan-genom" className="font-semibold text-brand underline-offset-2 hover:underline">
                {t("Buka Layanan Genom", "Open Genomic services")}
              </Link>
            </Callout>
          </DocSection>

          <DocSection id="h3" n="02" title={t("Skala resolusi H3", "H3 resolution scale")}>
            <p>
              {t(
                "Catatan GBIF dipetakan ke sel heksagonal H3 agar kepadatan sampel dapat dibandingkan antarwilayah. BIO menyediakan dua resolusi.",
                "GBIF records are mapped to H3 hexagonal cells so sampling density can be compared across regions. BIO offers two resolutions.",
              )}
            </p>
            <div className="overflow-x-auto rounded-[6px] border border-forest/[0.14] bg-white">
              <table className="w-full min-w-[420px] text-left text-[14px]">
                <thead>
                  <tr className="border-b border-forest/[0.14] bg-canvas">
                    {[t("Resolusi", "Resolution"), t("Rerata luas sel", "Mean cell area"), t("Rerata sisi", "Mean edge"), t("Penggunaan", "Use")].map((h) => (
                      <th key={h} className="eyebrow px-4 py-3 font-normal text-forest/60">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="num-mono">
                  {[
                    ["R4", "≈ 1.770 km²", "≈ 22,6 km", t("Tinjauan nasional", "National overview")],
                    ["R5", "≈ 252,9 km²", "≈ 8,5 km", t("Bawaan", "Default")],
                  ].map((r) => (
                    <tr key={r[0]} className="border-b border-forest/[0.08] last:border-0">
                      {r.map((c, i) => (
                        <td key={i} className={`px-4 py-3 ${i === 3 ? "font-sans" : ""}`}>
                          {c}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DocSection>

          <DocSection id="celah" n="03" title={t("Skor celah sampling", "Sampling gap score")}>
            <p>
              {t(
                "Skor celah menaik bila jumlah catatan pada sel kecil dan bila sedikit spesies di sel itu yang punya barkode. Keduanya dihitung dari data nyata, tanpa sel buatan.",
                "The gap score rises when a cell holds few records and when few of its species have a barcode. Both are computed from real data, with no artificial cells.",
              )}
            </p>
            <Formula label="Skor celah">
              <i>G</i> = 0,72 × ( 1 − ln(<i>N</i> + 1) / ln(<i>N</i>
              <sub>{t("maks", "max")}</sub> + 1) ) + 0,28 × ( 1 − <i>B</i> / <i>S</i> )
            </Formula>
            <p>
              <i>N</i> {t("jumlah catatan sel", "records in the cell")}; <i>N</i>
              <sub>{t("maks", "max")}</sub> {t("maksimum pada resolusi yang sama", "maximum at the same resolution")}; <i>S</i>{" "}
              {t("jumlah spesies", "species count")}; <i>B</i> {t("spesies berbarkode", "species with a barcode")}.
              {t(" Tingkat: Kritis ≥ 0,72; Tinggi ≥ 0,52; Sedang ≥ 0,30; selain itu Rendah.", " Tiers: Critical ≥ 0.72; High ≥ 0.52; Moderate ≥ 0.30; otherwise Low.")}
            </p>
            <Callout>
              {t(
                "Skor bersifat relatif terhadap katalog BIO (120 spesies dan catatan GBIF miliknya), bukan terhadap seluruh data GBIF Indonesia. Sel berskor tinggi menandai prioritas sampling untuk spesies katalog, bukan bukti ketiadaan spesies.",
                "The score is relative to the BIO catalogue (120 species and their GBIF records), not to all GBIF Indonesia data. A high-scoring cell flags a sampling priority for catalogue species, not evidence that species are absent.",
              )}
            </Callout>
          </DocSection>

          <DocSection id="beta" n="04" title={t("β-diversitas Whittaker", "Whittaker β-diversity")}>
            <p>{t("Pergantian komposisi spesies antarbioregion dihitung dari daftar spesies per bioregion.", "Species turnover between bioregions is computed from per-bioregion species lists.")}</p>
            <Formula label="Beta Whittaker">
              β<sub>W</sub> = γ / ᾱ − 1 = (<i>S</i>
              <sub>1</sub> + <i>S</i>
              <sub>2</sub> − <i>a</i>) / ((<i>S</i>
              <sub>1</sub> + <i>S</i>
              <sub>2</sub>) / 2) − 1
            </Formula>
            <Formula label="Kemiripan Jaccard">
              <i>J</i> = <i>a</i> / (<i>S</i>
              <sub>1</sub> + <i>S</i>
              <sub>2</sub> − <i>a</i>)
            </Formula>
            <p>
              <i>S</i>
              <sub>1</sub>, <i>S</i>
              <sub>2</sub> {t("kekayaan spesies dua bioregion", "species richness of two bioregions")}; <i>a</i>{" "}
              {t("spesies bersama", "shared species")}. β<sub>W</sub> = 0 {t("berarti komposisi identik", "means identical composition")}.
            </p>
          </DocSection>

          <DocSection id="edna" n="05" title={t("Indeks komunitas eDNA", "eDNA community indices")}>
            <p>
              {t(
                "Dari tabel spesies dan jumlah baca, proporsi tiap takson dipakai untuk indeks berikut.",
                "From a table of species and read counts, each taxon's proportion feeds the indices below.",
              )}{" "}
              <i>p</i>
              <sub>i</sub> = <i>reads</i>
              <sub>i</sub> / Σ <i>reads</i>.
            </p>
            <Formula label="Shannon">
              <i>H′</i> = − Σ <i>p</i>
              <sub>i</sub> ln <i>p</i>
              <sub>i</sub>
            </Formula>
            <Formula label="Simpson">1 − <i>D</i> = 1 − Σ <i>p</i><sub>i</sub>²</Formula>
            <Formula label="Chao1">
              <i>S</i>
              <sub>chao1</sub> = <i>S</i>
              <sub>obs</sub> + <i>F</i>
              <sub>1</sub>(<i>F</i>
              <sub>1</sub> − 1) / (2(<i>F</i>
              <sub>2</sub> + 1))
            </Formula>
            <p>
              <i>F</i>
              <sub>1</sub>, <i>F</i>
              <sub>2</sub> {t("jumlah takson dengan tepat satu dan dua baca", "taxa seen exactly once and twice")}.
              {t(
                " Chao1 pada jumlah baca mentah adalah pendekatan kasar; baca tidak dinormalisasi antarsampel, sehingga kedalaman sekuensing memengaruhi kekayaan teramati.",
                " Chao1 on raw read counts is a rough approximation; reads are not normalised across samples, so sequencing depth affects observed richness.",
              )}
            </p>
          </DocSection>

          <DocSection id="bioregion" n="06" title={t("Penetapan bioregion", "Bioregion assignment")}>
            <p>
              {t(
                "Setiap catatan ditetapkan ke Sundaland (bujur < 118,2°BT), Wallacea (118,2°–130,8°BT), atau Sahul (≥ 130,8°BT). Ini aproksimasi berbasis bujur terhadap garis Wallace dan Lydekker, bukan poligon batas resmi.",
                "Each record is assigned to Sundaland (longitude < 118.2°E), Wallacea (118.2°–130.8°E), or Sahul (≥ 130.8°E). This is a longitude-based approximation of the Wallace and Lydekker lines, not an official boundary polygon.",
              )}
            </p>
            <p>
              {t("Asal setiap sumber data tercantum di ", "The origin of every data source is listed in ")}
              <Link href="/sumber-data" className="font-semibold text-brand underline-offset-2 hover:underline">
                {t("Sumber Data", "Data sources")}
              </Link>
              .
            </p>
          </DocSection>
        </div>
      </div>
    </>
  );
}
