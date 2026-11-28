'use client';

import React from 'react';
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

export interface ElevationBin {
  bin_label: string;
  min_m: number;
  max_m: number;
  count: number;
}

interface ElevationHistogramProps {
  bins: ElevationBin[];
  height?: number;
}

export function ElevationHistogram({ bins, height = 168 }: ElevationHistogramProps) {
  if (!bins || bins.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center rounded-md border border-[rgba(4,36,25,0.12)] bg-[#F6FAF8] text-xs text-[#042419]/60">
        Data elevasi tidak tersedia.
      </div>
    );
  }

  const maxCount = Math.max(...bins.map((b) => b.count), 1);

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={bins}
          margin={{ top: 8, right: 8, left: -20, bottom: 2 }}
          barCategoryGap="18%"
        >
          <CartesianGrid
            strokeDasharray="2 3"
            vertical={false}
            stroke="rgba(4, 36, 25, 0.09)"
          />
          <XAxis
            dataKey="bin_label"
            tick={{
              fontSize: 10,
              fill: 'rgba(4, 36, 25, 0.72)',
              fontFamily: '"JetBrains Mono", monospace',
            }}
            axisLine={{ stroke: 'rgba(4, 36, 25, 0.16)' }}
            tickLine={false}
            interval={0}
            angle={bins.length > 5 ? -20 : 0}
            textAnchor={bins.length > 5 ? 'end' : 'middle'}
            height={bins.length > 5 ? 36 : 22}
          />
          <YAxis
            allowDecimals={false}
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
              border: '1px solid rgba(52, 211, 153, 0.25)',
              borderRadius: '6px',
              padding: '6px 10px',
              fontSize: '11px',
              color: '#FFFFFF',
              fontFamily: '"JetBrains Mono", monospace',
            }}
            labelStyle={{ color: '#34D399', marginBottom: 2, fontWeight: 500 }}
            formatter={(value) => [`${value} observasi`, 'Jumlah']}
          />
          <Bar dataKey="count" radius={[3, 3, 0, 0]} maxBarSize={36}>
            {bins.map((entry, idx) => {
              const ratio = entry.count / maxCount;
              const fill =
                ratio >= 0.75
                  ? '#042419'
                  : ratio >= 0.45
                    ? '#047857'
                    : ratio > 0
                      ? '#10B981'
                      : '#D1FAE5';
              return <Cell key={`elev-bin-${idx}`} fill={fill} />;
            })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
