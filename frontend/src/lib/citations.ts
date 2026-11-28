import type { GeoJsonFeatureCollection, TaxonFull } from "./types";

const ACCESSED = () => new Date().toISOString().slice(0, 10);

/** Client-side fallback when the API payload lacks citations. */
export function buildApa7(t: Pick<TaxonFull, "scientific_name" | "accession_id" | "gbif_taxon_key">): string {
  const year = new Date().getFullYear();
  const gbif = t.gbif_taxon_key ? ` GBIF Taxon Key ${t.gbif_taxon_key}.` : "";
  return `transbulent.id. (${year}). BIO Transbulent: katalog sebaran dan barkode DNA ${t.scientific_name} (Versi 1.0) [Basis data]. https://bio.transbulent.id.${gbif} Akses ${t.accession_id}. Diakses ${ACCESSED()}.`;
}

export function buildBibtex(t: Pick<TaxonFull, "taxon_id" | "scientific_name" | "accession_id">): string {
  const year = new Date().getFullYear();
  return `@misc{bio_transbulent_${t.taxon_id.replace(/-/g, "_")}_${year},
  author       = {{transbulent.id}},
  title        = {BIO Transbulent: katalog sebaran dan barkode DNA {${t.scientific_name}}},
  year         = {${year}},
  howpublished = {\\url{https://bio.transbulent.id}},
  note         = {Akses ${t.accession_id}. Diakses ${ACCESSED()}}
}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function downloadBlob(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadGeoJson(taxonId: string, fc: GeoJsonFeatureCollection): void {
  downloadBlob(`${taxonId}.geojson`, JSON.stringify(fc, null, 2), "application/geo+json");
}
