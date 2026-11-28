"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import data from "@/lib/archipelago.json";
import { useI18n } from "@/lib/i18n";

/**
 * Heliks DNA ↔ Peta Nusantara — pemetaan titik 2D (canvas), tanpa dependensi.
 * Semua posisi ditentukan PRNG ber-seed, sehingga hasilnya deterministik.
 */

type Mode = "dna" | "map";
type Ring = number[][];

const W = 960;
const H = 360;
const LON0 = 94;
const LAT0 = 7;
const K = 20;
const N = 1700;
const TAU = Math.PI * 2;

// heliks
const CX = W / 2;
const CY = H / 2;
const X0 = 96;
const X1 = 864;
const TURNS = 3.2;
const R = 78;
const FOC = 380;
const DELAY_MAX = 0.3;
const MORPH_SECONDS = 1.7;
const CYCLE_MS = 4800;

const proj = (lon: number, lat: number): [number, number] => [(lon - LON0) * K, (LAT0 - lat) * K];

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hex = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

const BASE = { A: hex("#34D399"), C: hex("#5EEAD4"), G: hex("#FCD34D"), T: hex("#FB7185") };
const STRAND_A = hex("#10B981");
const STRAND_B = hex("#34D399");
const REALM = { Sunda: hex("#34D399"), Wallacea: hex("#5EEAD4"), Sahul: hex("#FCD34D") } as const;
const AMBER = hex("#F59E0B");

function inside(x: number, y: number, poly: Ring): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function area(poly: Ring): number {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return Math.abs(s) / 2;
}

function perimeter(poly: Ring): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    s += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return s;
}

interface MapPt {
  x: number;
  y: number;
  col: [number, number, number];
  a: number;
  r: number;
}

interface Model {
  hu: Float32Array;
  hkind: Uint8Array;
  hw: Float32Array;
  hnx: Float32Array;
  hny: Float32Array;
  hr: Float32Array;
  hcol: Uint8Array;
  mx: Float32Array;
  my: Float32Array;
  ma: Float32Array;
  mr: Float32Array;
  mcol: Uint8Array;
  delay: Float32Array;
  seed: Float32Array;
  lines: Array<{ pts: Array<[number, number]>; dash: number[]; alpha: number }>;
}

const DARK_PROB: Record<string, number> = {
  Papua: 0.17,
  Kalimantan: 0.14,
  Sulawesi: 0.08,
  Halmahera: 0.1,
  Seram: 0.1,
  Sumatra: 0.04,
};

function sampleIsland(
  name: string,
  realm: keyof typeof REALM,
  ring: Ring,
  nCoast: number,
  nInterior: number,
  rng: () => number,
  alpha: number,
  out: MapPt[],
) {
  const poly = ring.map(([lon, lat]) => proj(lon, lat));
  // pesisir: spasi merata sepanjang keliling + sedikit jitter
  const per = perimeter(poly);
  const seg: number[] = [];
  let acc = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    seg.push(acc);
    acc += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  for (let k = 0; k < nCoast; k++) {
    const d = ((k + rng() * 0.6) / nCoast) * per;
    let i = seg.length - 1;
    while (i > 0 && seg[i] > d) i--;
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const t = (d - seg[i]) / len;
    out.push({
      x: a[0] + (b[0] - a[0]) * t + (rng() - 0.5) * 1.2,
      y: a[1] + (b[1] - a[1]) * t + (rng() - 0.5) * 1.2,
      col: REALM[realm],
      a: alpha,
      r: 1.55,
    });
  }
  // interior: best-candidate (bintik merata)
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of poly) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const mine: Array<[number, number]> = [];
  const pDark = DARK_PROB[name] ?? 0;
  for (let k = 0; k < nInterior; k++) {
    let best: [number, number] | null = null;
    let bestD = -1;
    for (let c = 0; c < 7; c++) {
      let x = 0, y = 0, tries = 0;
      do {
        x = minX + rng() * (maxX - minX);
        y = minY + rng() * (maxY - minY);
        tries++;
      } while (!inside(x, y, poly) && tries < 400);
      if (tries >= 400) continue;
      let dmin = Infinity;
      for (const p of mine) dmin = Math.min(dmin, (p[0] - x) ** 2 + (p[1] - y) ** 2);
      if (dmin > bestD) {
        bestD = dmin;
        best = [x, y];
      }
    }
    if (!best) continue;
    mine.push(best);
    const dark = alpha > 0.5 && rng() < pDark;
    out.push({
      x: best[0],
      y: best[1],
      col: dark ? AMBER : REALM[realm],
      a: dark ? 0.95 : alpha * 0.82,
      r: dark ? 1.85 : 1.3,
    });
  }
}

