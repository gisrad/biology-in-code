'use client';

import React, { Suspense, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, MapPin } from 'lucide-react';

function ExplorerRedirectInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const mode = searchParams.get('mode');
    const taxon = searchParams.get('taxon');

    if (mode === 'edna') {
      router.replace('/edna');
      return;
    }
    if (mode === 'fasta') {
      router.replace('/identifikasi?tab=dna');
      return;
    }
    if (mode === 'darkspot') {
      router.replace('/peta?layer=h3&metric=gap');
      return;
    }
    if (taxon) {
      router.replace(`/peta?species=${encodeURIComponent(taxon)}`);
      return;
    }
    router.replace('/peta');
  }, [router, searchParams]);

  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center bg-[#F8FAFC] px-5 text-center">
      <div className="max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
          <MapPin className="h-5 w-5" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">
          Mengalihkan ke Peta Geospasial Nusantara
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Halaman Explorer kini tersedia di workbench geospasial khusus <code>/peta</code>.
        </p>
        <Link
          href="/peta"
          className="mt-4 inline-flex items-center gap-2 rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
        >
          Buka Peta Geospasial
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}

export default function ExplorerRedirectPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[70vh] items-center justify-center bg-[#F8FAFC] font-mono text-xs text-emerald-700">
          Mengalihkan ke /peta…
        </div>
      }
    >
      <ExplorerRedirectInner />
    </Suspense>
  );
}
