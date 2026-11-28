import type { Metadata } from "next";
import { Suspense } from "react";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/landing/Footer";
import SpeciesBrowser from "@/components/species/SpeciesBrowser";

export const metadata: Metadata = {
  title: "Spesies",
  description:
    "Katalog spesies Indonesia dengan foto lapangan, catatan GBIF Indonesia, dan barkode DNA NCBI GenBank yang dapat diverifikasi.",
};

function BrowserFallback() {
  return (
    <div className="mx-auto max-w-[1320px] px-5 py-16 sm:px-8" aria-busy="true">
      <div className="h-8 w-56 animate-pulse rounded bg-forest/[0.08]" />
      <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="aspect-[4/5] animate-pulse rounded-[8px] bg-forest/[0.06]" />
        ))}
      </div>
    </div>
  );
}

export default function SpesiesPage() {
  return (
    <>
      <Navbar />
      <main className="min-h-[70vh]">
        <Suspense fallback={<BrowserFallback />}>
          <SpeciesBrowser />
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