function buildModel(): Model {
  const rng = mulberry32(20260128);

  // ===== target peta =====
  const islands = Object.entries(data.islands) as Array<[string, { realm: string; ring: Ring }]>;
  const main = islands.filter(([n]) => n !== "Semenanjung Malaya");
  const malaya = islands.find(([n]) => n === "Semenanjung Malaya");
  const MALAYA_N = 36;
  const total = N - MALAYA_N;

  const polys = main.map(([, v]) => v.ring.map(([lon, lat]) => proj(lon, lat)));
  const pers = polys.map(perimeter);
  const areas = polys.map(area);
  const sumP = pers.reduce((a, b) => a + b, 0);
  const sumA = areas.reduce((a, b) => a + b, 0);
  const wCoast = pers.map((p) => (0.36 * p) / sumP);
  const w = main.map((_, i) => wCoast[i] + (0.64 * areas[i]) / sumA);
  const raw = w.map((x) => x * total);
  const counts = raw.map((x) => Math.max(6, Math.floor(x)));
  let diff = total - counts.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; diff > 0; k = (k + 1) % order.length, diff--) counts[order[k][1]]++;
  if (diff < 0) {
    // kurangi dari pulau terbesar
    const big = counts.indexOf(Math.max(...counts));
    counts[big] += diff;
  }

  const mapPts: MapPt[] = [];
  main.forEach(([name, v], i) => {
    const coastFrac = Math.min(0.8, wCoast[i] / w[i]);
    const nCoast = Math.round(counts[i] * coastFrac);
    sampleIsland(name, v.realm as keyof typeof REALM, v.ring, nCoast, counts[i] - nCoast, rng, 1, mapPts);
  });
  if (malaya) sampleIsland(malaya[0], "Sunda", malaya[1].ring, 14, MALAYA_N - 14, rng, 0.26, mapPts);
  while (mapPts.length < N) {
    const p = mapPts[Math.floor(rng() * mapPts.length)];
    mapPts.push({ ...p, x: p.x + (rng() - 0.5) * 2, y: p.y + (rng() - 0.5) * 2 });
  }
  mapPts.length = N;
  mapPts.sort((a, b) => a.x - b.x);

  // ===== target heliks =====
  interface Hp { u: number; kind: number; w: number; nx: number; ny: number; r: number; col: [number, number, number] }
  const hp: Hp[] = [];
  const STRAND_N = 520;
  for (let s = 0; s < 2; s++) {
    for (let k = 0; k < STRAND_N; k++) {
      hp.push({
        u: (k + rng() * 0.8) / STRAND_N,
        kind: s,
        w: 0,
        nx: (rng() - 0.5) * 3,
        ny: (rng() - 0.5) * 3,
        r: 1.75,
        col: s === 0 ? STRAND_A : STRAND_B,
      });
    }
  }
  const RUNGS = 22;
  const PER_RUNG = 30;
  const pairs: Array<["A" | "C" | "G" | "T", "A" | "C" | "G" | "T"]> = [["A", "T"], ["T", "A"], ["C", "G"], ["G", "C"]];
  for (let q = 0; q < RUNGS; q++) {
    const pair = pairs[Math.floor(rng() * 4)];
    for (let j = 0; j < PER_RUNG; j++) {
      const wv = (j + 0.5) / PER_RUNG;
      hp.push({
        u: (q + 0.5) / RUNGS,
        kind: 2,
        w: wv,
        nx: (rng() - 0.5) * 1.2,
        ny: 0,
        r: 1.15,
        col: wv < 0.5 ? BASE[pair[0]] : BASE[pair[1]],
      });
    }
  }
  hp.sort((a, b) => a.u - b.u);

  const m: Model = {
    hu: new Float32Array(N), hkind: new Uint8Array(N), hw: new Float32Array(N),
    hnx: new Float32Array(N), hny: new Float32Array(N), hr: new Float32Array(N), hcol: new Uint8Array(N * 3),
    mx: new Float32Array(N), my: new Float32Array(N), ma: new Float32Array(N), mr: new Float32Array(N),
    mcol: new Uint8Array(N * 3), delay: new Float32Array(N), seed: new Float32Array(N), lines: [],
  };
  for (let i = 0; i < N; i++) {
    const h = hp[i];
    m.hu[i] = h.u; m.hkind[i] = h.kind; m.hw[i] = h.w; m.hnx[i] = h.nx; m.hny[i] = h.ny; m.hr[i] = h.r;
    m.hcol.set(h.col, i * 3);
    const p = mapPts[i];
    m.mx[i] = p.x; m.my[i] = p.y; m.ma[i] = p.a; m.mr[i] = p.r;
    m.mcol.set(p.col, i * 3);
    m.delay[i] = DELAY_MAX * (p.x / W) * (0.75 + 0.25 * rng());
    m.seed[i] = rng();
  }

  const L = data.lines as Record<string, Ring>;
  m.lines = [
    { pts: L["Garis Wallace"].map(([lo, la]) => proj(lo, la)), dash: [], alpha: 0.85 },
    { pts: L["Garis Weber"].map(([lo, la]) => proj(lo, la)), dash: [6, 4], alpha: 0.65 },
    { pts: L["Garis Lydekker"].map(([lo, la]) => proj(lo, la)), dash: [2, 4], alpha: 0.5 },
  ];
  return m;
}

