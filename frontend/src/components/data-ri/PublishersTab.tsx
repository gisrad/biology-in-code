"use client";

import { useI18n } from "@/lib/i18n";
import { fmtInt } from "@/lib/format";
import type { PublishersResponse } from "@/lib/types";
import { EmptyBlock, ErrorBlock, ExtLink, LoadingBlock } from "./shared";

export default function PublishersTab({ data, error }: { data: PublishersResponse | null; error: string | null }) {
  const { t, lang } = useI18n();
  if (error)
    return (
      <ErrorBlock
        title={t("API belum dapat dijangkau. Daftar penerbit tidak ditampilkan.", "API unreachable. Publisher list not shown.")}
        detail={error}
      />
    );
  if (!data) return <LoadingBlock label={t("Memuat penerbit…", "Loading publishers…")} />;
  const list = [...data.publishers].sort((a, b) => (b.num_datasets || 0) - (a.num_datasets || 0));
  if (list.length === 0) return <EmptyBlock>{t("Belum ada data penerbit.", "No publisher data yet.")}</EmptyBlock>;

  return (
    <div>
      <p className="mb-4 max-w-2xl text-[14px] text-forest/70">
        {t(
          "Institusi Indonesia yang menerbitkan dataset keanekaragaman hayati melalui GBIF, diurutkan menurut jumlah dataset.",
          "Indonesian institutions publishing biodiversity datasets through GBIF, ordered by dataset count.",
        )}
      </p>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((p) => (
          <li key={p.org_key} className="card flex min-w-0 flex-col p-5">
            <div className="flex items-start justify-between gap-3">
              <h3 className="min-w-0 break-words text-[15.5px] font-semibold leading-snug text-forest">{p.title}</h3>
              <div className="shrink-0 text-right">
                <div className="num-mono text-[22px] font-medium leading-none text-brand">{fmtInt(p.num_datasets, lang)}</div>
                <div className="eyebrow mt-1 !text-[10px] text-forest/50">{t("dataset", "datasets")}</div>
              </div>
            </div>
            {p.city ? <p className="mt-1.5 text-[13px] text-forest/60">{p.city}</p> : null}
            <div className="mt-auto flex flex-wrap gap-x-5 gap-y-1 pt-4 text-[13px]">
              <ExtLink href={p.gbif_url}>{t("Halaman GBIF", "GBIF page")}</ExtLink>
              <ExtLink href={p.homepage}>{t("Situs institusi", "Institution site")}</ExtLink>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
