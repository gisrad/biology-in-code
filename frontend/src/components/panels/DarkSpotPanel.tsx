'use client';

import React, { useEffect, useState } from 'react';
import {
  Radar,
  Box,
  Compass,
  Navigation,
  AlertTriangle,
  Globe2,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useBioStore } from '@/store/useBioStore';
import type {
  BiogeographyResponse,
  DarkspotResponse,
  H3Cell,
  H3Resolution,
  Realm,
} from '@/lib/types';
import { TIER_STYLE, fmtFixed, fmtInt } from '@/lib/format';

interface DarkSpotPanelProps {
  biogeography: BiogeographyResponse | null;
}

const RESOLUTIONS: Array<{ res: H3Resolution; label: string; edge: string }> = [
  { res: 4, label: 'R4', edge: '~22 km' },
  { res: 5, label: 'R5', edge: '~8,5 km' },
  { res: 6, label: 'R6', edge: '~3,2 km' },
];

const REALM_FILTER: Array<Realm | ''> = ['', 'Sunda', 'Wallacea', 'Sahul'];

export function DarkSpotPanel({ biogeography }: DarkSpotPanelProps) {
  const darkspotOn = useBioStore((s) => s.darkspotOn);
  const setDarkspotOn = useBioStore((s) => s.setDarkspotOn);
  const h3Resolution = useBioStore((s) => s.h3Resolution);
  const setH3Resolution = useBioStore((s) => s.setH3Resolution);
  const extruded = useBioStore((s) => s.extruded);
  const setExtruded = useBioStore((s) => s.setExtruded);
  const selectedCell = useBioStore((s) => s.selectedCell);
  const selectCell = useBioStore((s) => s.selectCell);
  const flyTo = useBioStore((s) => s.flyTo);

  const [realm, setRealm] = useState<Realm | ''>('');
  const [data, setData] = useState<DarkspotResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    api
      .darkspot(
        { res: h3Resolution, realm: realm || undefined, limit: 15 },
        controller.signal,
      )
      .then((res) => setData(res))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error ? err.message : 'Gagal memuat skor Dark-Spot.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [h3Resolution, realm]);

  const handleFocusCell = (cell: H3Cell) => {
    if (!darkspotOn) setDarkspotOn(true);
    selectCell(cell);
    flyTo(cell.center_lat, cell.center_lon, 7.2);
  };

  return (
    <div className="space-y-4">
      {/* Dark-Spot Radar Toggle + 2D/3D Switch */}
      <div className="rounded-md border border-[rgba(4,36,25,0.14)] bg-[#042419] p-3 text-white">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Radar className="h-4 w-4 text-[#F59E0B]" />
            <div>
              <div className="text-xs font-bold">Radar Dark-Spot H3</div>
              <div className="font-mono text-[10px] text-white/65">
                Prioritas ekspedisi wilayah minim sampel
              </div>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={darkspotOn}
            onClick={() => setDarkspotOn(!darkspotOn)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
              darkspotOn ? 'bg-[#EA580C]' : 'bg-white/20'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                darkspotOn ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Formula Display */}
        <div className="mt-3 rounded border border-white/12 bg-white/5 px-2.5 py-2 font-mono text-[10px] leading-relaxed text-[#FEF3C7]">
          Dᵢ = (1 − ln(Nᵢ + 1) / ln(Nₘₐₓ + 1)) × Hₑₙᵥ,ᵢ
        </div>

        <p className="mt-2 text-[10.5px] leading-snug text-white/75">
          Sel bernilai <span className="font-mono text-[#FEF3C7]">Nᵢ = 0</span>{' '}
          merupakan <strong className="font-semibold text-white">sel perbatasan sintetis (kalibrasi)</strong> untuk menandai kesenjangan survei lapangan.
        </p>

        {data && (
          <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-white/10 pt-2.5 font-mono text-[10px]">
            <div>
              <div className="text-white/55">Kritis</div>
              <div className="text-sm font-semibold text-[#FDA4AF]">
                {fmtInt(data.critical_count)}
              </div>
            </div>
            <div>
              <div className="text-white/55">Tinggi</div>
              <div className="text-sm font-semibold text-[#FDBA74]">
                {fmtInt(data.high_count)}
              </div>
            </div>
            <div>
              <div className="text-white/55">Nₘₐₓ</div>
              <div className="text-sm font-semibold text-[#34D399]">
                {fmtInt(data.n_max)}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* H3 Resolution Selector + Extrusion Toggle */}
      <div className="grid grid-cols-4 gap-1.5">
        {RESOLUTIONS.map((item) => {
          const active = h3Resolution === item.res;
          return (
            <button
              key={item.res}
              type="button"
              onClick={() => setH3Resolution(item.res)}
              className={`flex flex-col items-center rounded-md border px-2 py-1.5 transition-colors ${
                active
                  ? 'border-[#047857] bg-[#047857] text-white'
                  : 'border-[rgba(4,36,25,0.14)] bg-white text-[#042419] hover:border-[#047857]'
              }`}
            >
              <span className="font-mono text-xs font-bold">{item.label}</span>
              <span
                className={`font-mono text-[9px] ${
                  active ? 'text-white/80' : 'text-[#042419]/55'
                }`}
              >
                {item.edge}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setExtruded(!extruded)}
          className={`flex flex-col items-center justify-center rounded-md border px-2 py-1.5 transition-colors ${
            extruded
              ? 'border-[#042419] bg-[#042419] text-[#34D399]'
              : 'border-[rgba(4,36,25,0.14)] bg-white text-[#042419] hover:border-[#047857]'
          }`}
        >
          <Box className="h-3.5 w-3.5" />
          <span className="font-mono text-[10px] font-bold">
            {extruded ? '3D Aktif' : '2D Datar'}
          </span>
        </button>
      </div>

      {/* Realm Filter */}
      <div className="grid grid-cols-4 gap-1 rounded-md border border-[rgba(4,36,25,0.12)] bg-[#F6FAF8] p-1">
        {REALM_FILTER.map((r) => (
          <button
            key={r || 'all-ds'}
            type="button"
            onClick={() => setRealm(r)}
            className={`rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
              realm === r
                ? 'bg-[#042419] text-[#34D399]'
                : 'text-[#042419]/75 hover:text-[#042419]'
            }`}
          >
            {r || 'Semua'}
          </button>
        ))}
      </div>

      {/* Top Priority Under-Sampled Cells Leaderboard */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 eyebrow text-[10px] text-[#042419]/65">
            <Compass className="h-3.5 w-3.5 text-[#EA580C]" />
            Sel Prioritas Tertinggi
          </span>
          <span className="font-mono text-[10px] text-[#042419]/55">
            Klik untuk terbang
          </span>
        </div>

        {loading && (
          <div className="space-y-1.5">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-14 animate-pulse rounded-md bg-[#F6FAF8]"
              />
            ))}
          </div>
        )}

        {!loading && error && (
          <div className="flex items-start gap-2 rounded-md border border-[#E11D48]/30 bg-[#FFF1F2] p-2.5 text-xs text-[#E11D48]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!loading && data && (
          <div className="space-y-1.5">
            {(data.top_priorities ?? []).slice(0, 10).map((cell, idx) => {
              const tier = TIER_STYLE[cell.priority_tier] ?? {
                color: '#F59E0B',
                label: cell.priority_tier,
              };
              const isSelected = selectedCell?.h3_index === cell.h3_index;
              const isSynthetic =
                Boolean(cell.is_synthetic) || cell.observation_count === 0;
              return (
                <button
                  key={cell.h3_index}
                  type="button"
                  onClick={() => handleFocusCell(cell)}
                  className={`flex w-full items-start justify-between gap-2 rounded-md border p-2.5 text-left transition-all ${
                    isSelected
                      ? 'border-[#EA580C] bg-[#FFF7ED]'
                      : 'border-[rgba(4,36,25,0.12)] bg-white hover:border-[#EA580C]/50 hover:bg-[#FFFBEB]/40'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-1.5">
                      <span className="pt-0.5 font-mono text-[10px] font-bold text-[#042419]/45">
                        #{idx + 1}
                      </span>
                      <span className="line-clamp-2 text-xs font-bold leading-snug text-[#042419]">
                        {cell.region_label}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10px] text-[#042419]/60">
                      <span>{cell.realm}</span>
                      <span>·</span>
                      <span>Nᵢ={fmtInt(cell.observation_count)}</span>
                      <span>·</span>
                      <span>Hₑₙᵥ={fmtFixed(cell.env_heterogeneity, 2)}</span>
                    </div>
                    {isSynthetic && (
                      <div className="mt-1 inline-flex items-center rounded border border-[#D97706]/30 bg-[#FFFBEB] px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-[#B45309]">
                        Sel perbatasan sintetis (N=0)
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <div className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[#EA580C]">
                      {fmtFixed(cell.darkspot_score, 3)}
                      <Navigation className="h-3 w-3 opacity-60" />
                    </div>
                    <span
                      className="rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white"
                      style={{ backgroundColor: tier.color }}
                    >
                      {tier.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Sunda-Wallacea-Sahul Beta-Diversity Matrix */}
      {biogeography && (
        <div className="space-y-2 border-t border-[rgba(4,36,25,0.12)] pt-3">
          <div className="flex items-center gap-1.5 eyebrow text-[10px] text-[#042419]/65">
            <Globe2 className="h-3.5 w-3.5 text-[#047857]" />
            Matriks β-Diversitas Biogeografi
          </div>

          <div className="overflow-hidden rounded-md border border-[rgba(4,36,25,0.14)] bg-white">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead>
                <tr className="border-b border-[rgba(4,36,25,0.1)] bg-[#F6FAF8] font-mono text-[9px] uppercase text-[#042419]/65">
                  <th className="px-2.5 py-1.5">Pasangan Zona</th>
                  <th className="px-2 py-1.5 text-right">βw</th>
                  <th className="px-2 py-1.5 text-right">Jaccard</th>
                  <th className="px-2 py-1.5 text-right">Bersama</th>
                </tr>
              </thead>
              <tbody>
                {biogeography.beta_diversity.matrix.map((row) => (
                  <tr
                    key={row.pair}
                    className="border-b border-[rgba(4,36,25,0.08)] last:border-0"
                  >
                    <td className="px-2.5 py-1.5 font-semibold text-[#042419]">
                      {row.pair}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono font-semibold text-[#047857]">
                      {fmtFixed(row.whittaker_beta, 3)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-[#042419]/75">
                      {fmtFixed(row.jaccard_similarity, 3)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-[#042419]/75">
                      {fmtInt(row.shared_taxa)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
