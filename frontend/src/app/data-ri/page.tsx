import type { Metadata } from "next";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/landing/Footer";
import DataRiClient from "@/components/data-ri/DataRiClient";

export const metadata: Metadata = {
  title: "Data RI",
  description:
    "Dataset BRIN RIN Dataverse, 17 penerbit GBIF Indonesia, dan direktori portal data terbuka resmi kementerian dan lembaga Indonesia.",
};

export default function DataRiPage() {
  return (
    <>
      <Navbar />
      <main>
        <DataRiClient />
      </main>
      <Footer />
    </>
  );
}
