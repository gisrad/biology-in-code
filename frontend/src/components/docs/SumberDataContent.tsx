"use client";

import { ArrowUpRight, Download } from "lucide-react";
import { fmtDate, fmtInt, safeUrl } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useHealth } from "@/lib/useHealth";
import { DocHero, DocSection } from "./DocParts";
import EndpointExplorer from "./EndpointExplorer";

export default function SumberDataContent({ sql }: { sql: string }) {
  const { lang, t } = useI18n();
  const { health, state } = useHealth();
  const c = health?.counts;

  const COUNTS: Array<[string, number | undefined]> = [
    [t("Spesies", "Species"), c?.species],
    [t("Spesies berbarkode", "Species with barcode"), c?.species_with_barcode],
    [t("Catatan GBIF", "GBIF records"), c?.occurrences],
    [t("Sel H3 R4", "H3 cells R4"), c?.h3_r4],
    [t("Sel H3 R5", "H3 cells R5"), c?.h3_r5],
    [t("Lab sekuensing", "Sequencing labs"), c?.genomic_labs],
    [t("Dataset BRIN RIN", "BRIN RIN datasets"), c?.brin_datasets],
    [t("Penerbit GBIF ID", "GBIF ID publishers"), c?.id_publishers],
  ];

  const PROV: Array<[string, string, string, string]> = [
    [t("Taksonomi & spesies", "Taxonomy & species"), "GBIF Backbone Taxonomy", t("Kunci GBIF per spesies; 120 spesies terpilih", "GBIF key per species; 120 selected species"), "api.gbif.org/v1/species"],
    [t("Foto spesies", "Species photos"), "iNaturalist · Wikimedia Commons", t("Setiap foto terverifikasi HTTP 200; atribusi dan lisensi tercantum", "Every photo verified HTTP 200; attribution and license shown"), "inaturalist.org"],
    [t("Catatan kehadiran", "Occurrence records"), "GBIF Indonesia", t("Koordinat asli; hanya untuk spesies katalog, bukan seluruh GBIF", "Real coordinates; catalogue species only, not all of GBIF"), "api.gbif.org/v1/occurrence"],
    [t("Barkode DNA", "DNA barcodes"), "NCBI GenBank", t("Akses asli; sebagian spesies tidak punya barkode (ditandai kosong)", "Genuine accessions; some species have no barcode (shown empty)"), "ncbi.nlm.nih.gov/nuccore"],
    [t("Sel H3 & skor celah", "H3 cells & gap score"), t("Dihitung BIO", "Computed by BIO"), t("Murni dari catatan GBIF di atas; tanpa sel sintetis", "Purely from the GBIF records above; no synthetic cells"), "/metodologi#celah"],
    [t("Dataset BRIN RIN", "BRIN RIN datasets"), "data.brin.go.id", t("Disimpan di D1; kueri langsung opsional dengan cache 5 menit", "Stored in D1; optional live query with 5-minute cache"), "data.brin.go.id/api/search"],
    [t("Penerbit GBIF Indonesia", "GBIF Indonesia publishers"), "GBIF Organization API", t("17 institusi penerbit data", "17 data-publishing institutions"), "api.gbif.org/v1/organization"],
    [t("Laboratorium sekuensing", "Sequencing laboratories"), t("Situs resmi lab & Wikimedia Commons", "Official lab sites & Wikimedia Commons"), t("Alamat dan layanan dari situs resmi; foto bergaris atribusi", "Addresses and services from official sites; photos credited"), "/layanan-genom"],
  ];

  return (
    <>
      <DocHero
        eyebrow={t("Sumber data", "Data sources")}
        title={
          <>
            {t("Dari mana setiap data berasal,", "Where every dataset comes from,")}
            <br />
            {t("dan seberapa segar.", "and how fresh it is.")}
          </>
        }
        lead={t(
          "Status langsung dari /api/v1/health, tabel provenans, referensi endpoint REST v2, dan kueri BigQuery yang dapat direproduksi.",
          "Live status from /api/v1/health, a provenance table, the v2 REST endpoint reference, and a reproducible BigQuery query.",
        )}
      />

      <div className="mx-auto max-w-[920px] px-5 py-16 sm:px-8 lg:py-24">
        <DocSection id="status" n="01" title={t("Status langsung", "Live status")}>
          <p className="flex flex-wrap items-center gap-3 text-[15px]">
            <span
              className={`eyebrow inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 !text-[10.5px] ${
                state === "live" ? "border-brand/30 text-brand" : "border-forest/[0.14] text-forest/60"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: state === "live" ? "#10B981" : "#9CA3AF" }} aria-hidden />
              {state === "live" ? t("API aktif", "API live") : state === "offline" ? t("API tidak terjangkau", "API unreachable") : t("Menghubungi API", "Contacting API")}
            </span>
            {health && (
              <span className="num-mono text-[12.5px] text-forest/60">
                v{health.version} · {health.database} · {t("diperbarui", "updated")} {fmtDate(health.updated_at, lang)}
              </span>
            )}
          </p>
          <dl className="grid grid-cols-2 border-l border-t border-forest/[0.14] bg-white sm:grid-cols-4">
            {COUNTS.map(([label, n]) => (
              <div key={label} className="border-b border-r border-forest/[0.14] p-4">
                <dt className="eyebrow !text-[10.5px] text-forest/55">{label}</dt>
                <dd className="num-slashed mt-1.5 text-[30px] leading-none text-forest">{fmtInt(n, lang)}</dd>
              </div>
            ))}
          </dl>
          {health && health.data_sources.length > 0 && (
            <div className="overflow-x-auto rounded-[6px] border border-forest/[0.14] bg-white">
              <table className="w-full min-w-[520px] text-left text-[13.5px]">
                <thead>
                  <tr className="border-b border-forest/[0.14] bg-canvas">
                    {[t("Sumber", "Source"), t("Jenis", "Type"), "HTTP", t("Portal", "Portal")].map((h) => (
                      <th key={h} className="eyebrow px-4 py-3 font-normal text-forest/60">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {health.data_sources.map((s) => (
                    <tr key={s.id} className="border-b border-forest/[0.08] last:border-0">
                      <td className="px-4 py-2.5 font-semibold">{s.name}</td>
                      <td className="num-mono px-4 py-2.5 text-[12px] text-forest/65">{s.api_type}</td>
                      <td className="num-mono px-4 py-2.5 text-[12px]">{s.status ?? s.status_code ?? "—"}</td>
                      <td className="px-4 py-2.5">
                        <a href={safeUrl(s.portal_url)} target="_blank" rel="noopener noreferrer" className="num-mono inline-flex items-center gap-1 text-[12px] text-brand hover:underline">
                          {s.portal_url.replace(/^https?:\/\//, "")}
                          <ArrowUpRight size={12} />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DocSection>

        <DocSection id="provenans" n="02" title={t("Provenans", "Provenance")}>
          <div className="overflow-x-auto rounded-[6px] border border-forest/[0.14] bg-white">
            <table className="w-full min-w-[680px] text-left text-[14px]">
              <thead>
                <tr className="border-b border-forest/[0.14] bg-canvas">
                  {[t("Data", "Data"), t("Sumber", "Source"), t("Catatan", "Notes"), t("Rujukan", "Reference")].map((h) => (
                    <th key={h} className="eyebrow px-4 py-3 font-normal text-forest/60">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PROV.map((r) => (
                  <tr key={r[0]} className="border-b border-forest/[0.08] align-top last:border-0">
                    <td className="px-4 py-3 font-semibold">{r[0]}</td>
                    <td className="px-4 py-3 text-forest/75">{r[1]}</td>
                    <td className="px-4 py-3 text-forest/75">{r[2]}</td>
                    <td className="num-mono px-4 py-3 text-[12px] text-brand">{r[3]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DocSection>

        <DocSection id="api" n="03" title={t("Referensi REST v2", "REST v2 reference")}>
          <p>
            {t(
              "Semua endpoint berada di bawah /api/v1 dan mengembalikan JSON. Coba langsung dari sini.",
              "All endpoints live under /api/v1 and return JSON. Try them right here.",
            )}
          </p>
          <EndpointExplorer />
        </DocSection>

        <DocSection id="sql" n="04" title={t("Kueri BigQuery yang dapat direproduksi", "Reproducible BigQuery query")}>
          <p>
            {t(
              "Ringkasan catatan Indonesia dari bigquery-public-data.gbif.occurrences, dengan aturan bioregion yang sama seperti BIO.",
              "A summary of Indonesian records from bigquery-public-data.gbif.occurrences, using the same bioregion rule as BIO.",
            )}
          </p>
          <pre className="num-mono scrollbar-thin max-h-[360px] overflow-auto rounded-[6px] bg-forest p-4 text-[12px] leading-relaxed text-jade">{sql}</pre>
          <a href="/data/bigquery_gbif_indonesia.sql" download className="btn-outline">
            <Download size={15} /> bigquery_gbif_indonesia.sql
          </a>
        </DocSection>
      </div>
    </>
  );
}
