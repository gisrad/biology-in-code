"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { fmtInt } from "@/lib/format";
import type { PublishersResponse } from "@/lib/types";
import BrinTab from "./BrinTab";
import PublishersTab from "./PublishersTab";
import PortalsTab from "./PortalsTab";
import { errMsg } from "./shared";

type Tab = "brin" | "gbif" | "portal";

export default function DataRiClient() {
  const { t, lang } = useI18n();
  const [tab, setTab] = useState<Tab>("brin");
  const [pub, setPub] = useState<PublishersResponse | null>(null);
  const [pubErr, setPubErr] = useState<string | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    api
      .indonesiaPublishers(ac.signal)
      .then(setPub)
      .catch((e) => {
        if (ac.signal.aborted) return;
        setPubErr(errMsg(e));
      });
    return () => ac.abort();
  }, []);

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "brin", label: t("BRIN RIN Dataverse", "BRIN RIN Dataverse") },
    { id: "gbif", label: t("Penerbit GBIF Indonesia", "GBIF Indonesia publishers"), count: pub?.publishers.length },
    { id: "portal", label: t("Portal Resmi K/L", "Official agency portals"), count: pub?.data_sources.length },
  ];

  return (
    <>
      <section className="bg-forest text-white">
        <div className="mx-auto max-w-[1320px] px-5 py-12 sm:px-8 sm:py-16">
          <p className="eyebrow !text-jade">{t("Data Riset Indonesia", "Indonesian research data")}</p>
          <h1 className="mt-3 max-w-3xl text-[30px] font-semibold leading-[1.15] tracking-tight sm:text-[42px]">
            {t("Portal data terbuka kementerian dan lembaga RI", "Open data portals of Indonesian ministries and agencies")}
          </h1>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-white/70">
            {t(
              "Dataset BRIN RIN, institusi penerbit data keanekaragaman hayati di GBIF Indonesia, dan tautan langsung ke portal resmi. Semua tautan menuju sumber aslinya.",
              "BRIN RIN datasets, biodiversity data publishers on GBIF Indonesia, and direct links to official portals. Every link points to the original source.",
            )}
          </p>
          {pub ? (
            <dl className="mt-8 flex flex-wrap gap-x-10 gap-y-4">
              <Stat label={t("Penerbit GBIF", "GBIF publishers")} value={fmtInt(pub.publishers.length, lang)} />
              <Stat
                label={t("Dataset GBIF", "GBIF datasets")}
                value={fmtInt(pub.publishers.reduce((s, p) => s + (p.num_datasets || 0), 0), lang)}
              />
              <Stat label={t("Portal resmi", "Official portals")} value={fmtInt(pub.data_sources.length, lang)} />
            </dl>
          ) : null}
        </div>
      </section>

      <section className="bg-canvas">
        <div className="mx-auto max-w-[1320px] px-5 py-8 sm:px-8 sm:py-10">
          <div role="tablist" aria-label={t("Bagian Data RI", "Data RI sections")} className="-mx-5 flex gap-1 overflow-x-auto border-b border-forest/[0.14] px-5 sm:mx-0 sm:px-0">
            {tabs.map((x) => (
              <button
                key={x.id}
                role="tab"
                aria-selected={tab === x.id}
                onClick={() => setTab(x.id)}
                className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-4 py-3 text-[14px] font-medium transition-colors ${
                  tab === x.id ? "border-brand text-forest" : "border-transparent text-forest/55 hover:text-forest"
                }`}
              >
                {x.label}
                {x.count !== undefined ? <span className="num-mono ml-2 text-[12px] text-forest/45">{fmtInt(x.count, lang)}</span> : null}
              </button>
            ))}
          </div>

          <div className="pt-6" role="tabpanel">
            {tab === "brin" ? <BrinTab /> : null}
            {tab === "gbif" ? <PublishersTab data={pub} error={pubErr} /> : null}
            {tab === "portal" ? <PortalsTab data={pub} error={pubErr} /> : null}
          </div>
        </div>
      </section>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="eyebrow !text-white/50">{label}</dt>
      <dd className="num-mono mt-1 text-[26px] font-medium text-white">{value}</dd>
    </div>
  );
}
