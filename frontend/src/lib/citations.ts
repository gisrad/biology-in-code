import type { GeoJsonFeatureCollection, SpeciesItem } from "./types";

const today = () => new Date().toISOString().slice(0, 10);

export function speciesApa7(s: Pick<SpeciesItem, "scientific_name" | "gbif_usage_key" | "accession">): string {
  const year = new Date().getFullYear();
  const gbif = s.gbif_usage_key ? ` GBIF Backbone usageKey ${s.gbif_usage_key}.` : "";
  const gb = s.accession ? ` Barkode: NCBI GenBank ${s.accession}.` : "";
  return `transbulent.id. (${year}). BIO: katalog spesies ${s.scientific_name} [Basis data]. https://bio.transbulent.id.${gbif}${gb} Diakses ${today()}.`;
}

export function speciesBibtex(s: Pick<SpeciesItem, "slug" | "scientific_name" | "accession">): string {
  const year = new Date().getFullYear();
  return `@misc{bio_transbulent_${s.slug.replace(/-/g, "_")}_${year},
  author       = {{transbulent.id}},
  title        = {BIO: katalog spesies {${s.scientific_name}}},
  year         = {${year}},
  howpublished = {\\url{https://bio.transbulent.id/spesies/?id=${s.slug}}},
  note         = {${s.accession ? `NCBI GenBank ${s.accession}. ` : ""}Diakses ${today()}}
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

export function downloadGeoJson(name: string, fc: GeoJsonFeatureCollection): void {
  downloadBlob(`${name}.geojson`, JSON.stringify(fc, null, 2), "application/geo+json");
}

export function downloadFasta(slug: string, header: string, seq: string): void {
  const lines = seq.match(/.{1,70}/g) ?? [];
  downloadBlob(`${slug}.fasta`, `>${header}\n${lines.join("\n")}\n`, "text/plain");
}
