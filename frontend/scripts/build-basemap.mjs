// Builds frontend/public/data/indonesia-basemap-fallback.geojson from src/lib/archipelago.json
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const src = JSON.parse(readFileSync(resolve(here, "../src/lib/archipelago.json"), "utf8"));

const features = Object.entries(src.islands).map(([name, v]) => {
  const ring = [...v.ring, v.ring[0]];
  return {
    type: "Feature",
    properties: { name, realm: v.realm, feature_type: "land" },
    geometry: { type: "Polygon", coordinates: [ring] },
  };
});

const fc = {
  type: "FeatureCollection",
  name: "indonesia-basemap-fallback",
  properties: {
    note: "Garis pantai tersederhanakan untuk cadangan luring; bukan batas administratif resmi.",
    generated_from: "frontend/src/lib/archipelago.json",
  },
  features,
};

const out = resolve(here, "../public/data/indonesia-basemap-fallback.geojson");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(fc));
console.log("wrote", out, features.length, "features");
