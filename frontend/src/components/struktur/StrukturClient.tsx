"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  Atom,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  FlaskConical,
  Search,
  Sparkles,
} from "lucide-react";
import { api } from "@/lib/api";
import { copyText } from "@/lib/citations";
import { BIOREGION_COLOR, fmtFixed, fmtInt, safeUrl } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type {
  LiveStructureHit,
  ProteinStructure,
  ProteinStructureDetail,
  StructureDomain,
} from "@/lib/types";

const MolstarViewport = dynamic(() => import("./MolstarViewport"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[52vh] min-h-[340px] md:h-[620px] items-center justify-center rounded-[10px] border border-forest/[0.2] bg-[#071410] text-white">
      <div className="flex flex-col items-center gap-2">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-jade/30 border-t-jade" />
        <span className="num-mono text-xs text-white/75">Mol* WebGL2…</span>
      </div>
    </div>
  ),
});

type StudioTab = "atlas" | "live" | "local";

const CATEGORIES: Array<{ id: string; idLabel: string; enLabel: string }> = [
  { id: "", idLabel: "Semua", enLabel: "All" },
  { id: "EXPERIMENTAL_PDB", idLabel: "Eksperimental PDB", enLabel: "Experimental PDB" },
  { id: "VENOM_DEFENSE", idLabel: "Toksin & Pertahanan", enLabel: "Venom & Defense" },
  { id: "ECOLOGICAL_ENZYME", idLabel: "Enzim Ekologis", enLabel: "Ecological Enzymes" },
  { id: "SENSORY_PIGMENT", idLabel: "Sensorik & Pigmen", enLabel: "Sensory & Pigment" },
  { id: "BARCODE_PROTEIN", idLabel: "Gen Barkode", enLabel: "Barcode Locus" },
];

const PLDDT_TIERS: Array<[string, string, string, string]> = [
  ["#0053D6", "> 90", "Sangat tinggi", "Very high"],
  ["#65CBF3", "70–90", "Cukup yakin", "Confident"],
  ["#FFDB13", "50–70", "Rendah", "Low"],
  ["#FF7D45", "< 50", "Sangat rendah / disordered", "Very low / disordered"],
];

