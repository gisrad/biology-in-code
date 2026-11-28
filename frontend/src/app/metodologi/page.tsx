import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/landing/Footer";
import CouplingDocs from "@/components/landing/CouplingDocs";

export const metadata: Metadata = {
  title: "Metodologi",
  description:
    "Penyejajaran FASTA, skala resolusi H3, skor Dark-Spot, β-diversitas Whittaker, indeks Shannon, Simpson, Bray-Curtis, dan asal data BIO transbulent.id.",
};

const TOC = [
  ["fasta", "Penyejajaran FASTA"],
  ["h3", "Skala resolusi H3"],
  ["darkspot", "Skor Dark-Spot"],
  ["beta", "β-diversitas"],
  ["eDNA", "Indeks komunitas eDNA"],
  ["provenans", "Asal data"],
  ["kopling", "API kopling"],
];

function Formula({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <figure className="my-5 overflow-x-auto rounded-[6px] border border-forest/[0.14] bg-white px-5 py-4">
      <div className="num-mono whitespace-nowrap text-[15px] text-forest" role="math" aria-label={label}>
        {children}
      </div>
    </figure>
  );
}

function Section({ id, n, title, children }: { id: string; n: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-forest/[0.14] py-12 first:border-t-0 first:pt-0">
      <p className="eyebrow mb-2 text-brand">{n}</p>
      <h2 className="text-[clamp(1.6rem,2.6vw,2.15rem)] font-bold leading-tight">{title}</h2>
      <div className="mt-5 space-y-4 text-[16px] leading-[1.7] text-forest/80">{children}</div>
    </section>
  );
}

const PROVENANCE: Array<[string, string, string, string]> = [
  ["Rekaman okurensi", "Baseline deterministik buatan pipeline (is_curated_baseline = true); koordinat dibatasi daratan dan rentang elevasi takson", "Bukan unduhan mentah GBIF", "curated_geoparquet"],
  ["Okurensi langsung", "GBIF, country=ID, diminta saat kueri", "Langsung; ditandai terpisah", "hybrid_live_curated"],
  ["Barkode rujukan", "Sekuens 240 bp sintetis dengan motif primer khas penanda; aksesi dan BOLD BIN berupa placeholder", "Ilustratif; bukan catatan GenBank/BOLD", "curated_barcode_library"],
  ["Status IUCN", "Kategori IUCN Red List yang disalin ke berkas takson", "Kurasi; bisa tertinggal dari rilis terbaru", "curated_geoparquet"],
  ["Sifat fungsional flora", "Nilai acuan sifat TRY (akar, kerapatan kayu, SLA)", "Kurasi; hanya Plantae", "curated_geoparquet"],
  ["Sel Dark-Spot", "Diturunkan dari okurensi baseline per sel H3, ditambah sel perbatasan sintetis", "Prioritas relatif; sel sintetis ditandai is_synthetic", "curated_geoparquet"],
  ["Contoh eDNA", "Berkas contoh DAS Bompon & Progo", "Contoh demonstrasi; unggah CSV sendiri untuk analisis nyata", "—"],
  ["Garis biogeografi", "Wallace (1859), Lydekker (1896), Weber (1902)", "Aproksimasi skematis dari literatur", "—"],
];

