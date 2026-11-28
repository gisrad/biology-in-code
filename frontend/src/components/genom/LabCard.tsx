"use client";

import { useState } from "react";
import { Check, Copy, ImageOff, MapPin } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { safeUrl } from "@/lib/format";
import type { GenomicLab } from "@/lib/types";
import { ExtLink } from "@/components/data-ri/shared";

export function LabPhoto({ lab, className = "" }: { lab: GenomicLab; className?: string }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const src = safeUrl(lab.photo_url);
  if (!src || failed) {
    return (
      <div className={`flex flex-col items-center justify-center gap-2 bg-forest/[0.06] text-forest/40 ${className}`} role="img" aria-label={t("Foto belum tersedia", "Photo unavailable")}>
        <ImageOff className="h-6 w-6" aria-hidden />
        <span className="text-[12px]">{t("Foto belum tersedia", "Photo unavailable")}</span>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={`${lab.name}, ${lab.city}`} loading="lazy" onError={() => setFailed(true)} className={`object-cover ${className}`} />
  );
}

export function PhotoCredit({ lab, dark = false }: { lab: GenomicLab; dark?: boolean }) {
  const { t } = useI18n();
  const url = safeUrl(lab.photo_source_url);
  const text = [lab.photo_attribution, lab.photo_license].filter(Boolean).join(" · ");
  if (!text && !url) return null;
  const cls = dark ? "text-white/60" : "text-forest/50";
  return (
    <p className={`break-words text-[11.5px] leading-snug ${cls}`}>
      {t("Foto", "Photo")}:{" "}
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:opacity-80">
          {text || t("sumber", "source")}
        </a>
      ) : (
        text
      )}
    </p>
  );
}

export function CopyAddress({ address, dark = false }: { address: string; dark?: boolean }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setDone(true);
      setTimeout(() => setDone(false), 1800);
    } catch {
      /* clipboard tidak tersedia */
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={t("Salin alamat", "Copy address")}
      className={`inline-flex shrink-0 items-center gap-1 rounded-[4px] border px-2 py-1 text-[12px] font-medium transition-colors ${
        dark ? "border-white/20 text-white/80 hover:bg-white/10" : "border-forest/[0.14] text-forest/70 hover:bg-forest/[0.04]"
      }`}
    >
      {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
      {done ? t("Tersalin", "Copied") : t("Salin", "Copy")}
    </button>
  );
}

export function AddressRow({ lab, dark = false }: { lab: GenomicLab; dark?: boolean }) {
  const { t } = useI18n();
  const maps = safeUrl(lab.maps_url);
  if (!lab.address) return null;
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
      <p className={`flex min-w-0 items-start gap-1.5 text-[13px] leading-relaxed ${dark ? "text-white/80" : "text-forest/75"}`}>
        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="min-w-0 break-words">{lab.address}</span>
      </p>
      <div className="flex shrink-0 items-center gap-2">
        <CopyAddress address={lab.address} dark={dark} />
        {maps ? (
          <a
            href={maps}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 text-[12px] font-medium transition-colors ${
              dark ? "border-white/20 text-white/80 hover:bg-white/10" : "border-forest/[0.14] text-forest/70 hover:bg-forest/[0.04]"
            }`}
          >
            {t("Peta", "Map")}
          </a>
        ) : null}
      </div>
    </div>
  );
}

export function LabCard({ lab }: { lab: GenomicLab }) {
  const { t, lang } = useI18n();
  const services = lang === "en" ? lab.services_en : lab.services_id;
  return (
    <li className="card flex min-w-0 flex-col overflow-hidden">
      <LabPhoto lab={lab} className="aspect-video w-full" />
      <div className="flex min-w-0 flex-1 flex-col p-5">
        <PhotoCredit lab={lab} />
        <h3 className="mt-3 break-words text-[16px] font-semibold leading-snug text-forest">{lab.name}</h3>
        <p className="mt-1 text-[13px] text-forest/60">
          {[lab.city, lab.country].filter(Boolean).join(", ")}
        </p>
        {services ? <p className="mt-3 text-[13.5px] leading-relaxed text-forest/75">{services}</p> : null}
        {lab.platforms && lab.platforms.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={t("Platform sekuensing", "Sequencing platforms")}>
            {lab.platforms.map((p) => (
              <li key={p} className="num-mono rounded-[3px] border border-forest/[0.14] bg-canvas px-1.5 py-0.5 text-[11.5px] text-forest/70">
                {p}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-4 border-t border-forest/[0.08] pt-4">
          <AddressRow lab={lab} />
        </div>
        <div className="mt-auto flex flex-wrap gap-x-5 gap-y-1 pt-4 text-[13px]">
          <ExtLink href={lab.website_url}>{t("Situs web", "Website")}</ExtLink>
          <ExtLink href={lab.service_portal_url}>{t("Portal layanan", "Service portal")}</ExtLink>
        </div>
      </div>
    </li>
  );
}
