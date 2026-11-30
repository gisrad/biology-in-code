import type { Metadata } from "next";
import { Suspense } from "react";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/landing/Footer";
import StrukturClient from "@/components/struktur/StrukturClient";

export const metadata: Metadata = {
  title: "Atlas Struktur Protein 3D — bio.transbulent.id",
  description:
    "Visualisasi interaktif struktur protein 3D RCSB PDB dan AlphaFold DB untuk spesies Indonesia dengan Mol* v5, fokus domain residu, pencarian langsung, dan inspektor file lokal privat.",
};

export default function StrukturPage() {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <Navbar />
      <Suspense
        fallback={
          <main className="mx-auto w-full max-w-[1320px] flex-1 px-5 py-10 sm:px-8">
            <div className="h-96 animate-pulse rounded-xl border border-forest/[0.12] bg-white" />
          </main>
        }
      >
        <StrukturClient />
      </Suspense>
      <Footer />
    </div>
  );
}
