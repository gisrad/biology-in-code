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

export const metadata: Metadata = {
  metadataBase: new URL("https://bio.transbulent.id"),
  title: {
    default: "BIO — Atlas Keanekaragaman Hayati Nusantara | transbulent.id",
    template: "%s | BIO transbulent.id",
  },
  description:
    "Cocokkan barkode DNA, petakan sebaran takson pada grid H3, dan temukan titik gelap survei keanekaragaman hayati Indonesia.",
  openGraph: {
    title: "BIO — Atlas Keanekaragaman Hayati Nusantara",
    description:
      "Sekuens ke peta: barkode DNA, grid H3, Dark-Spot Radar, dan profil eDNA untuk Nusantara.",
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
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
