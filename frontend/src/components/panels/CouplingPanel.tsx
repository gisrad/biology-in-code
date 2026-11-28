'use client';

import React, { useEffect, useState } from 'react';
import { Copy, Check, Mountain, CloudRainWind, Wind, Terminal } from 'lucide-react';
import { api, endpointUrl } from '@/lib/api';
import { copyText } from '@/lib/citations';
import type { CouplingTarget, Realm } from '@/lib/types';

const TARGETS: Array<{
  id: CouplingTarget;
  domain: string;
  title: string;
  metric: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'morpho',
    domain: 'morpho.transbulent.id',
    title: 'Kohesi Akar & Vegetasi',
    metric: 'Kedalaman akar TRY & kerapatan kanopi per H3/Sub-DAS',
    icon: Mountain,
  },
  {
    id: 'drought',
    domain: 'drought.transbulent.id',
    title: 'Kerentanan Habitat (HVI)',
    metric: 'Paparan kekeringan spesies terancam & defisit elevasi',
    icon: CloudRainWind,
  },
  {
    id: 'wind',
    domain: 'wind.transbulent.id',
    title: 'Bioaerosol Serbuk Sari',
    metric: 'Simpul emisi serbuk sari/spora & tinggi kanopi',
    icon: Wind,
  },
];

const REALM_OPTIONS: Array<{ value: Realm | ''; label: string }> = [
  { value: '', label: 'Semua Zona' },
  { value: 'Sunda', label: 'Sunda' },
  { value: 'Wallacea', label: 'Wallacea' },
  { value: 'Sahul', label: 'Sahul' },
];

export function CouplingPanel() {
  const [target, setTarget] = useState<CouplingTarget>('morpho');
  const [realm, setRealm] = useState<Realm | ''>('');
  const [payload, setPayload] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<'curl' | 'json' | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    api
      .coupling(target, realm || undefined, controller.signal)
      .then((res) => {
        setPayload(res);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat payload coupling.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [target, realm]);

  const relPath = endpointUrl(`/coupling/${target}`, {
    realm: realm || undefined,
  });
  const curlCmd = `curl -s "https://bio.transbulent.id${relPath}" -H "Origin: https://${target}.transbulent.id"`;
  const jsonText = payload ? JSON.stringify(payload, null, 2) : '';

  const handleCopy = async (kind: 'curl' | 'json', text: string) => {
    const ok = await copyText(text);
    if (ok) {
      setCopied(kind);
      setTimeout(() => setCopied((prev) => (prev === kind ? null : prev)), 1800);
    }
  };

  return (
    <div className="space-y-4">
      {/* Target Subdomain Cards */}
      <div className="space-y-2">
        <div className="eyebrow text-[10px] text-[#042419]/60">
          Jembatan Ekosistem transbulent.id
        </div>
        <div className="space-y-1.5">
          {TARGETS.map((item) => {
            const Icon = item.icon;
            const active = target === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTarget(item.id)}
                className={`flex w-full items-start gap-2.5 rounded-md border p-2.5 text-left transition-colors ${
                  active
                    ? 'border-[#047857] bg-[#ECFDF5]/80'
                    : 'border-[rgba(4,36,25,0.12)] bg-white hover:border-[#047857]/40'
                }`}
              >
                <div
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded ${
                    active
                      ? 'bg-[#047857] text-white'
                      : 'bg-[#F6FAF8] text-[#047857]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#042419]">
                      {item.title}
                    </span>
                    <span className="font-mono text-[10px] text-[#047857]">
                      {item.domain}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#042419]/70">
                    {item.metric}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Realm Parameter Selector */}
      <div className="space-y-1.5">
        <div className="eyebrow text-[10px] text-[#042419]/60">
          Filter Parameter Zona
        </div>
        <div className="grid grid-cols-4 gap-1 rounded-md border border-[rgba(4,36,25,0.12)] bg-[#F6FAF8] p-1">
          {REALM_OPTIONS.map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => setRealm(opt.value)}
              className={`rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                realm === opt.value
                  ? 'bg-[#042419] text-[#34D399]'
                  : 'text-[#042419]/70 hover:text-[#042419]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Copyable cURL Block */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1 eyebrow text-[10px] text-[#042419]/65">
            <Terminal className="h-3 w-3 text-[#047857]" />
            Perintah cURL
          </span>
          <button
            type="button"
            onClick={() => handleCopy('curl', curlCmd)}
            className="inline-flex items-center gap-1 font-mono text-[10px] font-medium text-[#047857] hover:underline"
          >
            {copied === 'curl' ? (
              <>
                <Check className="h-3 w-3" /> Tersalin
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" /> Salin cURL
              </>
            )}
          </button>
        </div>
        <pre className="overflow-x-auto rounded-md bg-[#042419] p-2.5 font-mono text-[10px] leading-relaxed text-[#34D399]">
          {curlCmd}
        </pre>
      </div>

      {/* Live JSON Preview */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="eyebrow text-[10px] text-[#042419]/65">
            Respons JSON Langsung
          </span>
          {payload !== null && (
            <button
              type="button"
              onClick={() => handleCopy('json', jsonText)}
              className="inline-flex items-center gap-1 font-mono text-[10px] font-medium text-[#047857] hover:underline"
            >
              {copied === 'json' ? (
                <>
                  <Check className="h-3 w-3" /> Tersalin
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" /> Salin JSON
                </>
              )}
            </button>
          )}
        </div>

        {loading && (
          <div className="h-44 animate-pulse rounded-md bg-[#042419]/10" />
        )}

        {!loading && error && (
          <div className="rounded-md border border-[#E11D48]/30 bg-[#FFF1F2] p-2.5 text-xs text-[#E11D48]">
            {error}
          </div>
        )}

        {!loading && !error && payload !== null && (
          <pre className="max-h-72 overflow-auto rounded-md border border-[rgba(4,36,25,0.16)] bg-[#042419] p-3 font-mono text-[10px] leading-relaxed text-emerald-100">
            {jsonText}
          </pre>
        )}
      </div>
    </div>
  );
}
