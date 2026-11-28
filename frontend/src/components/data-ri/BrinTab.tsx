"use client";

import { useEffect, useState } from "react";
import { Radio, Search } from "lucide-react";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { fmtDate, fmtInt } from "@/lib/format";
import { SourcePill } from "@/components/ui/Badges";
import type { BrinDatasetsResponse } from "@/lib/types";
import { EmptyBlock, ErrorBlock, ExtLink, LoadingBlock, errMsg, useDebounced } from "./shared";

type Cat = "" | "genomik" | "biodiversitas";

export default function BrinTab() {
  const { t, lang } = useI18n();
  const [cat, setCat] = useState<Cat>("");
  const [q, setQ] = useState("");
  const [live, setLive] = useState(false);
  const dq = useDebounced(q.trim());
  const [data, setData] = useState<BrinDatasetsResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const needsQuery = live && !dq;

  useEffect(() => {
    if (needsQuery) {
      setData(null);
      setErr(null);
      setLoading(false);
      return;
    }
    const ac = new AbortController();
    setLoading(true);
    setErr(null);
    api
      .brinDatasets({ q: dq || undefined, category: cat || undefined, live: live ? 1 : undefined, limit: live ? 25 : 60 }, ac.signal)
      .then((r) => {
        setData(r);
        setLoading(false);
      })
      .catch((e) => {
        if (ac.signal.aborted) return;
        setErr(errMsg(e));
        setData(null);
        setLoading(false);
      });
    return () => ac.abort();
  }, [dq, cat, live, needsQuery]);

  const cats: { id: Cat; label: string }[] = [
    { id: "", label: t("Semua", "All") },
    { id: "genomik", label: t("Genomik", "Genomics") },
    { id: "biodiversitas", label: t("Biodiversitas", "Biodiversity") },
  ];
  const items = data?.items ?? [];

  return (
    <div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2">
          {cats.map((c) => (
            <button
              key={c.id}
              onClick={() => setCat(c.id)}
              aria-pressed={cat === c.id}
              className={`rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                cat === c.id ? "border-forest bg-forest text-white" : "border-forest/[0.14] bg-white text-forest/70 hover:border-forest/40"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="relative block w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-forest/40" aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("Cari judul, penulis, subjek…", "Search title, author, subject…")}
              aria-label={t("Cari dataset", "Search datasets")}
              className="w-full rounded-[6px] border border-forest/[0.14] bg-white py-2 pl-9 pr-3 text-[14px] outline-none focus:border-brand"
            />
          </label>
          <button
            onClick={() => setLive((v) => !v)}
            aria-pressed={live}
            className={`inline-flex items-center justify-center gap-2 rounded-[6px] border px-3.5 py-2 text-[13px] font-medium transition-colors ${
              live ? "border-brand bg-brand text-white" : "border-forest/[0.14] bg-white text-forest/75 hover:border-forest/40"
            }`}
          >
            <Radio className="h-4 w-4" aria-hidden />
            {t("Kueri Langsung API BRIN RIN", "Live BRIN RIN API query")}
          </button>
        </div>
      </div>

      <p className="mt-3 text-[13px] text-forest/60">
        {live
          ? t(
              "Mode langsung: kueri dikirim ke data.brin.go.id saat Anda mengetik. Isi kolom pencarian.",
              "Live mode: queries are sent to data.brin.go.id as you type. Enter a search term.",
            )
          : t(
              "Menampilkan dataset BRIN RIN yang tersimpan di basis data kami.",
              "Showing BRIN RIN datasets stored in our database.",
            )}
      </p>

      <div className="mt-5">
        {needsQuery ? (
          <EmptyBlock>{t("Masukkan kata kunci untuk menjalankan kueri langsung.", "Enter a keyword to run the live query.")}</EmptyBlock>
        ) : loading ? (
          <LoadingBlock label={t("Memuat dataset…", "Loading datasets…")} />
        ) : err ? (
          <ErrorBlock
            title={t("API belum dapat dijangkau. Dataset tidak ditampilkan.", "API unreachable. No datasets shown.")}
            detail={err}
          />
        ) : items.length === 0 ? (
          <EmptyBlock>{t("Tidak ada dataset yang cocok.", "No matching datasets.")}</EmptyBlock>
        ) : (
          <>
            <p className="num-mono mb-3 text-[12px] text-forest/55">
              {fmtInt(data?.total ?? items.length, lang)} {t("dataset", "datasets")}
              {data?.live ? ` · ${t("langsung dari data.brin.go.id", "live from data.brin.go.id")}` : ""}
            </p>
            <ul className="grid gap-4 md:grid-cols-2">
              {items.map((d) => (
                <li key={d.global_id || d.url} className="card flex min-w-0 flex-col p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    {d.category ? (
                      <SourcePill label={d.category === "genomik" ? t("Genomik", "Genomics") : d.category === "biodiversitas" ? t("Biodiversitas", "Biodiversity") : d.category} />
                    ) : null}
                    {d.published_at ? <span className="num-mono text-[12px] text-forest/50">{fmtDate(d.published_at, lang)}</span> : null}
                  </div>
                  <h3 className="mt-3 break-words text-[16px] font-semibold leading-snug text-forest">{d.title}</h3>
                  {d.authors && d.authors.length > 0 ? (
                    <p className="mt-1.5 line-clamp-2 text-[13px] text-forest/65">{d.authors.join("; ")}</p>
                  ) : null}
                  {d.description ? <p className="mt-2 line-clamp-3 text-[13px] leading-relaxed text-forest/70">{d.description}</p> : null}
                  {d.subjects && d.subjects.length > 0 ? (
                    <p className="mt-2 text-[12px] text-forest/50">{d.subjects.slice(0, 4).join(" · ")}</p>
                  ) : null}
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4 text-[13px]">
                    <span className="num-mono min-w-0 break-all text-[11.5px] text-forest/50">{d.global_id}</span>
                    <ExtLink href={d.url}>{t("Buka dataset", "Open dataset")}</ExtLink>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
