"use client";

import { useState } from "react";
import { Check, Copy, Play } from "lucide-react";
import { api, endpointUrl } from "@/lib/api";
import { copyText } from "@/lib/citations";
import type { CouplingTarget } from "@/lib/types";

const TARGETS: Array<{ id: CouplingTarget; host: string; title: string; desc: string }> = [
  { id: "morpho", host: "morpho.transbulent.id", title: "Kohesi akar & kerapatan vegetasi", desc: "Per sel H3 / sub-DAS, untuk model morfologi sungai." },
  { id: "drought", host: "drought.transbulent.id", title: "Indeks Kerentanan Habitat", desc: "Kerentanan habitat sebagai masukan analisis kekeringan." },
  { id: "wind", host: "wind.transbulent.id", title: "Simpul bioaerosol", desc: "Sumber serbuk sari dan spora sebagai simpul emisi." },
];
const REALMS = ["", "Sunda", "Wallacea", "Sahul"] as const;

export default function CouplingDocs() {
  const [target, setTarget] = useState<CouplingTarget>("morpho");
  const [realm, setRealm] = useState<(typeof REALMS)[number]>("");
  const [json, setJson] = useState<string>("");
  const [state, setState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [copied, setCopied] = useState(false);

  const t = TARGETS.find((x) => x.id === target)!;
  const path = endpointUrl(`/coupling/${target}`, { realm });
  const curl = `curl -s "https://bio.transbulent.id${path}"`;

  async function run() {
    setState("loading");
    try {
      const r = await api.coupling(target, realm);
      const text = JSON.stringify(r, null, 2);
      setJson(text.length > 3200 ? `${text.slice(0, 3200)}\n… (dipotong untuk pratinjau)` : text);
      setState("ok");
    } catch (e) {
      setJson(e instanceof Error ? e.message : "Gagal menghubungi API");
      setState("error");
    }
  }

  return (
    <div className="overflow-hidden rounded-[8px] border border-forest/[0.14] bg-white">
      <div role="tablist" aria-label="Endpoint kopling" className="grid border-b border-forest/[0.14] sm:grid-cols-3">
        {TARGETS.map((x) => (
          <button
            key={x.id}
            role="tab"
            type="button"
            aria-selected={target === x.id}
            onClick={() => {
              setTarget(x.id);
              setState("idle");
              setJson("");
            }}
            className={`border-b-2 px-5 py-4 text-left transition-colors sm:border-r sm:border-r-forest/[0.14] sm:last:border-r-0 ${
              target === x.id ? "border-b-brand bg-canvas" : "border-b-transparent hover:bg-canvas"
            }`}
          >
            <span className="num-mono block text-[13px] font-medium text-brand">bio ↔ {x.id}</span>
            <span className="mt-1 block text-[14px] font-semibold">{x.title}</span>
          </button>
        ))}
      </div>

      <div className="p-5 sm:p-7">
        <p className="text-[14.5px] text-forest/70">
          {t.desc} Konsumen: <span className="num-mono">{t.host}</span>
        </p>

        <div className="mt-5 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="coupling-realm" className="eyebrow mb-1.5 block text-forest/55">
              Parameter realm
            </label>
            <select
              id="coupling-realm"
              value={realm}
              onChange={(e) => setRealm(e.target.value as (typeof REALMS)[number])}
              className="rounded-[5px] border border-forest/[0.14] bg-white px-3 py-2 text-[14px] font-medium"
            >
              {REALMS.map((r) => (
                <option key={r} value={r}>
                  {r || "Semua"}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn-emerald-sm" onClick={run} disabled={state === "loading"}>
            <Play size={14} /> {state === "loading" ? "Memanggil…" : "Panggil endpoint"}
          </button>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 rounded-[6px] bg-forest px-4 py-3">
          <code className="num-mono min-w-0 flex-1 overflow-x-auto whitespace-nowrap text-[12.5px] text-jade">{curl}</code>
          <button
            type="button"
            aria-label="Salin perintah curl"
            className="shrink-0 text-white/70 transition-colors hover:text-white"
            onClick={async () => {
              if (await copyText(curl)) {
                setCopied(true);
                setTimeout(() => setCopied(false), 1400);
              }
            }}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
          </button>
        </div>

        {state !== "idle" && (
          <pre
            className={`num-mono scrollbar-thin mt-4 max-h-[320px] overflow-auto rounded-[6px] border p-4 text-[12px] leading-relaxed ${
              state === "error" ? "border-[#E11D48]/30 bg-[#FFF1F2] text-[#E11D48]" : "border-forest/[0.14] bg-canvas text-forest/85"
            }`}
          >
            {state === "loading" ? "Memuat…" : json}
          </pre>
        )}
      </div>
    </div>
  );
}
