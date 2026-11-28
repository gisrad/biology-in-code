"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ArrowUpRight, Loader2 } from "lucide-react";
import { safeUrl } from "@/lib/format";

export function ExtLink({
  href,
  children,
  className = "",
}: {
  href: string | null | undefined;
  children: React.ReactNode;
  className?: string;
}) {
  const url = safeUrl(href);
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-1 font-medium text-brand underline-offset-2 hover:text-brand-hover hover:underline ${className}`}
    >
      {children}
      <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
    </a>
  );
}

export function LoadingBlock({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 py-10 text-[14px] text-forest/60" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      {label}
    </div>
  );
}

export function ErrorBlock({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="flex items-start gap-3 rounded-[6px] border border-amber-300/70 bg-amber-50 px-4 py-3 text-[14px] text-amber-900" role="alert">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        {detail ? <p className="mt-0.5 break-words text-[13px] text-amber-900/80">{detail}</p> : null}
      </div>
    </div>
  );
}

export function EmptyBlock({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-[6px] border border-dashed border-forest/[0.2] bg-white px-5 py-10 text-center text-[14px] text-forest/65">
      {children}
    </div>
  );
}

export function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
