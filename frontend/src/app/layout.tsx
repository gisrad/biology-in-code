import type { Metadata, Viewport } from "next";
import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/jetbrains-mono/300.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";
import { I18nProvider } from "@/lib/i18n";

export const metadata: Metadata = {
  metadataBase: new URL("https://bio.transbulent.id"),
  title: {
    default: "BIO — Atlas Biodiversitas Indonesia | transbulent.id",
    template: "%s | BIO transbulent.id",
  },
  description:
    "Katalog spesies Indonesia berfoto, catatan lapangan GBIF, barkode NCBI GenBank, peta H3, dan direktori laboratorium sekuensing genom.",
  openGraph: {
    title: "BIO — Atlas Biodiversitas Indonesia",
    description:
      "Spesies berfoto, barkode DNA asli, peta celah sampling, data terbuka BRIN RIN, dan direktori lab sekuensing.",
    siteName: "BIO transbulent.id",
    locale: "id_ID",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#042419",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body className="font-sans antialiased">
        <I18nProvider>{children}</I18nProvider>
      </body>
    </html>
  );
}
