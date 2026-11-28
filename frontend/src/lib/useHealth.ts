"use client";

import { useEffect, useState } from "react";
import { api } from "./api";
import type { HealthResponse } from "./types";

/** Contoh payload dari docs/API_CONTRACT.md — dipakai HANYA saat backend tidak terjangkau, dan ditandai di UI. */
export const STATIC_HEALTH: HealthResponse = {
  status: "static",
  duckdb_ready: false,
  total_occurrences: 2400,
  total_taxa: 24,
  h3_cells_r5: 180,
  provenance: "curated_geoparquet",
  version: "1.0.0",
};

let cache: Promise<HealthResponse | null> | null = null;

export type HealthState = "loading" | "live" | "offline";

export function useHealth(): { health: HealthResponse; state: HealthState } {
  const [health, setHealth] = useState<HealthResponse>(STATIC_HEALTH);
  const [state, setState] = useState<HealthState>("loading");

  useEffect(() => {
    let alive = true;
    cache ??= api.health().catch(() => null);
    cache.then((r) => {
      if (!alive) return;
      if (r) {
        setHealth(r);
        setState("live");
      } else {
        setState("offline");
        cache = null; // allow retry on next mount
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  return { health, state };
}
