'use client';

import React, { useRef, useState } from 'react';
import {
  Upload,
  FlaskConical,
  Loader2,
  AlertCircle,
  MapPin,
  BarChart3,
  Grid3X3,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useBioStore } from '@/store/useBioStore';
import { fmtFixed, fmtInt } from '@/lib/format';
import { CommunityChart } from '@/components/charts/CommunityChart';
import { BrayCurtisMatrix } from '@/components/charts/BrayCurtisMatrix';

export function EdnaProfilerPanel() {
  const ednaResult = useBioStore((s) => s.ednaResult);
  const setEdnaResult = useBioStore((s) => s.setEdnaResult);
  const selectedStationId = useBioStore((s) => s.selectedStationId);
  const selectStation = useBioStore((s) => s.selectStation);
  const flyTo = useBioStore((s) => s.flyTo);

  const [loading, setLoading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [sourceLabel, setSourceLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const focusStations = (stations: Array<{ lat: number; lon: number; station_id: string }>) => {
    if (stations.length === 0) return;
    const avgLat = stations.reduce((acc, s) => acc + s.lat, 0) / stations.length;
    const avgLon = stations.reduce((acc, s) => acc + s.lon, 0) / stations.length;
    selectStation(stations[0].station_id);
    flyTo(avgLat, avgLon, 10.6);
  };

  const handleLoadSample = async () => {
    setLoading(true);
    setError(null);
    try {
      const sample = await api.ednaSample();
      const profile = await api.ednaProfileCsv(sample.csv_text);
      setEdnaResult(profile);
      setSourceLabel(sample.filename);
      focusStations(profile.stations);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat sampel eDNA DAS Bompon & Progo.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleFile = async (file: File) => {
    setLoading(true);
    setError(null);
    try {
      const profile = await api.ednaProfileFile(file);
      setEdnaResult(profile);
      setSourceLabel(file.name);
      focusStations(profile.stations);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Format CSV/TSV tidak valid. Pastikan kolom station_id, lat, lon, taxon_name, reads tersedia.',
      );
    } finally {
      setLoading(false);
    }
  };

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const handleSelectStation = (stationId: string) => {
    selectStation(stationId);
    const st = ednaResult?.stations.find((s) => s.station_id === stationId);
    if (st) {
      flyTo(st.lat, st.lon, 11.8);
    }
  };

  return (
    <div className="space-y-4">
      {/* Drag-and-Drop Uploader + Sample CTA */}
      <div className="space-y-2.5">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed p-4 text-center transition-colors ${
            dragOver
              ? 'border-[#047857] bg-[#ECFDF5]'
              : 'border-[rgba(4,36,25,0.2)] bg-[#F6FAF8] hover:border-[#047857]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.tsv,text/csv,text/tab-separated-values"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
              e.target.value = '';
            }}
          />
          <Upload className="h-5 w-5 text-[#047857]" />
          <div className="mt-1.5 text-xs font-bold text-[#042419]">
            Unggah Tabel OTU/ASV (.csv / .tsv)
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-[#042419]/60">
            Kolom: station_id, lat, lon, taxon_name, reads
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleLoadSample}
          className="btn-emerald-sm w-full justify-center"
        >
          {loading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Menghitung metrik komunitas…
            </>
          ) : (
            <>
              <FlaskConical className="h-3.5 w-3.5" />
              Muat Sampel DAS Bompon &amp; Progo
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-md border border-[#E11D48]/30 bg-[#FFF1F2] p-2.5 text-xs text-[#E11D48]">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Results View */}
      {ednaResult && (
        <div className="space-y-4">
          {/* Global KPI Strip */}
          <div className="rounded-md border border-[rgba(4,36,25,0.14)] bg-[#042419] p-3 text-white">
            {sourceLabel && (
              <div className="mb-2 truncate font-mono text-[10px] text-[#34D399]">
                Berkas: {sourceLabel}
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <div className="font-mono text-[9px] uppercase text-white/60">
                  Stasiun
                </div>
                <div className="num-mono text-base font-semibold">
                  {fmtInt(ednaResult.station_count)}
                </div>
              </div>
              <div>
                <div className="font-mono text-[9px] uppercase text-white/60">
                  Total Reads
                </div>
                <div className="num-mono text-base font-semibold text-[#34D399]">
                  {fmtInt(ednaResult.total_reads)}
                </div>
              </div>
              <div>
                <div className="font-mono text-[9px] uppercase text-white/60">
                  Taksa Unik
                </div>
                <div className="num-mono text-base font-semibold">
                  {fmtInt(ednaResult.unique_taxa)}
                </div>
              </div>
            </div>
          </div>

          {/* Station Alpha-Diversity Cards */}
          <div className="space-y-2">
            <div className="eyebrow text-[10px] text-[#042419]/65">
              Indeks α-Diversitas per Stasiun
            </div>
            <div className="space-y-1.5">
              {ednaResult.stations.map((st) => {
                const active = selectedStationId === st.station_id;
                return (
                  <button
                    key={st.station_id}
                    type="button"
                    onClick={() => handleSelectStation(st.station_id)}
                    className={`w-full rounded-md border p-2.5 text-left transition-all ${
                      active
                        ? 'border-[#047857] bg-[#ECFDF5]/75'
                        : 'border-[rgba(4,36,25,0.12)] bg-white hover:border-[#047857]/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-[#042419] px-1.5 py-0.5 font-mono text-[10px] text-[#34D399]">
                            {st.station_id}
                          </span>
                          <span className="truncate text-xs font-bold text-[#042419]">
                            {st.station_name}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[10px] text-[#042419]/65">
                          {st.habitat} · Dominan:{' '}
                          <span className="italic text-[#047857]">
                            {st.dominant_taxon}
                          </span>
                        </div>
                      </div>
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#047857]" />
                    </div>

                    <div className="mt-2 grid grid-cols-4 gap-1 border-t border-[rgba(4,36,25,0.08)] pt-1.5 font-mono text-[10px]">
                      <div>
                        <span className="text-[#042419]/50">H&apos; </span>
                        <span className="font-semibold text-[#042419]">
                          {fmtFixed(st.shannon_h, 2)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#042419]/50">1−D </span>
                        <span className="font-semibold text-[#042419]">
                          {fmtFixed(st.simpson_1_d, 2)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#042419]/50">S </span>
                        <span className="font-semibold text-[#042419]">
                          {st.richness}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#042419]/50">J&apos; </span>
                        <span className="font-semibold text-[#042419]">
                          {fmtFixed(st.pielou_j, 2)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Community Stacked Bar Chart */}
          <div className="space-y-2 rounded-md border border-[rgba(4,36,25,0.14)] bg-white p-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#042419]">
              <BarChart3 className="h-3.5 w-3.5 text-[#047857]" />
              Komposisi Komunitas Relatif (%)
            </div>
            <CommunityChart
              stations={ednaResult.stations}
              topTaxa={ednaResult.top_taxa_overall}
              height={210}
            />
          </div>

          {/* Bray-Curtis Dissimilarity Matrix */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#042419]">
              <Grid3X3 className="h-3.5 w-3.5 text-[#047857]" />
              Matriks Ketidaksamaan Bray-Curtis
            </div>
            <BrayCurtisMatrix
              stationIds={ednaResult.bray_curtis.station_ids}
              matrix={ednaResult.bray_curtis.matrix}
              selectedStationId={selectedStationId}
              onSelectStation={handleSelectStation}
            />
          </div>
        </div>
      )}
    </div>
  );
}
