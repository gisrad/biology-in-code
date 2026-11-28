"use client";

import { useSearchParams } from "next/navigation";
import SpeciesCatalog from "./SpeciesCatalog";
import SpeciesDetail from "./SpeciesDetail";

/** `?id=<slug>` → dossier spesies; selain itu → katalog foto. */
export default function SpeciesBrowser() {
  const sp = useSearchParams();
  const id = sp.get("id");
  return id ? <SpeciesDetail key={id} slug={id} /> : <SpeciesCatalog />;
}
