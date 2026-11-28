"use client";

import { useState } from "react";
import { Check, Copy, Play } from "lucide-react";
import { endpointUrl } from "@/lib/api";
import { copyText } from "@/lib/citations";
import { useI18n } from "@/lib/i18n";

interface Ep {
  method: "GET" | "POST";
  path: string;
  params?: Record<string, string>;
  body?: string;
  idDesc: string;
  enDesc: string;
}

const ENDPOINTS: Ep[] = [
  { method: "GET", path: "/health", idDesc: "Jumlah baris, versi, dan registri sumber data", enDesc: "Row counts, version, and data-source registry" },
  { method: "GET", path: "/species", params: { q: "Rafflesia", limit: "3" }, idDesc: "Daftar spesies berfoto dengan filter", enDesc: "Filterable photographed species list" },
  { method: "GET", path: "/occurrences", params: { kingdom: "Animalia", limit: "5" }, idDesc: "Titik GBIF Indonesia nyata", enDesc: "Real GBIF Indonesia points" },
  { method: "GET", path: "/h3/summary", params: { resolution: "4", limit: "5" }, idDesc: "Sel H3 dengan skor celah sampling", enDesc: "H3 cells with sampling gap score" },
  { method: "GET", path: "/biogeography/turnover", idDesc: "β-diversitas Whittaker dan garis biogeografi", enDesc: "Whittaker β-diversity and biogeographic lines" },
  { method: "GET", path: "/labs", params: { region: "ID" }, idDesc: "Laboratorium sekuensing terverifikasi", enDesc: "Verified sequencing laboratories" },
  { method: "GET", path: "/brin/datasets", params: { category: "genomik", limit: "3" }, idDesc: "Dataset BRIN RIN", enDesc: "BRIN RIN datasets" },
  { method: "GET", path: "/indonesia/publishers", idDesc: "Penerbit GBIF Indonesia dan portal resmi", enDesc: "GBIF Indonesia publishers and official portals" },
  { method: "GET", path: "/gbif/live", params: { q: "Varanus komodoensis", limit: "3" }, idDesc: "Proksi langsung ke GBIF (cache 5 menit)", enDesc: "Live GBIF proxy (5-minute cache)" },
  { method: "GET", path: "/phylogeny/tree", params: { kingdom: "Animalia" }, idDesc: "Pohon taksonomi", enDesc: "Taxonomy tree" },
  { method: "POST", path: "/dna/match", body: JSON.stringify({ sequence: ">query\nATGGCTAAAGCTGGTCAAGCTAAAGCTGGT" }), idDesc: "Pencocokan sekuens (contoh pendek)", enDesc: "Sequence match (short example)" },
  { method: "POST", path: "/edna/analyze", body: JSON.stringify({ csv: "species,reads\nVaranus komodoensis,120\nRafflesia arnoldii,45\nPongo pygmaeus,30" }), idDesc: "Analisis eDNA dari CSV", enDesc: "eDNA analysis from CSV" },
];

export default function EndpointExplorer() {
  const { lang, t } = useI18n();
  const [idx, setIdx] = useState(0);
  const [out, setOut] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [copied, setCopied] = useState(false);

  const ep = ENDPOINTS[idx];
  const url = endpointUrl(ep.path, ep.params);
  const curl =
    ep.method === "GET"
      ? `curl -s "https://bio.transbulent.id${url}"`
      : `curl -s -X POST "https://bio.transbulent.id${url}" -H "Content-Type: application/json" -d '${ep.body}'`;

  async function run() {
    setState("loading");
    try {
      const res = await fetch(url, {
        method: ep.method,
        headers: ep.body ? { "Content-Type": "application/json", Accept: "application/json" } : { Accept: "application/json" },
        body: ep.body,
      });
      const text = JSON.stringify(await res.json(), null, 2);
      setOut(`HTTP ${res.status}\n${text.length > 3600 ? `${text.slice(0, 3600)}\n… (${t("dipotong untuk pratinjau", "truncated for preview")})` : text}`);
      setState(res.ok ? "ok" : "error");
    } catch (e) {
      setOut(e instanceof Error ? e.message : t("Gagal menghubungi API", "Could not reach the API"));
      setState("error");
    }
  }

  return (
    <div className="overflow-hidden rounded-[8px] border border-forest/[0.14] bg-white">
      <div className="grid md:grid-cols-[260px_1fr]">
        <ul className="max-h-[360px] overflow-y-auto border-b border-forest/[0.14] md:border-b-0 md:border-r" role="listbox" aria-label="Endpoint">
          {ENDPOINTS.map((e, i) => (
            <li key={e.path}>
              <button
                type="button"
                role="option"
                aria-selected={i === idx}
                onClick={() => {
                  setIdx(i);
                  setState("idle");
                  setOut("");
                }}
                className={`flex w-full items-center gap-2.5 border-b border-forest/[0.08] px-4 py-3 text-left transition-colors ${
                  i === idx ? "bg-canvas" : "hover:bg-canvas"
                }`}
              >
                <span className={`num-mono w-9 shrink-0 text-[10.5px] font-medium ${e.method === "GET" ? "text-brand" : "text-[#D97706]"}`}>{e.method}</span>
                <span className="num-mono truncate text-[12.5px]">{e.path}</span>
              </button>
            </li>
          ))}
        </ul>

        <div className="p-5 sm:p-6">
          <p className="text-[14.5px] text-forest/70">{lang === "en" ? ep.enDesc : ep.idDesc}</p>
          <div className="mt-4 flex items-center justify-between gap-3 rounded-[6px] bg-forest px-4 py-3">
            <code className="num-mono min-w-0 flex-1 overflow-x-auto whitespace-nowrap text-[12px] text-jade">{curl}</code>
            <button
              type="button"
              aria-label={t("Salin perintah curl", "Copy curl command")}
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
          <button type="button" className="btn-emerald-sm mt-4" onClick={run} disabled={state === "loading"}>
            <Play size={14} /> {state === "loading" ? t("Memanggil…", "Calling…") : t("Panggil endpoint", "Call endpoint")}
          </button>
          {state !== "idle" && (
            <pre
              className={`num-mono scrollbar-thin mt-4 max-h-[300px] overflow-auto rounded-[6px] border p-4 text-[12px] leading-relaxed ${
                state === "error" ? "border-[#E11D48]/30 bg-[#FFF1F2] text-[#E11D48]" : "border-forest/[0.14] bg-canvas text-forest/85"
              }`}
            >
              {state === "loading" ? t("Memuat…", "Loading…") : out}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