export default function MetodologiPage() {
  return (
    <>
      <Navbar />
      <main>
        <header className="mx-auto max-w-[1320px] px-3 pt-3 sm:px-5 sm:pt-4">
          <div className="relative overflow-hidden rounded-[10px] bg-forest px-6 py-14 text-white sm:px-10 lg:px-14 lg:py-20">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{ background: "radial-gradient(55% 80% at 85% 10%, rgba(4,120,87,0.5), transparent 70%)" }}
            />
            <div aria-hidden className="coord-grid pointer-events-none absolute inset-0 opacity-60" />
            <div className="relative max-w-3xl">
              <p className="eyebrow mb-5 text-jade">Metodologi</p>
              <h1 className="text-[clamp(2.5rem,5vw,3.5rem)] font-bold leading-[1.0]">
                Setiap angka punya rumus
                <br />
                dan asal-usul.
              </h1>
              <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-white/75">
                Cara BIO mencocokkan sekuens, membagi ruang, menghitung prioritas survei, dan mengukur
                keanekaragaman.
              </p>
            </div>
          </div>
        </header>

        <div className="mx-auto grid max-w-[1320px] gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[220px_1fr] lg:gap-16 lg:py-24">
          <nav aria-label="Daftar isi" className="hidden lg:block">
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
            <Section id="fasta" n="01" title="Penyejajaran FASTA">
              <p>
                Sekuens kueri divalidasi (huruf A, C, G, T, N), lalu disejajarkan secara lokal
                (Smith–Waterman) terhadap setiap barkode rujukan dengan skor kecocokan +2, ketidakcocokan
                −1, pembukaan celah −3, dan perpanjangan celah −1.
              </p>
              <Formula label="Identitas persen">
                Identitas = 100 × <i>n</i>
                <sub>cocok</sub> / <i>L</i>
                <sub>sejajar</sub>
              </Formula>
              <Formula label="Skor bit dan E-value">
                <i>S′</i> = (λ<i>S</i> − ln <i>K</i>) / ln 2 &nbsp;&nbsp;·&nbsp;&nbsp; <i>E</i> = <i>m</i> · <i>n</i> · 2
                <sup>−<i>S′</i></sup>
              </Formula>
              <p>
                <i>S</i> adalah skor mentah, <i>m</i> dan <i>n</i> panjang kueri dan rujukan.
                Pencocokan hanya sahih terhadap pustaka rujukan yang dimuat; sekuens dari takson di luar
                pustaka akan mengembalikan kecocokan terdekat dengan identitas rendah, bukan identifikasi
                pasti.
              </p>
              <p className="rounded-[6px] border-l-2 border-[#D97706] bg-[#FFFBEB] px-4 py-3 text-[14.5px] text-forest/80">
                Sekuens rujukan pada rilis ini ilustratif: 240 bp sintetis dengan motif primer khas penanda,
                dan kode aksesi serta BOLD BIN adalah placeholder, bukan catatan GenBank atau BOLD. Hasil
                pencocokan menguji alur perhitungan, bukan mengidentifikasi spesimen lapangan.
              </p>
            </Section>

            <Section id="h3" n="02" title="Skala resolusi H3">
              <p>
                Rekaman dipetakan ke sel heksagonal H3 agar kepadatan sampel dapat dibandingkan secara adil
                antarwilayah.
              </p>
              <div className="overflow-x-auto rounded-[6px] border border-forest/[0.14] bg-white">
                <table className="w-full min-w-[420px] text-left text-[14px]">
                  <thead>
                    <tr className="border-b border-forest/[0.14] bg-canvas">
                      {["Resolusi", "Rerata luas sel", "Rerata sisi", "Penggunaan"].map((h) => (
                        <th key={h} className="eyebrow px-4 py-3 font-normal text-forest/60">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="num-mono">
                    {[
                      ["R4", "≈ 1.770 km²", "≈ 22,6 km", "Tinjauan nasional"],
                      ["R5", "≈ 252,9 km²", "≈ 8,5 km", "Bawaan"],
                      ["R6", "≈ 36,1 km²", "≈ 3,2 km", "Rincian regional"],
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
            </Section>

            <Section id="darkspot" n="03" title="Skor Dark-Spot">
              <p>
                Dark-spot adalah sel yang heterogen secara lingkungan tetapi jarang disurvei. Skornya
                menaik bila jumlah pengamatan kecil dan keragaman lingkungan tinggi.
              </p>
              <Formula label="Skor Dark-Spot">
                <i>D</i>
                <sub>i</sub> = ( 1 − ln(<i>N</i>
                <sub>i</sub> + 1) / ln(<i>N</i>
                <sub>maks</sub> + 1) ) × <i>H</i>
                <sub>env,i</sub>
              </Formula>
              <p>
                <i>N</i>
                <sub>i</sub> jumlah pengamatan pada sel <i>i</i>; <i>H</i>
                <sub>env,i</sub> ∈ [0, 1] heterogenitas lingkungan ternormalisasi (sebaran elevasi).
                Contoh: <i>N</i>
                <sub>i</sub> = 8, <i>N</i>
                <sub>maks</sub> = 86, <i>H</i>
                <sub>env</sub> = 0,68 menghasilkan (1 − 2,197 / 4,466) × 0,68 ≈ <b>0,345</b>.
              </p>
              <p className="rounded-[6px] border-l-2 border-[#D97706] bg-[#FFFBEB] px-4 py-3 text-[14.5px] text-forest/80">
                Skor bersifat relatif terhadap basis kurasi saat ini. Sel berskor tinggi menandai prioritas
                ekspedisi, bukan bukti ketiadaan spesies.
              </p>
              <p className="rounded-[6px] border-l-2 border-[#D97706] bg-[#FFFBEB] px-4 py-3 text-[14.5px] text-forest/80">
                <b>Sel perbatasan sintetis (kalibrasi).</b> Sel dengan N = 0–2 di koridor kekurangan
                sampel Wallacea (Papua pedalaman, Kalimantan Tengah dan Utara, Halmahera, Seram, Buru,
                Sulawesi Tengah, Mentawai) ditambahkan untuk mengkalibrasi radar. Sel itu bukan rekaman
                observasi dan berperingkat teratas karena N = 0; ditandai <span className="num-mono">is_synthetic</span>.
              </p>
            </Section>

            <Section id="beta" n="04" title="β-diversitas Whittaker">
              <p>Perbedaan komposisi takson antarzona dihitung dari daftar takson per zona.</p>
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
                <sub>2</sub> kekayaan takson dua zona, <i>a</i> jumlah takson bersama. Nilai β<sub>W</sub> 0 berarti
                komposisi identik; semakin besar, semakin berbeda. Garis Wallace dan Weber diharapkan
                muncul sebagai β tinggi pada pasangan Sunda ↔ Wallacea dan Wallacea ↔ Sahul.
              </p>
            </Section>

            <Section id="eDNA" n="05" title="Indeks komunitas eDNA">
              <p>
                Untuk setiap stasiun, proporsi baca <i>p</i>
                <sub>i</sub> = <i>reads</i>
                <sub>i</sub> / Σ <i>reads</i> dipakai untuk indeks berikut.
              </p>
              <Formula label="Shannon">
                <i>H′</i> = − Σ <i>p</i>
                <sub>i</sub> ln <i>p</i>
                <sub>i</sub>
              </Formula>
              <Formula label="Simpson">1 − <i>D</i> = 1 − Σ <i>p</i><sub>i</sub>²</Formula>
              <Formula label="Pielou">
                <i>J′</i> = <i>H′</i> / ln <i>S</i>
              </Formula>
              <Formula label="Bray-Curtis">
                BC<sub>jk</sub> = Σ<sub>i</sub> | <i>x</i>
                <sub>ij</sub> − <i>x</i>
                <sub>ik</sub> | / Σ<sub>i</sub> ( <i>x</i>
                <sub>ij</sub> + <i>x</i>
                <sub>ik</sub> )
              </Formula>
              <p>
                Bray-Curtis bernilai 0 untuk komunitas identik dan 1 untuk komunitas tanpa takson bersama.
                Jumlah baca mentah tidak dinormalisasi antarstasiun; interpretasikan indeks kekayaan dengan
                memperhatikan kedalaman sekuensing.
              </p>
            </Section>

            <Section id="provenans" n="06" title="Asal data">
              <p>Setiap respons API membawa label provenans. Antarmuka menampilkannya apa adanya.</p>
              <div className="overflow-x-auto rounded-[6px] border border-forest/[0.14] bg-white">
                <table className="w-full min-w-[640px] text-left text-[14px]">
                  <thead>
                    <tr className="border-b border-forest/[0.14] bg-canvas">
                      {["Data", "Sumber", "Status", "Label API"].map((h) => (
                        <th key={h} className="eyebrow px-4 py-3 font-normal text-forest/60">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {PROVENANCE.map((r) => (
                      <tr key={r[0]} className="border-b border-forest/[0.08] align-top last:border-0">
                        <td className="px-4 py-3 font-semibold">{r[0]}</td>
                        <td className="px-4 py-3 text-forest/75">{r[1]}</td>
                        <td className="px-4 py-3 text-forest/75">{r[2]}</td>
                        <td className="num-mono px-4 py-3 text-[12.5px] text-brand">{r[3]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>

            <Section id="kopling" n="07" title="API kopling lintas subdomain">
              <p>
                Tiga endpoint menyajikan data hayati untuk subdomain transbulent.id lain. Coba langsung
                dari sini.
              </p>
              <CouplingDocs />
              <div className="pt-4">
                <Link href="/explorer" className="btn-emerald">
                  Buka Explorer
                  <span className="btn-emerald-badge">
                    <ArrowUpRight size={15} strokeWidth={2.6} />
                  </span>
                </Link>
              </div>
            </Section>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
