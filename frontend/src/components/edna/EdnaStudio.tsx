'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  Building2,
  Download,
  ExternalLink,
  FlaskConical,
  Loader2,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '@/lib/api';
import { downloadBlob } from '@/lib/citations';
import { useI18n } from '@/lib/i18n';
import { BIOREGION_COLOR, fmtFixed, fmtInt } from '@/lib/format';
import type { EdnaAnalyzeResponse } from '@/lib/types';

// Neutral standard format template using 8 verified Indonesian catalog taxa
const STANDARD_TEMPLATE_CSV = `species,reads
Shorea leprosula,2450
Dipterocarpus hasseltii,1820
Rhizophora mucronata,1340
Avicennia marina,980
Phalaenopsis amabilis,740
Intsia bijuga,520
Eucalyptus deglupta,310
Ficus benjamina,190`;

const ELSA_URL = 'https://elsa.brin.go.id';
const BRIN_NEWS_URL =
  'https://brin.go.id/news/119138/lab-sekuensing-brin-dukung-riset-berbasis-data-genom';

export function EdnaStudio() {
  const { lang, t } = useI18n();
  const [csvText, setCsvText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EdnaAnalyzeResponse | null>(null);
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});
  const inputRef = useRef<HTMLInputElement | null>(null);

  const runAnalyze = async (rawCsv: string, label?: string) => {
    const trimmed = rawCsv.trim();
    if (!trimmed) {
      setError(
        t(
          'Unggah berkas CSV/TSV atau tempel tabel taksa dan jumlah reads terlebih dahulu.',
          'Upload a CSV/TSV file or paste a taxon/reads table first.',
        ),
      );
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.ednaAnalyze(trimmed);
      setResult(res);
      if (label) setFileName(label);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('Gagal menganalisis tabel eDNA.', 'Failed to analyze eDNA table.'),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleFileRead = async (file: File) => {
    try {
      const text = await file.text();
      setCsvText(text);
      await runAnalyze(text, file.name);
    } catch {
      setError(t('Gagal membaca berkas unggahan.', 'Could not read uploaded file.'));
    }
  };

  const handleUseTemplate = async () => {
    setCsvText(STANDARD_TEMPLATE_CSV);
    await runAnalyze(STANDARD_TEMPLATE_CSV, 'edna_format_template.csv');
  };

  const handleDownloadTemplate = () => {
    downloadBlob('edna_format_template.csv', `${STANDARD_TEMPLATE_CSV}\n`, 'text/csv');
  };

  const rankData = useMemo(() => {
    if (!result) return [];
    if (result.rank_abundance && result.rank_abundance.length > 0) {
      return result.rank_abundance.slice(0, 12).map((r) => ({
        name: r.taxon.length > 20 ? `${r.taxon.slice(0, 18)}…` : r.taxon,
        fullName: r.taxon,
        reads: r.reads,
      }));
    }
    return (result.taxa ?? []).slice(0, 12).map((item) => ({
      name: item.taxon.length > 20 ? `${item.taxon.slice(0, 18)}…` : item.taxon,
      fullName: item.taxon,
      reads: item.reads,
    }));
  }, [result]);

  return (
    <main className="mx-auto w-full max-w-[1320px] flex-1 px-5 py-10 sm:px-8">
      {/* Header */}
      <div className="mb-8 border-b border-forest/[0.14] pb-6">
        <p className="eyebrow mb-2 text-brand">
          {t('Studio Metabarkoding eDNA', 'eDNA Metabarcoding Studio')}
        </p>
        <h1 className="text-[clamp(1.75rem,3.2vw,2.5rem)] font-bold leading-[1.08] text-forest">
          {t(
            'Analisis Keanekaragaman Komunitas & Pencocokan Taksa',
            'Community Alpha Diversity & Catalog Taxon Matching',
          )}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-forest/70">
          {t(
            'Unggah tabel OTU/ASV (species,reads atau taxon,count) untuk menghitung indeks Shannon H′, Simpson 1−D, estimator Chao1, serta memetakan taksa ke katalog spesies berfoto riil.',
            'Upload an OTU/ASV table (species,reads or taxon,count) to compute Shannon H′, Simpson 1−D, Chao1 richness, and match taxa against the verified-photo catalog.',
          )}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        {/* Left: Uploader + Paste + Template + ELSA BRIN Referral */}
        <div className="space-y-4">
          <div className="card space-y-4 p-4 sm:p-5">
            {/* Drag-and-drop Zone */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void handleFileRead(f);
              }}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed p-5 text-center transition-colors ${
                dragOver
                  ? 'border-brand bg-emerald-50/70'
                  : 'border-forest/[0.2] bg-canvas hover:border-brand'
              }`}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".csv,.tsv,text/csv,text/tab-separated-values"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileRead(f);
                  e.target.value = '';
                }}
              />
              <Upload className="h-5 w-5 text-brand" />
              <div className="mt-2 text-xs font-bold text-forest">
                {t('Unggah CSV / TSV Tabel eDNA', 'Upload CSV / TSV eDNA Table')}
              </div>
              <div className="mt-0.5 font-mono text-[10.5px] text-forest/60">
                {t('Format: species,reads atau taxon,count', 'Format: species,reads or taxon,count')}
              </div>
            </div>

            {/* Template Buttons */}
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleUseTemplate()}
                className="btn-emerald-sm w-full justify-center"
              >
                <FlaskConical className="h-3.5 w-3.5" />
                {t(
                  'Gunakan Contoh Format Standar (8 Taksa Indonesia)',
                  'Load Standard Format Example (8 Indonesian Taxa)',
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="btn-outline w-full justify-center !text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                {t('Unduh Template CSV Standar', 'Download Standard CSV Template')}
              </button>
            </div>

            {/* Paste Textarea */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="edna-csv-textarea"
                  className="eyebrow !text-[10px] text-forest/65"
                >
                  {t('Atau Tempel Data CSV / TSV', 'Or Paste CSV / TSV')}
                </label>
                {fileName && (
                  <span className="truncate font-mono text-[10px] text-brand">
                    {fileName}
                  </span>
                )}
              </div>
              <textarea
                id="edna-csv-textarea"
                rows={7}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={'species,reads\nShorea leprosula,2450\nRhizophora mucronata,1340'}
                className="w-full rounded-md border border-forest/[0.16] bg-white p-2.5 font-mono text-[11px] leading-relaxed text-forest focus:border-brand focus:outline-none"
              />
              <button
                type="button"
                disabled={loading || !csvText.trim()}
                onClick={() => void runAnalyze(csvText)}
                className="btn-emerald w-full justify-center !py-2.5 !text-sm"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t('Menghitung indeks komunitas…', 'Computing community metrics…')}
                  </>
                ) : (
                  t('Analisis Tabel eDNA', 'Analyze eDNA Table')
                )}
              </button>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-md border border-rose-300 bg-rose-50 p-2.5 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* ELSA BRIN Referral */}
          <div className="rounded-[10px] border border-brand/25 bg-forest p-4 text-white">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand text-white">
                <Building2 className="h-4 w-4" />
              </div>
              <div className="space-y-2">
                <p className="text-xs leading-relaxed text-white/90">
                  {t(
                    'Membutuhkan layanan metabarkoding / NGS sampel air atau tanah? Ajukan di ',
                    'Need eDNA metabarcoding / NGS sequencing for water or soil samples? Visit ',
                  )}
                  <strong className="font-bold text-jade">
                    ELSA BRIN Cibinong
                  </strong>
                  .
                </p>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={ELSA_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded bg-brand px-2.5 py-1 text-[11px] font-bold text-white hover:bg-brand-hover"
                  >
                    elsa.brin.go.id
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={BRIN_NEWS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-white/20 px-2.5 py-1 text-[11px] font-semibold text-white/90 hover:bg-white/10"
                  >
                    {t('Info Lab BRIN', 'BRIN Lab Info')}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <Link
                    href="/layanan-genom"
                    className="inline-flex items-center gap-1 rounded border border-jade/40 px-2.5 py-1 text-[11px] font-semibold text-jade hover:bg-white/10"
                  >
                    {t('Direktori Lab', 'Lab Directory')} →
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Diversity Indices + Rank-Abundance Chart + Matched Real-Photo Rows */}
        <div className="space-y-5">
          {!result && !loading && (
            <div className="card flex min-h-[360px] flex-col items-center justify-center p-8 text-center">
              <BarChart3 className="h-10 w-10 text-brand/45" />
              <h2 className="mt-3 text-base font-bold text-forest">
                {t('Belum Ada Tabel eDNA Dianalisis', 'No eDNA Table Analyzed Yet')}
              </h2>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-forest/65">
                {t(
                  'Klik "Gunakan Contoh Format Standar (8 Taksa Indonesia)" atau unggah tabel OTU/ASV Anda untuk menghitung Shannon H′, Simpson 1−D, Chao1, dan kurva kelimpahan peringkat.',
                  'Click "Load Standard Format Example" or upload your OTU/ASV table to compute Shannon H′, Simpson 1−D, Chao1, and rank-abundance curves.',
                )}
              </p>
            </div>
          )}

          {result && (
            <>
              {/* Alpha Diversity KPI Grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <KpiCard
                  label="Shannon H′"
                  value={fmtFixed(result.shannon_h, 3, lang)}
                  accent
                />
                <KpiCard
                  label="Simpson 1−D"
                  value={fmtFixed(result.simpson_1_d, 3, lang)}
                />
                <KpiCard
                  label="Chao1"
                  value={fmtFixed(result.chao1, 1, lang)}
                />
                <KpiCard
                  label={t('Kekayaan (S)', 'Richness (S)')}
                  value={fmtInt(result.richness ?? result.taxa?.length ?? 0, lang)}
                />
                <KpiCard
                  label="Total Reads"
                  value={fmtInt(result.total_reads, lang)}
                />
              </div>

              {/* Rank-Abundance Bar Chart */}
              {rankData.length > 0 && (
                <div className="card p-4 sm:p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-bold text-forest">
                      {t('Distribusi Kelimpahan Peringkat (Rank-Abundance)', 'Rank-Abundance Distribution')}
                    </h2>
                    <span className="font-mono text-[10.5px] text-forest/60">
                      Reads
                    </span>
                  </div>
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={rankData}
                        margin={{ top: 6, right: 8, left: -12, bottom: 28 }}
                      >
                        <CartesianGrid
                          strokeDasharray="2 3"
                          vertical={false}
                          stroke="rgba(4, 36, 25, 0.08)"
                        />
                        <XAxis
                          dataKey="name"
                          angle={-22}
                          textAnchor="end"
                          interval={0}
                          height={54}
                          tick={{
                            fontSize: 10,
                            fill: 'rgba(4, 36, 25, 0.78)',
                            fontFamily: '"Plus Jakarta Sans", sans-serif',
                          }}
                          axisLine={{ stroke: 'rgba(4, 36, 25, 0.14)' }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{
                            fontSize: 10,
                            fill: 'rgba(4, 36, 25, 0.65)',
                            fontFamily: '"JetBrains Mono", monospace',
                          }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(4, 120, 87, 0.08)' }}
                          contentStyle={{
                            backgroundColor: '#042419',
                            border: '1px solid rgba(52, 211, 153, 0.3)',
                            borderRadius: '6px',
                            fontSize: '11px',
                            color: '#FFFFFF',
                          }}
                          labelFormatter={(label, payload) => {
                            const item = payload?.[0]?.payload as { fullName?: string } | undefined;
                            return item?.fullName ?? String(label);
                          }}
                          formatter={(v) => [fmtInt(Number(v), lang), 'Reads' as string]}
                        />
                        <Bar dataKey="reads" radius={[4, 4, 0, 0]} maxBarSize={40}>
                          {rankData.map((_, idx) => (
                            <Cell
                              key={`rank-${idx}`}
                              fill={
                                idx === 0
                                  ? '#042419'
                                  : idx < 3
                                    ? '#047857'
                                    : '#10B981'
                              }
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Matched Taxonomic Rows with Real Field Photos */}
              <div className="card overflow-hidden">
                <div className="flex items-center justify-between border-b border-forest/[0.12] bg-canvas/70 px-4 py-3">
                  <h2 className="text-sm font-bold text-forest">
                    {t('Rincian Taksa & Tautan Katalog', 'Taxonomic Breakdown & Catalog Matches')}
                  </h2>
                  <span className="font-mono text-[11px] text-forest/65">
                    {fmtInt(result.taxa?.length ?? 0, lang)} {t('baris', 'rows')}
                  </span>
                </div>

                <div className="divide-y divide-forest/[0.08]">
                  {(result.taxa ?? []).map((row) => {
                    const relPct =
                      row.rel_abundance !== undefined
                        ? row.rel_abundance * 100
                        : result.total_reads > 0
                          ? (row.reads / result.total_reads) * 100
                          : 0;
                    return (
                      <div
                        key={row.taxon}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <div className="h-11 w-14 shrink-0 overflow-hidden rounded border border-forest/[0.12] bg-canvas">
                            {row.primary_photo_thumb && !imgFailed[row.taxon] ? (
                              <img
                                src={row.primary_photo_thumb}
                                alt={row.taxon}
                                loading="lazy"
                                onError={() =>
                                  setImgFailed((p) => ({ ...p, [row.taxon]: true }))
                                }
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center font-mono text-[9px] text-forest/45">
                                eDNA
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-bold italic text-forest">
                                {row.taxon}
                              </span>
                              {row.bioregion && (
                                <span
                                  className="rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-white"
                                  style={{
                                    backgroundColor:
                                      BIOREGION_COLOR[row.bioregion] ?? '#047857',
                                  }}
                                >
                                  {row.bioregion}
                                </span>
                              )}
                              {row.accession && (
                                <span className="rounded bg-forest px-1.5 py-0.5 font-mono text-[9.5px] text-jade">
                                  {row.accession}
                                </span>
                              )}
                            </div>

                            <div className="mt-1.5 flex items-center gap-2">
                              <div className="h-1.5 w-28 overflow-hidden rounded-full bg-forest/10">
                                <div
                                  className="h-full rounded-full bg-brand"
                                  style={{ width: `${Math.min(100, relPct)}%` }}
                                />
                              </div>
                              <span className="font-mono text-[10.5px] text-forest/70">
                                {fmtInt(row.reads, lang)} reads ({fmtFixed(relPct, 1, lang)}%)
                              </span>
                            </div>
                          </div>
                        </div>

                        {row.slug ? (
                          <Link
                            href={`/spesies?id=${encodeURIComponent(row.slug)}`}
                            className="inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-brand/30 bg-emerald-50/70 px-2.5 py-1 text-xs font-semibold text-brand hover:bg-brand hover:text-white"
                          >
                            {t('Profil', 'Dossier')}
                            <ArrowUpRight className="h-3 w-3" />
                          </Link>
                        ) : (
                          <span className="font-mono text-[10px] text-forest/45">
                            {t('Di luar katalog', 'Unmatched')}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {result.unmatched && result.unmatched.length > 0 && (
                  <div className="border-t border-forest/[0.1] bg-amber-50/60 px-4 py-2.5 text-xs text-amber-900">
                    <strong className="font-semibold">
                      {t('Belum ada di katalog 120 spesies:', 'Not in 120-species catalog:')}
                    </strong>{' '}
                    <span className="italic">{result.unmatched.join(', ')}</span>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

function KpiCard({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div
      className={`rounded-lg border p-3.5 ${
        accent
          ? 'border-forest bg-forest text-white'
          : 'border-forest/[0.14] bg-white text-forest'
      }`}
    >
      <div
        className={`eyebrow !text-[10px] ${
          accent ? 'text-jade' : 'text-forest/55'
        }`}
      >
        {label}
      </div>
      <div className="num-mono mt-1 text-xl font-semibold">{value}</div>
    </div>
  );
}
