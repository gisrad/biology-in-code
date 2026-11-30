"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Copy, Download, ExternalLink, MapPin } from "lucide-react";
import { IucnBadge, SourcePill } from "@/components/ui/Badges";
import { api, ApiError } from "@/lib/api";
import { copyText, downloadFasta, downloadGeoJson, speciesApa7, speciesBibtex } from "@/lib/citations";
import { BIOREGION_COLOR, IUCN_STYLE, fmtDate, fmtFixed, fmtInt, isTrue, safeUrl } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { GeoJsonFeatureCollection, IucnStatus, ProteinStructure, SpeciesDetailResponse, SpeciesPhoto } from "@/lib/types";
import Photo from "./Photo";
import dynamic from "next/dynamic";

const MolstarViewport = dynamic(() => import("@/components/struktur/MolstarViewport"), { ssr: false });

function ExtLink({ href, children, className = "btn-outline" }: { href?: string | null; children: React.ReactNode; className?: string }) {
  const u = safeUrl(href);
  if (!u) return null;
  return (
    <a href={u} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <ExternalLink size={13} aria-hidden />
    </a>
  );
}

function CopyButton({ getText, label, doneLabel, icon = true }: { getText: () => string; label: string; doneLabel: string; icon?: boolean }) {
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!done && !failed) return;
    const id = setTimeout(() => {
      setDone(false);
      setFailed(false);
    }, 1800);
    return () => clearTimeout(id);
  }, [done, failed]);
  return (
    <button
      type="button"
      className="btn-outline"
      onClick={async () => {
        const ok = await copyText(getText());
        setDone(ok);
        setFailed(!ok);
      }}
    >
      {icon && (done ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />)}
      <span aria-live="polite">{done ? doneLabel : failed ? "—" : label}</span>
    </button>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="mt-12 min-w-0">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b border-forest/[0.14] pb-3">
        <h2 className="text-[1.35rem] font-bold">{title}</h2>
        {hint && <p className="text-[13px] text-forest/60">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Gallery({ photos, alt }: { photos: SpeciesPhoto[]; alt: string }) {
  const { t } = useI18n();
  const [i, setI] = useState(0);
  const cur = photos[Math.min(i, photos.length - 1)];
  const src = safeUrl(cur?.url);
  const credit = [cur?.attribution, cur?.license].filter(Boolean).join(" · ");
  return (
    <div className="min-w-0">
      <div className="overflow-hidden rounded-[8px] border border-forest/[0.14]">
        <Photo
          src={cur?.url || cur?.thumb_url}
          alt={alt}
          ratio="aspect-[4/3]"
          eager
          label={t("Foto belum tersedia", "Photo unavailable")}
        />
      </div>
      {(credit || cur?.source) && (
        <p className="mt-2 text-[12px] leading-snug text-forest/60">
          {t("Foto", "Photo")}: {credit || "—"}
          {src && cur?.source && (
            <>
              {" · "}
              <a href={safeUrl(src)} target="_blank" rel="noopener noreferrer" className="text-brand hover:underline">
                {cur.source}
              </a>
            </>
          )}
        </p>
      )}
      {photos.length > 1 && (
        <ul className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-6">
          {photos.map((p, idx) => (
            <li key={`${p.url}-${idx}`}>
              <button
                type="button"
                onClick={() => setI(idx)}
                aria-label={t(`Foto ${idx + 1}`, `Photo ${idx + 1}`)}
                aria-current={idx === i}
                className={`block w-full overflow-hidden rounded-[5px] border-2 ${idx === i ? "border-brand" : "border-transparent hover:border-forest/30"}`}
              >
                <Photo src={p.thumb_url || p.url} alt={t(`Foto ${idx + 1} — ${alt}`, `Photo ${idx + 1} — ${alt}`)} ratio="aspect-square" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Skeleton() {
  return (
    <div className="mx-auto max-w-[1320px] px-5 py-10 sm:px-8" aria-busy="true">
      <div className="h-4 w-28 animate-pulse rounded bg-forest/[0.08]" />
      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <div className="aspect-[4/3] animate-pulse rounded-[8px] bg-forest/[0.07]" />
        <div className="space-y-3">
          <div className="h-9 w-3/4 animate-pulse rounded bg-forest/[0.08]" />
          <div className="h-5 w-1/2 animate-pulse rounded bg-forest/[0.06]" />
          <div className="h-40 animate-pulse rounded bg-forest/[0.05]" />
        </div>
      </div>
    </div>
  );
}

export default function SpeciesDetail({ slug }: { slug: string }) {
  const { t, lang } = useI18n();
  const [data, setData] = useState<SpeciesDetailResponse | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "notfound" | "error">("loading");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const ac = new AbortController();
    setState("loading");
    api
      .speciesDetail(slug, ac.signal)
      .then((r) => {
        setData(r);
        setState("ok");
      })
      .catch((e) => {
        if (ac.signal.aborted) return;
        setState(e instanceof ApiError && e.status === 404 ? "notfound" : "error");
      });
    return () => ac.abort();
  }, [slug, tick]);

  const [structures, setStructures] = useState<ProteinStructure[]>([]);
  const [structLoaded, setStructLoaded] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    setPreviewOpen(false);
    setStructLoaded(false);
    const ac = new AbortController();
    api
      .structures({ species: slug, limit: 6 }, ac.signal)
      .then((res) => setStructures(res.items))
      .catch(() => setStructures([]))
      .finally(() => {
        if (!ac.signal.aborted) setStructLoaded(true);
      });
    return () => ac.abort();
  }, [slug]);

  useEffect(() => {
    if (data?.scientific_name) document.title = `${data.common_name_id || data.scientific_name} — BIO`;
  }, [data]);

  const photos = useMemo<SpeciesPhoto[]>(() => {
    if (!data) return [];
    if (data.photos?.length) return data.photos;
    return data.primary_photo_url
      ? [
          {
            url: data.primary_photo_url,
            thumb_url: data.primary_photo_thumb,
            attribution: data.primary_photo_attribution,
            license: data.primary_photo_license,
          },
        ]
      : [];
  }, [data]);

  const back = (
    <Link href="/spesies" className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-brand hover:underline">
      <ArrowLeft size={14} aria-hidden /> {t("Semua spesies", "All species")}
    </Link>
  );

  if (state === "loading") return <Skeleton />;

  if (state !== "ok" || !data) {
    const nf = state === "notfound";
    return (
      <div className="mx-auto max-w-[1320px] px-5 py-12 sm:px-8">
        {back}
        <div className="card mt-6 max-w-2xl p-6">
          <p className="font-semibold">
            {nf ? t("Spesies tidak ditemukan.", "Species not found.") : t("Dossier spesies belum dapat dimuat.", "The species dossier could not be loaded.")}
          </p>
          <p className="mt-1 text-[14px] text-forest/65">
            {nf
              ? t(`Tidak ada spesies dengan kode “${slug}” di katalog.`, `No species with slug “${slug}” in the catalogue.`)
              : t("API tidak merespons. Tidak ada data pengganti yang ditampilkan.", "The API is not responding. No substitute data is shown.")}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {!nf && (
              <button type="button" className="btn-outline" onClick={() => setTick((n) => n + 1)}>
                {t("Coba lagi", "Retry")}
              </button>
            )}
            <Link href="/spesies" className="btn-outline">
              {t("Buka katalog", "Open catalogue")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const s = data;
  const name = s.common_name_id || s.scientific_name;
  const shownName = lang === "en" && s.common_name_en ? s.common_name_en : name;
  const occ = s.occurrences ?? [];
  const iucn = IUCN_STYLE[s.iucn_status as IucnStatus] ?? IUCN_STYLE.NE;
  const hasSeq = !!s.sequence;
  const fastaHeader = `${s.accession ?? slug} ${s.definition || s.scientific_name}`.trim();
  const fastaText = hasSeq ? `>${fastaHeader}\n${(s.sequence as string).match(/.{1,70}/g)?.join("\n") ?? ""}\n` : "";

  const geo = (): GeoJsonFeatureCollection => ({
    type: "FeatureCollection",
    features: occ.map((o) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [o.lon, o.lat] },
      properties: {
        gbif_id: o.gbif_id,
        scientific_name: s.scientific_name,
        event_date: o.event_date ?? null,
        state_province: o.state_province ?? null,
        institution_code: o.institution_code ?? null,
        basis_of_record: o.basis_of_record ?? null,
        recorded_by: o.recorded_by ?? null,
        occurrence_url: o.occurrence_url,
      },
    })),
  });

  const taxonomy: Array<[string, string | null | undefined]> = [
    ["Kingdom", s.kingdom],
    [t("Filum", "Phylum"), s.phylum],
    [t("Kelas", "Class"), s.class_name],
    [t("Bangsa", "Order"), s.order_name],
    [t("Famili", "Family"), s.family],
    [t("Genus", "Genus"), s.genus],
  ];

  return (
    <article className="mx-auto max-w-[1320px] px-5 py-8 sm:px-8 sm:py-10">
      {back}

      <div className="mt-5 grid gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-12">
        <Gallery photos={photos} alt={t(`Foto ${name} (${s.scientific_name})`, `Photo of ${shownName} (${s.scientific_name})`)} />

        <div className="min-w-0">
          {s.family && <p className="eyebrow text-brand">{s.family}</p>}
          <h1 className="mt-1 text-[clamp(1.9rem,3.4vw,2.7rem)] font-extrabold leading-[1.08] [overflow-wrap:anywhere]">{shownName}</h1>
          <p className="sci mt-1.5 text-[19px] text-forest/75 [overflow-wrap:anywhere]">{s.scientific_name}</p>
          {lang === "id" && s.common_name_en && <p className="mt-1 text-[14px] text-forest/60">{s.common_name_en}</p>}

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px]">
            <span className="inline-flex items-center gap-2">
              <IucnBadge status={s.iucn_status} lang={lang} />
              <span className="text-forest/70">{lang === "en" ? iucn.enLabel : iucn.idLabel}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: BIOREGION_COLOR[s.bioregion] ?? "#6b7280" }} aria-hidden />
              {s.bioregion}
            </span>
            {isTrue(s.endemic) && <span className="font-semibold text-brand">{t("Endemik Indonesia", "Endemic to Indonesia")}</span>}
            {isTrue(s.protected_ri) && <span className="font-semibold text-forest/80">{t("Dilindungi", "Protected")}</span>}
          </div>

          {s.summary_id && <p className="mt-5 max-w-prose text-[15.5px] leading-[1.7] text-forest/80">{s.summary_id}</p>}

          <dl className="mt-6 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 border-t border-forest/[0.14] pt-4 text-[14px]">
            {taxonomy
              .filter(([, v]) => !!v)
              .map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-forest/55">{k}</dt>
                  <dd className="sci [overflow-wrap:anywhere]">{v}</dd>
                </div>
              ))}
            {s.habit && (
              <div className="contents">
                <dt className="text-forest/55">{t("Habitus", "Habit")}</dt>
                <dd>{s.habit}</dd>
              </div>
            )}
            {!!s.organ_tags?.length && (
              <div className="contents">
                <dt className="text-forest/55">{t("Organ terfoto", "Photographed organs")}</dt>
                <dd>{s.organ_tags.map((o) => o.replace(/_/g, " ")).join(", ")}</dd>
              </div>
            )}
            <div className="contents">
              <dt className="text-forest/55">{t("Catatan GBIF ID", "GBIF ID records")}</dt>
              <dd className="num-mono">{fmtInt(s.occurrence_count, lang)}</dd>
            </div>
          </dl>

          <div className="mt-6 flex flex-wrap gap-2">
            <Link href={`/peta?species=${encodeURIComponent(s.slug)}`} className="btn-emerald !py-2.5 text-[14px]">
              <MapPin size={15} aria-hidden /> {t("Lihat di peta", "View on map")}
            </Link>
            <ExtLink href={s.gbif_species_url}>GBIF</ExtLink>
            <ExtLink href={s.plantnet_url}>Pl@ntNet</ExtLink>
          </div>
        </div>
      </div>

      <Section title={t("Barkode DNA", "DNA barcode")}>
        {hasSeq || s.accession ? (
          <div className="card min-w-0 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <SourcePill label="NCBI GenBank" />
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
              <div className="min-w-0">
                <dt className="eyebrow !text-[10.5px] text-forest/55">{t("Aksesi", "Accession")}</dt>
                <dd className="num-mono mt-0.5 text-[14px] font-semibold [overflow-wrap:anywhere]">
                  {safeUrl(s.accession_url) && s.accession ? (
                    <a href={safeUrl(s.accession_url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand hover:underline">
                      {s.accession} <ExternalLink size={12} aria-hidden />
                    </a>
                  ) : (
                    s.accession ?? "—"
                  )}
                </dd>
              </div>
              <div>
                <dt className="eyebrow !text-[10.5px] text-forest/55">{t("Gen", "Gene")}</dt>
                <dd className="num-mono mt-0.5 text-[14px] font-semibold">{s.gene ?? "—"}</dd>
              </div>
              <div>
                <dt className="eyebrow !text-[10.5px] text-forest/55">{t("Panjang", "Length")}</dt>
                <dd className="num-mono mt-0.5 text-[14px] font-semibold">{s.bp_length ? `${fmtInt(s.bp_length, lang)} bp` : "—"}</dd>
              </div>
              <div>
                <dt className="eyebrow !text-[10.5px] text-forest/55">GC</dt>
                <dd className="num-mono mt-0.5 text-[14px] font-semibold">
                  {typeof s.gc_percent === "number" ? `${fmtFixed(s.gc_percent, 1, lang)}%` : "—"}
                </dd>
              </div>
            </dl>
            {s.definition && <p className="mt-3 text-[13px] leading-snug text-forest/65 [overflow-wrap:anywhere]">{s.definition}</p>}
            {hasSeq ? (
              <>
                <pre
                  tabIndex={0}
                  aria-label={t("Sekuens FASTA", "FASTA sequence")}
                  className="num-mono mt-4 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-[6px] border border-forest/[0.14] bg-canvas p-3 text-[12px] leading-relaxed"
                >
                  {fastaText}
                </pre>
                <div className="mt-3 flex flex-wrap gap-2">
                  <CopyButton getText={() => fastaText} label={t("Salin FASTA", "Copy FASTA")} doneLabel={t("Tersalin", "Copied")} />
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => downloadFasta(s.slug, fastaHeader, s.sequence as string)}
                  >
                    <Download size={14} aria-hidden /> {t("Unduh .fasta", "Download .fasta")}
                  </button>
                  <Link href="/identifikasi" className="btn-outline">
                    {t("Cocokkan sekuens", "Match a sequence")}
                  </Link>
                </div>
              </>
            ) : (
              <p className="mt-4 text-[14px] text-forest/70">
                {t("Sekuens tidak disertakan dalam katalog ini; buka aksesi di NCBI untuk berkas lengkap.", "The sequence is not included in this catalogue; open the accession at NCBI for the full record.")}
              </p>
            )}
          </div>
        ) : (
          <div className="card max-w-2xl p-5">
            <p className="font-semibold">{t("Belum tersedia di NCBI GenBank", "Not yet available in NCBI GenBank")}</p>
            <p className="mt-1 text-[14px] leading-relaxed text-forest/70">
              {t(
                "Belum ada barkode DNA untuk spesies ini yang tertaut ke katalog. Sampel fisik dapat disekuensing lewat laboratorium genom di Indonesia.",
                "No DNA barcode for this species is linked to the catalogue yet. A physical sample can be sequenced through genome laboratories in Indonesia.",
              )}
            </p>
            <Link href="/layanan-genom" className="btn-outline mt-4">
              {t("Layanan sekuensing genom", "Genome sequencing services")}
            </Link>
          </div>
        )}
      </Section>

      <Section
        title={t("Struktur Protein 3D", "3D Protein Structures")}
        hint={
          structures.length
            ? t("RCSB PDB & AlphaFold DB v6 (Mol* 3D)", "RCSB PDB & AlphaFold DB v6 (Mol* 3D)")
            : undefined
        }
      >
        {!structLoaded ? (
          <div className="card h-24 animate-pulse p-5" />
        ) : structures.length === 0 ? (
          <div className="card max-w-2xl p-5">
            <p className="font-semibold">
              {t("Belum tersedia di katalog struktur PDB / AlphaFold DB terkurasi", "Not yet in curated PDB / AlphaFold DB catalog")}
            </p>
            <p className="mt-1 text-[14px] leading-relaxed text-forest/70">
              {t(
                "Anda dapat mencari langsung di RCSB/UniProt melalui Studio Struktur 3D atau mengajukan karakterisasi sampel melalui ELSA BRIN.",
                "Search live RCSB/UniProt records in the 3D Structure Studio or request sample sequencing through ELSA BRIN.",
              )}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/struktur" className="btn-outline">
                {t("Buka Studio Struktur 3D", "Open 3D Structure Studio")}
              </Link>
              <Link href="/layanan-genom" className="btn-outline">
                {t("Layanan sekuensing ELSA BRIN", "ELSA BRIN sequencing services")}
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {structures.map((st) => (
              <div key={st.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`num-mono rounded px-2 py-0.5 text-[11px] font-bold ${
                          st.source_type === "PDB" ? "bg-forest text-jade" : "bg-sky-100 text-sky-900"
                        }`}
                      >
                        {st.source_type === "PDB" ? `RCSB PDB ${st.pdb_id}` : `AlphaFold ${st.uniprot_acc}`}
                      </span>
                      <span className="rounded bg-canvas px-2 py-0.5 text-[11px] font-semibold text-forest/75">
                        {st.relation_type === "BARCODE_GENE"
                          ? t(`Produk Gen Barkode (${s.gene ?? st.gene_name})`, `Barcode Locus (${s.gene ?? st.gene_name})`)
                          : t("Protein Fungsional Spesies", "Species Functional Protein")}
                      </span>
                    </div>
                    <h3 className="mt-2 text-lg font-bold text-forest">{st.protein_name}</h3>
                    <p className="mt-1 max-w-2xl text-[13.5px] text-forest/75">
                      {lang === "en" ? st.summary_en : st.summary_id}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewOpen((v) => !v)}
                      className="btn-emerald-sm"
                    >
                      {previewOpen ? t("Tutup Pratinjau 3D", "Hide 3D Preview") : t("Muat Pratinjau 3D", "Load 3D Preview")}
                    </button>
                    <Link href={`/struktur?id=${encodeURIComponent(st.id)}`} className="btn-outline">
                      {t("Buka di Studio 3D", "Open in 3D Studio")}
                    </Link>
                  </div>
                </div>
                {previewOpen && (
                  <div className="mt-4">
                    <MolstarViewport
                      bcifUrl={st.bcif_url}
                      cifUrl={st.cif_url}
                      label={st.protein_name}
                      isAlphaFold={st.source_type === "ALPHAFOLD"}
                      heightClass="h-[380px] sm:h-[440px]"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section
        title={t("Catatan Lapangan GBIF Indonesia", "GBIF Indonesia field records")}
        hint={
          occ.length
            ? t(
                `${fmtInt(occ.length, lang)} catatan berkoordinat dari ${fmtInt(s.occurrence_count, lang)}`,
                `${fmtInt(occ.length, lang)} georeferenced records of ${fmtInt(s.occurrence_count, lang)}`,
              )
            : undefined
        }
      >
        {occ.length === 0 ? (
          <p className="card p-5 text-[14px] text-forest/70">
            {t("Belum ada catatan berkoordinat untuk spesies ini.", "No georeferenced records for this species yet.")}
          </p>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-forest/[0.14] bg-canvas text-forest/60">
                  {[t("Tanggal", "Date"), t("Provinsi", "Province"), t("Koordinat", "Coordinates"), t("Pencatat", "Recorded by"), t("Institusi", "Institution"), t("Jenis", "Basis"), ""].map((h, i) => (
                    <th key={i} scope="col" className="eyebrow whitespace-nowrap px-3 py-2.5 !text-[10.5px] font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {occ.map((o) => (
                  <tr key={o.gbif_id} className="border-b border-forest/[0.08] last:border-b-0 align-top">
                    <td className="num-mono whitespace-nowrap px-3 py-2">{fmtDate(o.event_date, lang)}</td>
                    <td className="px-3 py-2">{o.state_province || "—"}</td>
                    <td className="num-mono whitespace-nowrap px-3 py-2 text-[12.5px]">
                      {fmtFixed(o.lat, 4, lang)}, {fmtFixed(o.lon, 4, lang)}
                    </td>
                    <td className="px-3 py-2">{o.recorded_by || "—"}</td>
                    <td className="num-mono px-3 py-2 text-[12.5px]">{o.institution_code || "—"}</td>
                    <td className="px-3 py-2 text-forest/70">{o.basis_of_record ? o.basis_of_record.toLowerCase().replace(/_/g, " ") : "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {safeUrl(o.occurrence_url) && (
                        <a
                          href={safeUrl(o.occurrence_url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
                          aria-label={t(`Buka catatan ${o.gbif_id} di GBIF`, `Open record ${o.gbif_id} on GBIF`)}
                        >
                          GBIF <ExternalLink size={12} aria-hidden />
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title={t("Sitasi & ekspor", "Cite & export")}>
        <div className="flex flex-wrap gap-2">
          <CopyButton getText={() => speciesApa7(s)} label={t("Salin APA 7", "Copy APA 7")} doneLabel={t("Tersalin", "Copied")} />
          <CopyButton getText={() => speciesBibtex(s)} label={t("Salin BibTeX", "Copy BibTeX")} doneLabel={t("Tersalin", "Copied")} />
          <button
            type="button"
            className="btn-outline disabled:cursor-not-allowed disabled:opacity-50"
            disabled={occ.length === 0}
            onClick={() => downloadGeoJson(`${s.slug}-gbif-id`, geo())}
          >
            <Download size={14} aria-hidden /> {t("Unduh GeoJSON catatan", "Download records GeoJSON")}
          </button>
        </div>
        <p className="mt-3 max-w-2xl text-[12.5px] leading-relaxed text-forest/60">
          {t(
            "Data bersumber dari GBIF Indonesia dan NCBI GenBank; foto milik fotografer masing-masing sesuai lisensinya.",
            "Data come from GBIF Indonesia and NCBI GenBank; photos belong to their photographers under the licences shown.",
          )}
        </p>
      </Section>
    </article>
  );
}