export default function StrukturClient() {
  const { lang, t } = useI18n();
  const searchParams = useSearchParams();
  const paramId = searchParams.get("id") ?? "";
  const paramSpecies = searchParams.get("species") ?? "";

  const [tab, setTab] = useState<StudioTab>("atlas");
  const [items, setItems] = useState<ProteinStructure[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");

  const [selectedId, setSelectedId] = useState<string>(paramId);
  const [detail, setDetail] = useState<ProteinStructureDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Live search state
  const [liveQ, setLiveQ] = useState("2VH3");
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveHits, setLiveHits] = useState<LiveStructureHit[]>([]);
  const [liveActive, setLiveActive] = useState<LiveStructureHit | null>(null);
  const [liveErr, setLiveErr] = useState<string | null>(null);

  // Local private file state
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // Focus residue domain & PAE preview toggle
  const [focusRange, setFocusRange] = useState<{ start: number; end: number; key: number } | null>(null);
  const [showPae, setShowPae] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Load curated catalog
  useEffect(() => {
    const ac = new AbortController();
    setLoadingList(true);
    setListError(null);
    api
      .structures({ limit: 60 }, ac.signal)
      .then((res) => {
        setItems(res.items);
        setTotal(res.total);
        if (!paramId) {
          const matchBySpecies = paramSpecies
            ? res.items.find((x) => x.slug.toLowerCase() === paramSpecies.toLowerCase())
            : undefined;
          const initial = matchBySpecies ?? res.items[0];
          if (initial) setSelectedId(initial.id);
        }
      })
      .catch((err) => {
        if (!ac.signal.aborted) {
          setListError(err instanceof Error ? err.message : t("Gagal memuat katalog struktur.", "Failed loading structure catalog."));
        }
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoadingList(false);
      });
    return () => ac.abort();
  }, [paramId, paramSpecies, t]);

  // Sync URL ?id= changes
  useEffect(() => {
    if (paramId) setSelectedId(paramId);
  }, [paramId]);

  // Fetch full detail + dynamic anti-link-rot AlphaFold URLs
  useEffect(() => {
    if (!selectedId || tab !== "atlas") return;
    const ac = new AbortController();
    setLoadingDetail(true);
    setShowPae(false);
    setFocusRange(null);
    api
      .structureDetail(selectedId, ac.signal)
      .then((d) => setDetail(d))
      .catch(() => {
        if (!ac.signal.aborted) setDetail(null);
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoadingDetail(false);
      });
    return () => ac.abort();
  }, [selectedId, tab]);

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return items.filter((item) => {
      if (category && item.category !== category) return false;
      if (!ql) return true;
      return (
        item.protein_name.toLowerCase().includes(ql) ||
        item.organism_name.toLowerCase().includes(ql) ||
        (item.species?.common_name_id ?? "").toLowerCase().includes(ql) ||
        (item.pdb_id ?? "").toLowerCase().includes(ql) ||
        (item.uniprot_acc ?? "").toLowerCase().includes(ql) ||
        (item.gene_name ?? "").toLowerCase().includes(ql)
      );
    });
  }, [items, category, q]);

  const runLiveSearch = async (queryStr: string) => {
    const trimmed = queryStr.trim();
    if (!trimmed) return;
    setLiveLoading(true);
    setLiveErr(null);
    try {
      const res = await api.structuresLive(trimmed);
      setLiveHits(res.items);
      if (res.items.length > 0) {
        setLiveActive(res.items[0]);
      } else {
        setLiveErr(
          t(
            `Tidak ditemukan struktur PDB/AlphaFold untuk '${trimmed}'. Coba kode PDB (2VH3, 1Z9H) atau UniProt ID (E2IYB3).`,
            `No PDB/AlphaFold match for '${trimmed}'. Try a PDB ID (2VH3) or UniProt accession (E2IYB3).`,
          ),
        );
      }
    } catch (err) {
      setLiveErr(err instanceof Error ? err.message : t("Pencarian langsung gagal.", "Live search failed."));
    } finally {
      setLiveLoading(false);
    }
  };

  const handleDropFile = (f: File | null | undefined) => {
    if (!f) return;
    setLocalFile(f);
    setTab("local");
  };

  // Compute active viewer props cleanly across tabs
  const activeBcif =
    tab === "atlas" ? detail?.bcif_url : tab === "live" ? liveActive?.bcif_url : null;
  const activeCif =
    tab === "atlas" ? detail?.cif_url : tab === "live" ? liveActive?.cif_url : null;
  const activeLabel =
    tab === "local"
      ? localFile?.name ?? "local-structure"
      : tab === "live"
        ? liveActive?.protein_name ?? "Live PDB/AlphaFold"
        : detail?.protein_name ?? "Atlas Nusantara";
  const activeIsAf =
    tab === "atlas"
      ? detail?.source_type === "ALPHAFOLD"
      : tab === "live"
        ? liveActive?.source_type === "ALPHAFOLD"
        : false;

  const citeText = (kind: "apa" | "bib") => {
    if (!detail) return "";
    const srcLabel =
      detail.source_type === "PDB"
        ? `RCSB PDB ${detail.pdb_id}`
        : `AlphaFold Protein Structure Database (${detail.uniprot_acc})`;
    if (kind === "apa") {
      return `${detail.protein_name} [${detail.organism_name}]. ${srcLabel}. ${detail.source_url}. Visualized with Mol* (Sehnal et al., 2021, Nucleic Acids Res) on bio.transbulent.id.`;
    }
    return `@misc{bio_${detail.id.replace(/[^a-z0-9]/gi, "_")},
  title = {${detail.protein_name} (${detail.organism_name})},
  howpublished = {${srcLabel} via bio.transbulent.id},
  url = {${detail.source_url}},
  note = {Mol* 3D Viewer, Nucleic Acids Research 49(W1):W431-W437}
}`;
  };

  const doCopy = async (key: string, value: string) => {
    const ok = await copyText(value);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    }
  };

  return (
    <main className="mx-auto w-full max-w-[1320px] flex-1 px-5 py-8 sm:px-8 sm:py-10">
      {/* Header + 3-Tab Switcher */}
      <div className="mb-7 flex flex-col gap-4 border-b border-forest/[0.14] pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow mb-2 text-brand">
            {t("Atlas Struktur Molekuler Nusantara · Mol* v5", "Nusantara Molecular Structure Atlas · Mol* v5")}
          </p>
          <h1 className="text-[clamp(1.75rem,3.2vw,2.5rem)] font-bold leading-[1.08] text-forest">
            {t("Struktur Protein 3D Spesies Indonesia", "3D Protein Structures of Indonesian Species")}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-forest/70">
            {t(
              "Eksplorasi struktur kristal RCSB PDB dan model AlphaFold DB v6 yang tertaut ke katalog spesies riil Nusantara, lengkap dengan keyakinan pLDDT, fokus domain, dan inspektor file lokal privat.",
              "Explore experimental RCSB PDB crystals and AlphaFold DB v6 models linked to real Indonesian species, with pLDDT confidence coloring, domain focus, and private local file inspection.",
            )}
          </p>
        </div>

        <div
          role="tablist"
          aria-label={t("Mode struktur 3D", "3D structure mode")}
          className="flex flex-wrap gap-1 self-start rounded-lg border border-forest/[0.14] bg-white p-1 sm:grid sm:grid-cols-3"
        >
          {([
            ["atlas", t("Atlas Nusantara", "Nusantara Atlas"), Atom],
            ["live", t("Cari PDB / UniProt", "Live Search"), Search],
            ["local", t("File Lokal", "Local File"), FileUp],
          ] as const).map(([id, lbl, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-[5px] px-2.5 py-2 text-[11px] font-bold transition-colors sm:px-3 sm:text-xs ${
                tab === id ? "bg-forest text-jade" : "text-forest/75 hover:bg-canvas hover:text-forest"
              }`}
            >
              <Icon size={14} aria-hidden />
              <span>{lbl}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_1fr] lg:items-start">
        {/* LEFT RAIL: Selector / Live Search / Local Drop */}
        <aside className="min-w-0 space-y-4">
          {tab === "atlas" && (
            <div className="card space-y-3 p-4">
              <div className="flex items-center justify-between">
                <span className="eyebrow text-brand">
                  {t(`${fmtInt(filtered.length, lang)} dari ${fmtInt(total, lang)} struktur`, `${fmtInt(filtered.length, lang)} of ${fmtInt(total, lang)} structures`)}
                </span>
                <span className="num-mono text-[10.5px] text-forest/55">PDB + AFDB v6</span>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-forest/45" />
                <input
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t("Cari protein, spesies, PDB, UniProt…", "Search protein, species, PDB, UniProt…")}
                  className="w-full rounded-[5px] border border-forest/[0.16] bg-white py-2 pl-9 pr-3 text-sm text-forest focus:border-brand focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id || "all"}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      category === c.id
                        ? "border-brand bg-brand text-white"
                        : "border-forest/[0.14] bg-canvas text-forest/75 hover:border-brand"
                    }`}
                  >
                    {lang === "en" ? c.enLabel : c.idLabel}
                  </button>
                ))}
              </div>

              {loadingList && (
                <div className="space-y-2 pt-2">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-16 animate-pulse rounded-md bg-forest/[0.06]" />
                  ))}
                </div>
              )}

              {listError && (
                <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  {listError}
                </div>
              )}

              {!loadingList && !listError && (
                <ul className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
                  {filtered.map((item) => {
                    const active = item.id === selectedId;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedId(item.id)}
                          className={`flex w-full items-center gap-3 rounded-[7px] border p-2.5 text-left transition-colors ${
                            active
                              ? "border-brand bg-emerald-50/70 ring-1 ring-brand/25"
                              : "border-forest/[0.12] bg-white hover:border-brand/50 hover:bg-canvas"
                          }`}
                        >
                          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-[5px] border border-forest/[0.12] bg-canvas">
                            {item.species?.primary_photo_thumb ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.species.primary_photo_thumb}
                                alt={item.organism_name}
                                loading="lazy"
                                className="h-full w-full object-cover"
                              />
                            ) : null}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="truncate text-[12.5px] font-bold text-forest">
                                {item.species?.common_name_id ?? item.organism_name}
                              </span>
                              <span
                                className={`num-mono shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  item.source_type === "PDB"
                                    ? "bg-forest text-jade"
                                    : "bg-sky-100 text-sky-900"
                                }`}
                              >
                                {item.source_type === "PDB" ? `PDB ${item.pdb_id}` : item.uniprot_acc}
                              </span>
                            </div>
                            <p className="truncate text-[11px] italic text-forest/65">{item.organism_name}</p>
                            <p className="mt-0.5 truncate text-[11.5px] font-medium text-forest/85">{item.protein_name}</p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                  {filtered.length === 0 && (
                    <li className="rounded-md border border-forest/[0.12] bg-canvas p-4 text-center text-xs text-forest/65">
                      {t("Tidak ada struktur yang cocok dengan filter.", "No structures match your filters.")}
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}

          {tab === "live" && (
            <div className="card space-y-4 p-4">
              <div>
                <p className="eyebrow text-brand">{t("Kueri Langsung", "Live Upstream Query")}</p>
                <p className="mt-1 text-xs leading-relaxed text-forest/70">
                  {t(
                    "Masukkan kode PDB 4 karakter (misal 2VH3, 1Z9H), aksesi UniProt (E2IYB3, P79811), atau kata kunci protein.",
                    "Enter a 4-char PDB ID (e.g. 2VH3, 1Z9H), UniProt accession (E2IYB3, P79811), or keyword.",
                  )}
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runLiveSearch(liveQ);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={liveQ}
                  onChange={(e) => setLiveQ(e.target.value)}
                  placeholder="2VH3 / E2IYB3 / Rhincodon..."
                  className="min-w-0 flex-1 rounded-[5px] border border-forest/[0.16] bg-white px-3 py-2 text-sm text-forest focus:border-brand focus:outline-none"
                />
                <button type="submit" disabled={liveLoading} className="btn-emerald-sm shrink-0">
                  {liveLoading ? t("Mencari…", "Searching…") : t("Muat", "Load")}
                </button>
              </form>

              <div className="flex flex-wrap gap-1.5">
                {["2VH3", "E2IYB3", "P79811", "7SQP"].map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => {
                      setLiveQ(ex);
                      void runLiveSearch(ex);
                    }}
                    className="num-mono rounded border border-forest/[0.14] bg-canvas px-2 py-1 text-[11px] font-semibold text-forest/80 hover:border-brand hover:text-brand"
                  >
                    {ex}
                  </button>
                ))}
              </div>

              {liveErr && <p className="rounded bg-rose-50 p-2.5 text-xs text-rose-700">{liveErr}</p>}

              {liveHits.length > 0 && (
                <ul className="space-y-2">
                  {liveHits.map((h) => (
                    <li key={h.id}>
                      <button
                        type="button"
                        onClick={() => setLiveActive(h)}
                        className={`w-full rounded-md border p-3 text-left transition-colors ${
                          liveActive?.id === h.id
                            ? "border-brand bg-emerald-50/70"
                            : "border-forest/[0.12] bg-white hover:bg-canvas"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="num-mono text-xs font-bold text-brand">
                            {h.pdb_id ?? h.uniprot_acc}
                          </span>
                          <span className="num-mono text-[10px] text-forest/60">{h.source_type}</span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs font-semibold text-forest">{h.protein_name}</p>
                        <p className="mt-0.5 text-[11px] italic text-forest/65">{h.organism_name}</p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === "local" && (
            <div className="card space-y-4 p-4">
              <div>
                <p className="eyebrow text-brand">{t("Inspektor File Lokal 100% Privat", "100% Private Local Inspector")}</p>
                <p className="mt-1 text-xs leading-relaxed text-forest/70">
                  {t(
                    "Buka berkas .pdb, .cif, .bcif, atau .sdf hasil AlphaFold3 / ColabFold / eksperimen Anda langsung di GPU browser tanpa diunggah ke server.",
                    "Inspect your .pdb, .cif, .bcif, or .sdf files directly in your browser GPU without uploading data to any server.",
                  )}
                </p>
              </div>

              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  handleDropFile(e.dataTransfer.files?.[0]);
                }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors ${
                  dragOver
                    ? "border-brand bg-emerald-50"
                    : "border-forest/[0.2] bg-canvas hover:border-brand"
                }`}
              >
                <FileUp size={24} className="text-brand" aria-hidden />
                <span className="mt-2 text-xs font-bold text-forest">
                  {t("Tarik berkas ke sini atau klik untuk memilih", "Drag a file here or click to browse")}
                </span>
                <span className="num-mono mt-1 text-[10.5px] text-forest/55">.pdb · .cif · .mmcif · .bcif · .sdf</span>
                <input
                  type="file"
                  accept=".pdb,.ent,.cif,.mmcif,.bcif,.sdf,.mol"
                  className="sr-only"
                  onChange={(e) => handleDropFile(e.target.files?.[0])}
                />
              </label>

              {localFile && (
                <div className="rounded-md border border-brand/30 bg-emerald-50/60 p-3 text-xs">
                  <p className="font-bold text-forest">{localFile.name}</p>
                  <p className="num-mono mt-0.5 text-[11px] text-forest/70">
                    {(localFile.size / 1024).toFixed(1)} KB · {t("Dirender lokal", "Rendered locally")}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* pLDDT 4-Tier Color Reference */}
          <div className="card p-4">
            <p className="eyebrow mb-2.5 text-forest/70">{t("Skala Keyakinan AlphaFold (pLDDT)", "AlphaFold Confidence (pLDDT)")}</p>
            <ul className="space-y-1.5">
              {PLDDT_TIERS.map(([hex, range, idLbl, enLbl]) => (
                <li key={range} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-[3px] border border-black/10" style={{ backgroundColor: hex }} aria-hidden />
                    <span className="text-forest/80">{lang === "en" ? enLbl : idLbl}</span>
                  </span>
                  <span className="num-mono text-[11px] text-forest/65">{range}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        {/* RIGHT STAGE: 3D Mol* Canvas + Macro-Micro Species Context & Domains */}
        <section className="min-w-0 space-y-5">
          <div className="relative">
            <MolstarViewport
              bcifUrl={activeBcif}
              cifUrl={activeCif}
              label={activeLabel}
              isAlphaFold={activeIsAf}
              localFile={tab === "local" ? localFile : null}
              focusRange={focusRange}
            />

            {/* Floating Macro-Micro Species Overlay Card in Atlas mode */}
            {tab === "atlas" && detail?.species && (
              <div className="pointer-events-auto mt-3 flex items-center gap-3 rounded-lg border border-forest/[0.14] bg-white p-2.5 md:absolute md:left-3 md:top-3 md:mt-0 md:max-w-xs md:border-white/15 md:bg-[#0B1220]/85 md:text-white md:backdrop-blur-md">
                {detail.species.primary_photo_thumb && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={detail.species.primary_photo_thumb}
                    alt={detail.organism_name}
                    className="h-12 w-12 shrink-0 rounded-[5px] object-cover"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: BIOREGION_COLOR[detail.species.bioregion] ?? "#10B981" }}
                      aria-hidden
                    />
                    <span className="eyebrow !text-[9.5px] opacity-75">{detail.species.bioregion}</span>
                  </div>
                  <p className="truncate text-xs font-bold">{detail.species.common_name_id}</p>
                  <Link
                    href={`/spesies?id=${encodeURIComponent(detail.slug)}`}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline md:text-jade"
                  >
                    {t("Profil spesies →", "Species profile →")}
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* Detailed Scientific Context Panel (Atlas Mode) */}
          {tab === "atlas" && detail && (
            <div className="card space-y-5 p-5 sm:p-6">
              <div className="flex flex-col gap-3 border-b border-forest/[0.12] pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`num-mono rounded px-2 py-0.5 text-[11px] font-bold ${
                        detail.source_type === "PDB"
                          ? "bg-forest text-jade"
                          : "bg-sky-100 text-sky-900"
                      }`}
                    >
                      {detail.source_type === "PDB"
                        ? t(`Eksperimental RCSB PDB · ${detail.pdb_id}`, `Experimental RCSB PDB · ${detail.pdb_id}`)
                        : t(`Prediksi AI AlphaFold DB v6 · ${detail.uniprot_acc}`, `AI Prediction AlphaFold DB v6 · ${detail.uniprot_acc}`)}
                    </span>

                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                        detail.relation_type === "BARCODE_GENE"
                          ? "bg-emerald-100 text-emerald-900"
                          : "bg-forest/[0.08] text-forest/80"
                      }`}
                    >
                      {detail.relation_type === "BARCODE_GENE"
                        ? t(
                            `Produk Gen Barkode (${detail.species?.gene ?? detail.gene_name ?? "DNA"})`,
                            `Barcode Locus Protein (${detail.species?.gene ?? detail.gene_name ?? "DNA"})`,
                          )
                        : t("Protein Fungsional Spesies", "Species Functional Protein")}
                    </span>

                    {loadingDetail && (
                      <span className="num-mono text-[11px] text-forest/50">{t("Menyinkronkan…", "Syncing…")}</span>
                    )}
                  </div>

                  <h2 className="mt-2.5 text-xl font-bold text-forest">{detail.protein_name}</h2>
                  <p className="mt-0.5 text-sm italic text-forest/70">{detail.organism_name}</p>
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  {safeUrl(detail.source_url) && (
                    <a
                      href={safeUrl(detail.source_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-outline !py-1.5 !text-xs"
                    >
                      {detail.source_type === "PDB" ? "RCSB PDB" : "AlphaFold DB"}
                      <ExternalLink size={12} aria-hidden />
                    </a>
                  )}
                  {safeUrl(detail.uniprot_url) && (
                    <a
                      href={safeUrl(detail.uniprot_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-outline !py-1.5 !text-xs"
                    >
                      UniProt {detail.uniprot_acc}
                      <ExternalLink size={12} aria-hidden />
                    </a>
                  )}
                </div>
              </div>

              <p className="text-[14.5px] leading-relaxed text-forest/80">
                {lang === "en" ? detail.summary_en : detail.summary_id}
              </p>

              {/* Key Quantitative Specs */}
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-md border border-forest/[0.12] bg-canvas p-3">
                  <dt className="eyebrow !text-[10px] text-forest/55">{t("Panjang Rantai", "Sequence Length")}</dt>
                  <dd className="num-mono mt-1 text-base font-bold text-forest">{fmtInt(detail.length_aa, lang)} aa</dd>
                </div>
                <div className="rounded-md border border-forest/[0.12] bg-canvas p-3">
                  <dt className="eyebrow !text-[10px] text-forest/55">
                    {detail.source_type === "PDB" ? t("Resolusi", "Resolution") : "Mean pLDDT"}
                  </dt>
                  <dd className="num-mono mt-1 text-base font-bold text-brand">
                    {detail.source_type === "PDB"
                      ? detail.resolution_angstrom
                        ? `${fmtFixed(detail.resolution_angstrom, 2, lang)} Å`
                        : "—"
                      : detail.mean_plddt
                        ? fmtFixed(detail.mean_plddt, 1, lang)
                        : "—"}
                  </dd>
                </div>
                <div className="rounded-md border border-forest/[0.12] bg-canvas p-3">
                  <dt className="eyebrow !text-[10px] text-forest/55">{t("Metode / Sumber", "Method / Source")}</dt>
                  <dd className="mt-1 truncate text-xs font-semibold text-forest">{detail.method ?? detail.source_type}</dd>
                </div>
                <div className="rounded-md border border-forest/[0.12] bg-canvas p-3">
                  <dt className="eyebrow !text-[10px] text-forest/55">{t("Gen / Barkode", "Gene / Barcode")}</dt>
                  <dd className="num-mono mt-1 truncate text-xs font-semibold text-forest">
                    {detail.gene_name ?? detail.species?.gene ?? "—"}
                  </dd>
                </div>
              </dl>

              {/* Interactive UniProt Residue Domain Focus */}
              {detail.domains && detail.domains.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="eyebrow text-brand">
                      {t("Fokus Domain & Situs Fungsional (Klik untuk Zoom 3D)", "Functional Domains & Sites (Click to Focus 3D)")}
                    </span>
                    <Sparkles size={14} className="text-brand" aria-hidden />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {detail.domains.map((dom: StructureDomain, i: number) => (
                      <button
                        key={`${dom.type}-${dom.start}-${i}`}
                        type="button"
                        onClick={() => setFocusRange({ start: dom.start, end: dom.end, key: Date.now() })}
                        className="inline-flex items-center gap-1.5 rounded-md border border-forest/[0.14] bg-canvas px-2.5 py-1.5 text-left text-xs transition-colors hover:border-brand hover:bg-emerald-50/70"
                      >
                        <span className="font-semibold text-forest">{dom.description || dom.type}</span>
                        <span className="num-mono text-[10.5px] text-brand">
                          {dom.start === dom.end ? `aa ${dom.start}` : `${dom.start}–${dom.end}`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Actions + PAE + Citation + ELSA BRIN Bridge */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-forest/[0.12] pt-4">
                <div className="flex flex-wrap gap-2">
                  {safeUrl(detail.cif_url) && (
                    <a
                      href={safeUrl(detail.cif_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-outline !py-1.5 !text-xs"
                    >
                      <Download size={13} aria-hidden />
                      {t("Unduh .cif", "Download .cif")}
                    </a>
                  )}
                  {detail.pae_image_url && (
                    <button
                      type="button"
                      onClick={() => setShowPae((v) => !v)}
                      className="btn-outline !py-1.5 !text-xs"
                    >
                      {showPae ? t("Tutup Matriks PAE", "Hide PAE Matrix") : t("Lihat Matriks PAE", "View PAE Matrix")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void doCopy("apa", citeText("apa"))}
                    className="btn-outline !py-1.5 !text-xs"
                  >
                    {copiedKey === "apa" ? <Check size={13} /> : <Copy size={13} />}
                    {copiedKey === "apa" ? t("Tersalin", "Copied") : t("Sitasi APA 7", "Cite APA 7")}
                  </button>
                  <button
                    type="button"
                    onClick={() => void doCopy("bib", citeText("bib"))}
                    className="btn-outline !py-1.5 !text-xs"
                  >
                    {copiedKey === "bib" ? <Check size={13} /> : <Copy size={13} />}
                    BibTeX
                  </button>
                </div>

                <Link
                  href="/layanan-genom"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
                >
                  <FlaskConical size={13} aria-hidden />
                  {t("Butuh sekuensing di Indonesia? ELSA BRIN →", "Need Indonesian sequencing? ELSA BRIN →")}
                </Link>
              </div>

              {showPae && safeUrl(detail.pae_image_url) && (
                <div className="rounded-lg border border-forest/[0.14] bg-canvas p-4">
                  <p className="eyebrow mb-2 text-forest/70">
                    {t(
                      "Predicted Aligned Error (PAE) — Semakin hijau tua, semakin pasti jarak antardomain",
                      "Predicted Aligned Error (PAE) — Darker green indicates higher inter-domain confidence",
                    )}
                  </p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={safeUrl(detail.pae_image_url)}
                    alt={`PAE ${detail.protein_name}`}
                    className="max-h-72 rounded border border-forest/[0.1] bg-white object-contain"
                  />
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
