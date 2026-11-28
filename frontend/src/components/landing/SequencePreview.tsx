"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Loader2, ScanSearch } from "lucide-react";
import { api } from "@/lib/api";
import { CATALOG, ICONIC_IDS, catalogById } from "@/lib/catalog";
import { fmtEvalue, fmtFixed, fmtInt, REALM_LABEL } from "@/lib/format";
import type { SequenceMatchResponse, TaxonDetailResponse } from "@/lib/types";
import { IucnBadge, ProvenancePill } from "@/components/ui/Badges";

type Status = "idle" | "loading" | "done" | "offline" | "error";

function wrapFasta(header: string, seq: string): string {
  const lines = seq.match(/.{1,60}/g) ?? [];
  return `>${header}\n${lines.join("\n")}`;
}

export default function SequencePreview() {
  const [selected, setSelected] = useState<string>(ICONIC_IDS[0]);
  const [fasta, setFasta] = useState("");
  const [detail, setDetail] = useState<TaxonDetailResponse | null>(null);
  const [result, setResult] = useState<SequenceMatchResponse | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState<string>("");
  const abortRef = useRef<AbortController | null>(null);

  const runMatch = useCallback(async (text: string, signal?: AbortSignal) => {
    setStatus("loading");
    setMessage("");
    try {
      const r = await api.matchSequence(text, false, signal);
      if (signal?.aborted) return;
      setResult(r);
      if (!r.valid) {
        setStatus("error");
        setMessage(r.error || "Sekuens tidak valid. Gunakan huruf A, C, G, T, N.");
      } else {
        setStatus("done");
      }
    } catch {
      if (signal?.aborted) return;
      setStatus("offline");
      setResult(null);
    }
  }, []);

  const pick = useCallback(
    async (id: string) => {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      setSelected(id);
      setResult(null);
      setDetail(null);
      setStatus("loading");
      try {
        const d = await api.taxon(id, ac.signal);
        if (ac.signal.aborted) return;
        setDetail(d);
        const t = d.taxon;
        const text = wrapFasta(
          `contoh_${t.taxon_id} marker=${t.marker_gene} rujukan=${t.accession_id}`,
          t.reference_sequence.slice(0, 240),
        );
        setFasta(text);
        await runMatch(text, ac.signal);
      } catch {
        if (ac.signal.aborted) return;
        setFasta("");
        setStatus("offline");
      }
    },
    [runMatch],
  );

  useEffect(() => {
    void pick(ICONIC_IDS[0]);
    return () => abortRef.current?.abort();
  }, [pick]);

  const top = result?.valid ? result.matches[0] : undefined;
  const cat = catalogById(selected);
  const topId = top?.taxon_id ?? selected;

  return (
    <section id="sekuens" className="mx-auto max-w-[1320px] scroll-mt-20 px-3 sm:px-5" aria-labelledby="seq-h">
      <div className="grid overflow-hidden rounded-[10px] border border-forest/[0.14] lg:grid-cols-[1fr_1.05fr]">
        {/* Dark forest */}
        <div className="relative bg-forest p-6 text-white sm:p-10">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{ background: "radial-gradient(70% 60% at 0% 0%, rgba(4,120,87,0.4), transparent 70%)" }}
          />
          <div className="relative">
            <p className="eyebrow mb-4 text-jade">Sekuens ke peta</p>
            <h2 id="seq-h" className="text-[clamp(1.9rem,3.2vw,2.75rem)] font-bold leading-[1.05]">
              Satu barkode,
              <br />
              satu lokasi di peta.
            </h2>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-white/70">
              Pilih contoh barkode atau tempel FASTA Anda. Hasil pencocokan dihitung oleh backend terhadap
              pustaka rujukan ilustratif.
            </p>

            <div className="mt-7 flex flex-wrap gap-2" role="group" aria-label="Contoh takson">
              {ICONIC_IDS.map((id) => {
                const c = catalogById(id)!;
                const on = id === selected;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => void pick(id)}
                    aria-pressed={on}
                    className={`rounded-[5px] border px-3 py-2 text-left text-[13px] font-semibold transition-colors ${
                      on
                        ? "border-glow bg-brand text-white"
                        : "border-white/[0.14] text-white/80 hover:border-white/40 hover:bg-white/[0.06]"
                    }`}
                  >
                    {c.vern}
                  </button>
                );
              })}
            </div>

            <label htmlFor="fasta-in" className="eyebrow mb-2 mt-7 block text-white/60">
              FASTA
            </label>
            <textarea
              id="fasta-in"
              value={fasta}
              onChange={(e) => setFasta(e.target.value)}
              spellCheck={false}
              rows={7}
              placeholder={">sampel_01\nATGTCACCACAAACAGAGACTAAAGCAAGT…"}
              className="num-mono scrollbar-thin w-full resize-none rounded-[6px] border border-white/[0.14] bg-black/25 p-3.5 text-[12px] leading-relaxed text-jade placeholder:text-white/30 focus:border-glow focus:outline-none"
            />
            <button
              type="button"
              disabled={!fasta.trim() || status === "loading"}
              onClick={() => {
                abortRef.current?.abort();
                const ac = new AbortController();
                abortRef.current = ac;
                void runMatch(fasta, ac.signal);
              }}
              className="btn-emerald mt-3"
            >
              {status === "loading" ? <Loader2 size={16} className="animate-spin" /> : <ScanSearch size={16} />}
              Cocokkan sekuens
            </button>
          </div>
        </div>

        {/* Pure white */}
        <div className="bg-white p-6 sm:p-10" aria-live="polite">
          {status === "loading" && !result && (
            <div className="flex h-full min-h-[320px] items-center justify-center gap-3 text-forest/60">
              <Loader2 size={18} className="animate-spin" /> Mencocokkan…
            </div>
          )}

          {status === "offline" && (
            <div>
              <p className="eyebrow mb-3 text-[#D97706]">Backend tidak terjangkau</p>
              <p className="text-[15px] leading-relaxed text-forest/75">
                Pencocokan hidup memerlukan API di <span className="num-mono">/api/v1</span>. Berikut hanya
                metadata statis takson terpilih; tidak ada skor kemiripan yang ditampilkan.
              </p>
              {cat && (
                <div className="mt-6 rounded-[8px] border border-forest/[0.14] p-5">
                  <h3 className="text-[28px] font-bold leading-tight">{cat.vern}</h3>
                  <p className="sci mt-1 text-[17px] text-forest/75">{cat.sci}</p>
                  <p className="eyebrow mt-4 text-forest/60">
                    {cat.kingdom} · {REALM_LABEL[cat.realm]}
                  </p>
                </div>
              )}
              <Link href={`/explorer?taxon=${selected}`} className="btn-emerald mt-6">
                Buka di Peta H3 <ArrowRight size={16} />
              </Link>
            </div>
          )}

          {status === "error" && (
            <div>
              <p className="eyebrow mb-3 text-[#E11D48]">Sekuens ditolak</p>
              <p className="text-[15px] text-forest/75">{message}</p>
            </div>
          )}

          {top && result && status !== "offline" && status !== "error" && (
            <div className={status === "loading" ? "opacity-50" : ""}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="eyebrow text-brand">Kecocokan teratas</p>
                <ProvenancePill provenance={result.provenance} />
              </div>
              <h3 className="mt-3 text-[clamp(1.6rem,2.6vw,2.1rem)] font-bold leading-tight">{top.vernacular_name}</h3>
              <p className="sci mt-1 text-[18px] text-forest/80">{top.scientific_name}</p>

              <div className="mt-6">
                <div className="flex items-baseline justify-between">
                  <span className="eyebrow text-forest/60">Identitas</span>
                  <span className="num-slashed text-[34px] leading-none text-forest">
                    {fmtFixed(top.identity_pct)}
                    <span className="text-[18px] text-forest/50">%</span>
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-forest/[0.08]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-brand to-glow transition-all duration-700"
                    style={{ width: `${Math.min(100, top.identity_pct)}%` }}
                  />
                </div>
              </div>

              <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-forest/[0.14] pt-5 sm:grid-cols-3">
                <Kv k="E-value" v={fmtEvalue(top.e_value)} mono />
                <Kv k="Bit score" v={fmtFixed(top.bit_score, 1)} mono />
                <Kv k="Penanda" v={top.marker_gene} mono />
                <Kv k="Akses (placeholder)" v={top.accession_id} mono />
                <Kv k="BOLD BIN (placeholder)" v={top.bold_bin} mono />
                <Kv k="Zona" v={REALM_LABEL[top.realm]} />
                <div>
                  <dt className="eyebrow text-forest/55">IUCN</dt>
                  <dd className="mt-1">
                    <IucnBadge status={top.iucn_status} />
                  </dd>
                </div>
                <Kv k="Okurensi" v={fmtInt(top.occurrence_count)} mono />
                <Kv k="Panjang · GC" v={`${result.sequence_length} bp · ${fmtFixed(result.gc_content_pct, 1)}%`} mono />
              </dl>

              <p className="mt-4 rounded-[5px] border-l-2 border-[#D97706] bg-[#FFFBEB] px-3.5 py-2.5 text-[12.5px] leading-snug text-forest/75">
                Barkode rujukan ilustratif · kode aksesi placeholder. Skor menguji alur perhitungan, bukan
                identifikasi spesimen lapangan.
              </p>

              {detail && selected === top.taxon_id && (
                <p className="mt-5 text-[14px] leading-relaxed text-forest/70">{detail.taxon.ecological_notes_id}</p>
              )}

              {result.matches.length > 1 && (
                <ul className="mt-5 divide-y divide-forest/[0.1] border-t border-forest/[0.14]">
                  {result.matches.slice(1, 4).map((m) => (
                    <li key={m.taxon_id} className="flex items-center justify-between py-2.5 text-[13.5px]">
                      <span className="sci text-forest/80">{m.scientific_name}</span>
                      <span className="num-mono text-forest/60">{fmtFixed(m.identity_pct)}%</span>
                    </li>
                  ))}
                </ul>
              )}

              <Link href={`/explorer?taxon=${topId}`} className="btn-emerald mt-7">
                Buka di Peta H3 <ArrowRight size={16} />
              </Link>
            </div>
          )}
        </div>
      </div>
      <p className="eyebrow mt-3 px-1 !text-[10.5px] text-forest/50">
        {CATALOG.length} takson dalam pustaka rujukan ilustratif · identitas dihitung server-side, bukan simulasi peramban
      </p>
    </section>
  );
}

function Kv({ k, v, mono = false }: { k: string; v: string; mono?: boolean }) {
  return (
    <div>
      <dt className="eyebrow text-forest/55">{k}</dt>
      <dd className={`mt-1 text-[14px] font-semibold text-forest ${mono ? "num-mono !font-medium" : ""}`}>{v}</dd>
    </div>
  );
}
