import type { Metadata } from "next";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/landing/Footer";
import GenomClient from "@/components/genom/GenomClient";

export const metadata: Metadata = {
  title: "Layanan Genom",
  description:
    "Direktori laboratorium sekuensing genom terverifikasi di Indonesia, ASEAN, dan internasional, dipimpin Laboratorium Sekuensing Genom BRIN di KST Soekarno Cibinong (ELSA BRIN).",
};

export default function LayananGenomPage() {
  return (
    <>
      <Navbar />
      <main>
        <GenomClient />
      </main>
      <Footer />
    </>
  );
}
