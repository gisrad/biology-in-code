import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/landing/Footer";
import SumberDataContent from "@/components/docs/SumberDataContent";

export const metadata: Metadata = {
  title: "Sumber Data",
  description: "Status API langsung, provenans data, referensi endpoint REST v2, dan kueri BigQuery GBIF Indonesia.",
};

function loadSql(): string {
  try {
    return readFileSync(join(process.cwd(), "public", "data", "bigquery_gbif_indonesia.sql"), "utf8");
  } catch {
    return "-- bigquery_gbif_indonesia.sql tidak ditemukan saat build";
  }
}

export default function SumberDataPage() {
  const sql = loadSql();
  return (
    <>
      <Navbar />
      <main>
        <SumberDataContent sql={sql} />
      </main>
      <Footer />
    </>
  );
}
