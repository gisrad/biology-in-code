'use client';

import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface CommunityCompositionItem {
  taxon: string;
  reads: number;
  rel_abundance: number;
}

export interface CommunityStationItem {
  station_id: string;
  station_name: string;
  composition: CommunityCompositionItem[];
}

interface CommunityChartProps {
  stations: CommunityStationItem[];
  topTaxa?: Array<{ taxon: string; total_reads: number }>;
  height?: number;
}

const PALETTE = [
  '#042419',
  '#047857',
  '#10B981',
  '#0D9488',
  '#D97706',
  '#EA580C',
  '#94A3B8',
];

export function CommunityChart({
  stations,
  topTaxa,
  height = 220,
}: CommunityChartProps) {
  const { chartData, seriesKeys } = useMemo(() => {
    if (!stations || stations.length === 0) {
      return { chartData: [], seriesKeys: [] as string[] };
    }

    const totals = new Map<string, number>();
    if (topTaxa && topTaxa.length > 0) {
      for (const item of topTaxa) {
        totals.set(item.taxon, item.total_reads);
      }
    } else {
      for (const st of stations) {
        for (const c of st.composition) {
          totals.set(c.taxon, (totals.get(c.taxon) ?? 0) + c.reads);
        }
      }
    }

    const sortedTaxa = Array.from(totals.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([taxon]) => taxon);

    const primaryTaxa = sortedTaxa.slice(0, 6);
    const hasOthers = sortedTaxa.length > 6;
    const keys = hasOthers ? [...primaryTaxa, 'Lainnya'] : primaryTaxa;

    const rows = stations.map((st) => {
      const row: Record<string, string | number> = {
        station_id: st.station_id,
        station_name: st.station_name,
      };
      let othersPct = 0;

      for (const key of primaryTaxa) {
        row[key] = 0;
      }

      for (const comp of st.composition) {
        const pct = Number((comp.rel_abundance * 100).toFixed(1));
        if (primaryTaxa.includes(comp.taxon)) {
          row[comp.taxon] = pct;
        } else {
          othersPct += pct;
        }
      }

      if (hasOthers) {
        row['Lainnya'] = Number(othersPct.toFixed(1));
      }

      return row;
    });

    return { chartData: rows, seriesKeys: keys };
  }, [stations, topTaxa]);

  if (chartData.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center rounded-md border border-[rgba(4,36,25,0.12)] bg-[#F6FAF8] text-xs text-[#042419]/60">
        Muat data eDNA untuk menampilkan struktur komunitas.
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 6, right: 6, left: -20, bottom: 2 }}
            barCategoryGap="20%"
          >
            <CartesianGrid
              strokeDasharray="2 3"
              vertical={false}
              stroke="rgba(4, 36, 25, 0.08)"
            />
            <XAxis
              dataKey="station_id"
              tick={{
                fontSize: 10,
                fill: 'rgba(4, 36, 25, 0.76)',
                fontFamily: '"JetBrains Mono", monospace',
              }}
              axisLine={{ stroke: 'rgba(4, 36, 25, 0.16)' }}
              tickLine={false}
            />
            <YAxis
              domain={[0, 100]}
              unit="%"
              tick={{
                fontSize: 10,
                fill: 'rgba(4, 36, 25, 0.65)',
                fontFamily: '"JetBrains Mono", monospace',
              }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'rgba(4, 120, 87, 0.06)' }}
              contentStyle={{
                backgroundColor: '#042419',
                border: '1px solid rgba(52, 211, 153, 0.25)',
                borderRadius: '6px',
                padding: '8px 10px',
                fontSize: '11px',
                color: '#FFFFFF',
                maxWidth: '240px',
              }}
              labelFormatter={(label, payload) => {
                const stName =
                  payload && payload[0]?.payload?.station_name
                    ? `${label} · ${payload[0].payload.station_name}`
                    : String(label);
                return stName;
              }}
              labelStyle={{
                color: '#34D399',
                marginBottom: 4,
                fontFamily: '"JetBrains Mono", monospace',
                fontSize: '10px',
              }}
              formatter={(value, name) => [`${Number(value).toFixed(1)}%`, String(name)]}
            />
            {seriesKeys.map((key, index) => (
              <Bar
                key={key}
                dataKey={key}
                stackId="community"
                fill={PALETTE[index % PALETTE.length]}
                maxBarSize={32}
                radius={
                  index === seriesKeys.length - 1 ? [2, 2, 0, 0] : [0, 0, 0, 0]
                }
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Compact botanical legend */}
      <div className="flex flex-wrap gap-x-3 gap-y-1.5 px-0.5">
        {seriesKeys.map((key, idx) => (
          <div key={key} className="inline-flex items-center gap-1.5 text-[11px] text-[#042419]/80">
            <span
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-[2px]"
              style={{ backgroundColor: PALETTE[idx % PALETTE.length] }}
            />
            <span className={key === 'Lainnya' ? '' : 'italic'}>{key}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
