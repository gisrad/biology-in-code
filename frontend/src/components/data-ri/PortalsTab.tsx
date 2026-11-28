"use client";

import { useI18n } from "@/lib/i18n";
import { fmtDate } from "@/lib/format";
import type { PublishersResponse } from "@/lib/types";
import { EmptyBlock, ErrorBlock, ExtLink, LoadingBlock } from "./shared";

export default function PortalsTab({ data, error }: { data: PublishersResponse | null; error: string | null }) {
  const { t, lang } = useI18n();
  if (error)
    return (
      <ErrorBlock
        title={t("API belum dapat dijangkau. Direktori portal tidak ditampilkan.", "API unreachable. Portal directory not shown.")}
        detail={error}
      />
    );
  if (!data) return <LoadingBlock label={t("Memuat direktori…", "Loading directory…")} />;
  const list = data.data_sources ?? [];
  if (list.length === 0) return <EmptyBlock>{t("Belum ada portal terdaftar.", "No portals listed yet.")}</EmptyBlock>;

  return (
    <div>
      <p className="mb-4 max-w-2xl text-[14px] text-forest/70">
        {t(
          "Status menunjukkan hasil verifikasi kami: “Open JSON API aktif” berarti endpoint JSON terbuka merespons; “Portal web resmi” berarti hanya situs web yang tersedia.",
          "Status reflects our verification: “Open JSON API active” means an open JSON endpoint responds; “Official web portal” means only the website is available.",
        )}
      </p>
      <ul className="grid gap-4 md:grid-cols-2">
        {list.map((s) => {
          const open = s.api_type === "OPEN_JSON_API";
          const code = s.status_code ?? s.status;
          const note = lang === "en" ? s.notes_en : s.notes_id;
          return (
            <li key={s.id} className="card flex min-w-0 flex-col p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="min-w-0 break-words text-[16px] font-semibold text-forest">{s.name}</h3>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium ${
                    open ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-600/25" : "bg-slate-100 text-slate-700 ring-1 ring-slate-400/30"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${open ? "bg-glow" : "bg-slate-400"}`} aria-hidden />
                  {open ? t("Open JSON API aktif", "Open JSON API active") : t("Portal web resmi", "Official web portal")}
                </span>
              </div>
              {note ? <p className="mt-2 text-[13px] leading-relaxed text-forest/70">{note}</p> : null}
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12.5px] text-forest/60">
                {s.license ? (
                  <>
                    <dt>{t("Lisensi", "License")}</dt>
                    <dd className="min-w-0 break-words text-forest/80">{s.license}</dd>
                  </>
                ) : null}
                {code ? (
                  <>
                    <dt>HTTP</dt>
                    <dd className="num-mono text-forest/80">{code}</dd>
                  </>
                ) : null}
                {s.verified_at ? (
                  <>
                    <dt>{t("Diverifikasi", "Verified")}</dt>
                    <dd className="num-mono text-forest/80">{fmtDate(s.verified_at, lang)}</dd>
                  </>
                ) : null}
              </dl>
              <div className="mt-auto pt-4 text-[13px]">
                <ExtLink href={s.portal_url}>{t("Kunjungi portal", "Visit portal")}</ExtLink>
                <p className="num-mono mt-1 break-all text-[11.5px] text-forest/45">{s.portal_url}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
