"use client";

import { useEffect, useState } from "react";
import { api } from "./api";
import type { HealthResponse } from "./types";

let cache: Promise<HealthResponse | null> | null = null;

export type HealthState = "loading" | "live" | "offline";

/** Mengembalikan data langsung dari /api/v1/health; `health` null bila API tidak terjangkau (tidak ada angka palsu). */
export function useHealth(): { health: HealthResponse | null; state: HealthState } {
  const [health, setHealth] = useState<HealthResponse | null>(null);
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
        cache = null; // izinkan percobaan ulang pada mount berikutnya
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  return { health, state };
}
