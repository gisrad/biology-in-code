'use client';

import React from 'react';

interface BrayCurtisMatrixProps {
  stationIds: string[];
  matrix: number[][];
  selectedStationId?: string | null;
  onSelectStation?: (stationId: string) => void;
}

function getCellColors(value: number): { bg: string; text: string } {
  if (value <= 0.001) {
    return { bg: '#ECFDF5', text: '#047857' };
  }
  if (value < 0.25) {
    return { bg: '#D1FAE5', text: '#042419' };
  }
  if (value < 0.5) {
    return { bg: '#6EE7B7', text: '#042419' };
  }
  if (value < 0.72) {
    return { bg: '#10B981', text: '#FFFFFF' };
  }
  if (value < 0.88) {
    return { bg: '#047857', text: '#FFFFFF' };
  }
  return { bg: '#042419', text: '#34D399' };
}

export function BrayCurtisMatrix({
  stationIds,
  matrix,
  selectedStationId,
  onSelectStation,
}: BrayCurtisMatrixProps) {
  if (!stationIds || stationIds.length === 0 || !matrix || matrix.length === 0) {
    return (
      <div className="flex h-28 items-center justify-center rounded-md border border-[rgba(4,36,25,0.12)] bg-[#F6FAF8] text-xs text-[#042419]/60">
        Matriks Bray-Curtis belum tersedia.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-md border border-[rgba(4,36,25,0.14)] bg-white p-2">
        <table className="w-full border-collapse text-center">
          <thead>
            <tr>
              <th className="p-1 text-left font-mono text-[9px] font-medium uppercase tracking-wider text-[#042419]/50">
                BC
              </th>
              {stationIds.map((id) => (
                <th
                  key={`bc-col-${id}`}
                  className="p-1 font-mono text-[9px] font-medium text-[#042419]/75"
                >
                  <button
                    type="button"
                    onClick={() => onSelectStation?.(id)}
                    className={`rounded px-1 py-0.5 transition-colors hover:bg-[#ECFDF5] ${
                      selectedStationId === id
                        ? 'bg-[#047857] text-white hover:bg-[#065F46]'
                        : ''
                    }`}
                  >
                    {id.replace(/^ST-0?/, 'S')}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stationIds.map((rowId, rIdx) => (
              <tr key={`bc-row-${rowId}`}>
                <td className="p-1 text-left font-mono text-[9px] font-medium text-[#042419]/75">
                  <button
                    type="button"
                    onClick={() => onSelectStation?.(rowId)}
                    className={`rounded px-1 py-0.5 transition-colors hover:bg-[#ECFDF5] ${
                      selectedStationId === rowId
                        ? 'bg-[#047857] text-white hover:bg-[#065F46]'
                        : ''
                    }`}
                  >
                    {rowId.replace(/^ST-0?/, 'S')}
                  </button>
                </td>
                {(matrix[rIdx] ?? []).map((val, cIdx) => {
                  const colId = stationIds[cIdx] ?? '';
                  const { bg, text } = getCellColors(val);
                  return (
                    <td key={`bc-cell-${rIdx}-${cIdx}`} className="p-0.5">
                      <div
                        title={`${rowId} ↔ ${colId}: ${val.toFixed(3)}`}
                        className="flex h-6 min-w-[26px] items-center justify-center rounded-[3px] font-mono text-[9px] tabular-nums"
                        style={{ backgroundColor: bg, color: text }}
                      >
                        {val.toFixed(2)}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Color scale bar */}
      <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#042419]/65">
        <span>0.00 Identik</span>
        <div
          className="h-1.5 flex-1 rounded-full"
          style={{
            background:
              'linear-gradient(90deg, #ECFDF5 0%, #6EE7B7 35%, #10B981 60%, #047857 82%, #042419 100%)',
          }}
        />
        <span>1.00 Berbeda Total</span>
      </div>
    </div>
  );
}
