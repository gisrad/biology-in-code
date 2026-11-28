"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { BIO_MODULES } from "@/lib/modules";
import { useI18n } from "@/lib/i18n";

export default function ModulesGrid() {
  const { lang, t } = useI18n();
  return (
    <section className="mx-auto max-w-[1320px] px-5 pb-20 sm:px-8 lg:pb-28" aria-labelledby="modul-h">
      <p className="eyebrow mb-3 text-brand">{t("Modul platform", "Platform modules")}</p>
      <h2 id="modul-h" className="max-w-xl text-[clamp(1.9rem,3.4vw,2.75rem)] font-bold leading-[1.05]">
        {t("Delapan alat, satu basis data.", "Eight tools, one database.")}
      </h2>
      <ul className="mt-10 grid border-l border-t border-forest/[0.14] bg-white sm:grid-cols-2 lg:grid-cols-4">
        {BIO_MODULES.map((m) => (
          <li key={m.id} className="border-b border-r border-forest/[0.14]">
            <Link href={m.href} className="group flex h-full flex-col p-6 transition-colors hover:bg-canvas">
              <span className="flex items-center justify-between">
                <span className="eyebrow !text-[10.5px] text-brand">{lang === "en" ? m.badgeEn : m.badgeId}</span>
                <ArrowUpRight size={16} className="text-forest/35 transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-brand" />
              </span>
              <h3 className="mt-5 text-[19px] font-bold leading-tight">{lang === "en" ? m.labelEn : m.labelId}</h3>
              <p className="mt-2 flex-1 text-[14px] leading-relaxed text-forest/68">{lang === "en" ? m.descEn : m.descId}</p>
              <span className="num-mono mt-5 block truncate text-[11px] text-forest/45">{m.sourceNote}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
