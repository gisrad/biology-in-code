import type { Metadata } from "next";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/landing/Footer";
import MetodologiContent from "@/components/docs/MetodologiContent";

export const metadata: Metadata = {
  title: "Metodologi",
  description:
    "Pencocokan sekuens DNA, skala H3, skor celah sampling, β-diversitas Whittaker, indeks Shannon, Simpson, dan Chao1 di BIO transbulent.id.",
};

export default function MetodologiPage() {
  return (
    <>
      <Navbar />
      <main>
        <MetodologiContent />
      </main>
      <Footer />
    </>
  );
}