let MODEL: Model | null = null;
const getModel = () => (MODEL ??= buildModel());

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

// buffer per-frame (dipakai ulang)
const fx = new Float32Array(N);
const fy = new Float32Array(N);
const fr = new Float32Array(N);
const fa = new Float32Array(N);
const fd = new Float32Array(N);
const fc = new Uint8Array(N * 3);

const LABELS: Array<[string, number, number]> = [
  ["SUMATRA", 99.6, 0.9],
  ["KALIMANTAN", 112.0, 1.2],
  ["SULAWESI", 121.2, -2.0],
  ["PAPUA", 138.4, -6.3],
];

function render(ctx: CanvasRenderingContext2D, model: Model, m: number, rot: number, px: number, py: number, scale: number) {
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  // grid koordinat
  ctx.lineWidth = 1 / scale;
  ctx.strokeStyle = "rgba(255,255,255,0.05)";
  ctx.beginPath();
  for (let x = 0; x <= W; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = 0; y <= H; y += 40) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();

  const mapA = clamp01((m - 0.65) / 0.35);
  if (mapA > 0) {
    // khatulistiwa
    ctx.save();
    ctx.globalAlpha = mapA;
    ctx.setLineDash([2, 6]);
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1;
    const ey = LAT0 * K;
    ctx.beginPath();
    ctx.moveTo(0, ey);
    ctx.lineTo(W, ey);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(255,255,255,0.48)";
    ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText("0° KHATULISTIWA", 10, ey + 16);
    // garis biogeografi
    for (const ln of model.lines) {
      ctx.setLineDash(ln.dash);
      ctx.strokeStyle = `rgba(255,255,255,${(ln.alpha * mapA).toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ln.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.font = '10.5px "JetBrains Mono", ui-monospace, monospace';
    for (const [t, lo, la] of LABELS) {
      const [x, y] = proj(lo, la);
      ctx.fillText(t, x, y);
    }
    const [wx, wy] = proj(116.6, -5.2);
    ctx.fillStyle = "#fff";
    ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText("GARIS WALLACE", wx - 112, wy);
    ctx.restore();
  }

  // posisi partikel
  const { hu, hkind, hw, hnx, hny, hr, hcol, mx, my, ma, mr, mcol, delay, seed } = model;
  for (let i = 0; i < N; i++) {
    const e = ease(clamp01((m - delay[i]) / (1 - DELAY_MAX)));
    const kind = hkind[i];
    const phiA = hu[i] * TURNS * TAU + rot;
    let yy: number;
    let zz: number;
    if (kind === 2) {
      const k = 1 - 2 * hw[i];
      yy = R * Math.sin(phiA) * k;
      zz = R * Math.cos(phiA) * k;
    } else {
      const phi = phiA + (kind === 1 ? Math.PI : 0);
      yy = R * Math.sin(phi);
      zz = R * Math.cos(phi);
    }
    const f = FOC / (FOC - zz);
    const hx = CX + (X0 + hu[i] * (X1 - X0) - CX) * f + hnx[i];
    const hy = CY + yy * f + hny[i];
    const dz = zz / R;
    const dn = dz * 0.5 + 0.5;

    let x = hx + (mx[i] - hx) * e;
    let y = hy + (my[i] - hy) * e;
    if (e > 0 && e < 1) {
      const ang = Math.sin(Math.PI * e) * 0.45 * (0.5 + seed[i]) * (i % 2 ? 1 : -1);
      const dx = x - CX;
      const dy = y - CY;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      x = CX + dx * c - dy * s;
      y = CY + dx * s + dy * c;
    }
    const par = (0.55 + 0.45 * dn) * (1 - 0.5 * e);
    x += px * 9 * par;
    y += py * 5 * par;

    const ah = 0.3 + 0.7 * dn;
    const rh = hr[i] * (0.65 + 0.7 * dn);
    fx[i] = x;
    fy[i] = y;
    fa[i] = ah + (ma[i] - ah) * e;
    fr[i] = rh + (mr[i] - rh) * e;
    fd[i] = dz * (1 - e);
    const j = i * 3;
    fc[j] = hcol[j] + (mcol[j] - hcol[j]) * e;
    fc[j + 1] = hcol[j + 1] + (mcol[j + 1] - hcol[j + 1]) * e;
    fc[j + 2] = hcol[j + 2] + (mcol[j + 2] - hcol[j + 2]) * e;
  }

  const haloAmt = 1 - clamp01(m / 0.6);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) {
      const near = fd[i] >= 0;
      if ((pass === 1) !== near) continue;
      const j = i * 3;
      const r = fr[i];
      if (pass === 1 && haloAmt > 0 && fd[i] > 0.5 && hkind[i] !== 2) {
        ctx.fillStyle = `rgba(${fc[j]},${fc[j + 1]},${fc[j + 2]},${(0.13 * haloAmt).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(fx[i], fy[i], r * 2.8, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = `rgba(${fc[j] | 0},${fc[j + 1] | 0},${fc[j + 2] | 0},${fa[i].toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(fx[i], fy[i], r, 0, TAU);
      ctx.fill();
    }
  }
}

interface RunState {
  mode: Mode;
  m: number;
  rot: number;
  mx: number;
  my: number;
  smx: number;
  smy: number;
  hover: boolean;
  lockedUntil: number;
  lastSwitch: number;
  visible: boolean;
  reduced: boolean;
  scale: number;
}

export default function DnaArchipelagoMorph() {
  const { t } = useI18n();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [mode, setModeState] = useState<Mode>("dna");
  const st = useRef<RunState>({
    mode: "dna", m: 0, rot: 0.9, mx: 0, my: 0, smx: 0, smy: 0, hover: false,
    lockedUntil: 0, lastSwitch: 0, visible: true, reduced: false, scale: 1,
  });
  const actions = useRef<{ start: () => void; paint: () => void }>({ start: () => {}, paint: () => {} });

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const model = getModel();
    const s = st.current;

    s.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (s.reduced) {
      s.mode = "map";
      s.m = 1;
      s.rot = 0.9;
      setModeState("map");
    }

    let raf = 0;
    let running = false;
    let last = 0;

    const fit = () => {
      const w = wrap.clientWidth || W;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(((w * H) / W) * dpr));
      s.scale = canvas.width / W;
    };
    const paint = () => render(ctx, model, s.m, s.rot, s.smx, s.smy, s.scale);

    const frame = (t: number) => {
      raf = 0;
      if (!s.visible || document.hidden || s.reduced) {
        running = false;
        return;
      }
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
      last = t;

      if (s.lastSwitch === 0) s.lastSwitch = t - 1800;
      if (!s.hover && t > s.lockedUntil && t - s.lastSwitch > CYCLE_MS) {
        s.mode = s.mode === "dna" ? "map" : "dna";
        s.lastSwitch = t;
        setModeState(s.mode);
      }
      const target = s.mode === "map" ? 1 : 0;
      const step = dt / MORPH_SECONDS;
      s.m = s.m < target ? Math.min(target, s.m + step) : Math.max(target, s.m - step);
      s.rot += dt * 0.55;
      const k = Math.min(1, dt * 5);
      s.smx += (s.mx - s.smx) * k;
      s.smy += (s.my - s.smy) * k;
      paint();
      running = true;
      raf = requestAnimationFrame(frame);
    };

    const start = () => {
      if (running || s.reduced || !s.visible || document.hidden) return;
      last = 0;
      running = true;
      raf = requestAnimationFrame(frame);
    };
    actions.current = { start, paint };

    fit();
    paint();

    const ro = new ResizeObserver(() => {
      fit();
      paint();
    });
    ro.observe(wrap);

    const io = new IntersectionObserver(
      (entries) => {
        s.visible = entries.some((e) => e.isIntersecting);
        if (s.visible) start();
      },
      { threshold: 0.05 },
    );
    io.observe(wrap);

    const onVis = () => {
      if (!document.hidden) start();
    };
    document.addEventListener("visibilitychange", onVis);

    start();
    return () => {
      cancelAnimationFrame(raf);
      running = false;
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const choose = useCallback((next: Mode) => {
    const s = st.current;
    const now = performance.now();
    s.mode = next;
    s.lockedUntil = now + 15000;
    s.lastSwitch = now;
    setModeState(next);
    if (s.reduced) {
      s.m = next === "map" ? 1 : 0;
      actions.current.paint();
    } else {
      actions.current.start();
    }
  }, []);

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    st.current.mx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    st.current.my = ((e.clientY - r.top) / r.height - 0.5) * 2;
  };

  return (
    <div
      onPointerEnter={() => (st.current.hover = true)}
      onPointerLeave={() => {
        st.current.hover = false;
        st.current.mx = 0;
        st.current.my = 0;
        st.current.lastSwitch = performance.now();
      }}
      onPointerMove={onMove}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label={t("Tampilan visual hero", "Hero visual view")}
          className="inline-flex rounded-[5px] border border-white/[0.14] p-0.5"
        >
          {(
            [
              ["dna", t("Heliks DNA", "DNA helix")],
              ["map", t("Peta Nusantara", "Archipelago map")],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              onClick={() => choose(id)}
              className={`rounded-[3px] px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${
                mode === id ? "bg-brand text-white" : "text-white/65 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="eyebrow !text-[10.5px] text-white/60">
          {mode === "map" ? (
            <>
              94°BT – 142°BT · 7°LU – 11°LS · <span className="text-jade">{t("Skematis", "Schematic")}</span>
            </>
          ) : (
            <>
              {t("Heliks ganda", "Double helix")} · <span className="text-jade">{t("Ilustrasi", "Illustration")}</span>
            </>
          )}
        </span>
      </div>
      <div ref={wrapRef} className="relative aspect-[960/360] w-full">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full"
          role="img"
          aria-label={
            mode === "map"
              ? t(
                  "Peta skematis kepulauan Indonesia dari titik-titik berwarna menurut bioregion, dengan garis Wallace, Weber, dan Lydekker",
                  "Schematic map of the Indonesian archipelago made of dots coloured by bioregion, with the Wallace, Weber, and Lydekker lines",
                )
              : t("Ilustrasi heliks ganda DNA berputar dari titik-titik berwarna", "Illustration of a rotating DNA double helix made of coloured dots")
          }
        />
      </div>
    </div>
  );
}
