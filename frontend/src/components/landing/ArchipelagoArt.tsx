import data from "@/lib/archipelago.json";

type Ring = number[][];
const W = 960;
const H = 360;
const LON0 = 94;
const LAT0 = 7;
const K = 20;

const px = (lon: number, lat: number): [number, number] => [(lon - LON0) * K, (LAT0 - lat) * K];

function ringPath(r: Ring): string {
  return (
    r
      .map(([lon, lat], i) => {
        const [x, y] = px(lon, lat);
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ") + " Z"
  );
}
function linePath(r: Ring): string {
  return r
    .map(([lon, lat], i) => {
      const [x, y] = px(lon, lat);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

function hexPoints(cx: number, cy: number, r: number): string {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
}

// [lon, lat, intensity 0..1, dark]  — ilustrasi sel H3, bukan data
const HEXES: Array<[number, number, number, boolean]> = [
  [101.0, 0.6, 0.9, false], [102.2, -1.2, 0.5, false], [100.0, 2.4, 0.3, false], [98.6, 3.6, 0.7, false],
  [106.4, -6.5, 0.95, false], [108.6, -7.0, 0.8, false], [111.0, -7.2, 0.9, false], [113.0, -7.8, 0.6, false],
  [114.0, 0.2, 0.2, true], [112.0, -1.6, 0.18, true], [115.2, 2.2, 0.35, false], [110.6, -0.6, 0.3, false],
  [120.4, -1.8, 0.25, true], [122.0, -4.0, 0.3, true], [121.0, 1.0, 0.7, false], [124.2, 1.0, 0.55, false],
  [119.8, -8.6, 0.6, false], [121.6, -8.7, 0.45, false],
  [128.0, 0.6, 0.15, true], [129.0, -3.1, 0.2, true],
  [134.0, -3.6, 0.15, true], [137.0, -4.4, 0.12, true], [139.5, -5.0, 0.15, true], [141.2, -4.4, 0.2, true],
  [135.2, -1.0, 0.5, false], [143.0, -5.6, 0.3, false],
];

const CODE: Record<string, string> = { A: "#34D399", C: "#5EEAD4", G: "#FCD34D", T: "#FB7185" };

export function Archipelago({ className = "" }: { className?: string }) {
  const islands = Object.entries(data.islands) as Array<[string, { realm: string; ring: Ring }]>;
  const lines = Object.entries(data.lines) as Array<[string, Ring]>;
  const realmFill: Record<string, string> = {
    Sunda: "rgba(52,211,153,0.22)",
    Wallacea: "rgba(94,234,212,0.22)",
    Sahul: "rgba(252,211,77,0.20)",
  };
  const realmStroke: Record<string, string> = {
    Sunda: "#34D399",
    Wallacea: "#5EEAD4",
    Sahul: "#FCD34D",
  };

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={className}
      role="img"
      aria-label="Peta skematis kepulauan Indonesia dengan sel heksagonal dan garis biogeografi"
    >
      <defs>
        <pattern id="gridp" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M40 0H0V40" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width={W} height={H} fill="url(#gridp)" />
      {/* equator */}
      <line x1="0" x2={W} y1={LAT0 * K} y2={LAT0 * K} stroke="rgba(255,255,255,0.18)" strokeDasharray="2 6" />
      <text x="10" y={LAT0 * K - 6} fill="rgba(255,255,255,0.45)" fontSize="10" fontFamily="var(--font-mono)">
        0° KHATULISTIWA
      </text>

      {islands.map(([name, v]) => (
        <path
          key={name}
          d={ringPath(v.ring)}
          fill={realmFill[v.realm]}
          stroke={realmStroke[v.realm]}
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      ))}

      {HEXES.map(([lon, lat, t, dark], i) => {
        const [x, y] = px(lon, lat);
        return (
          <polygon
            key={i}
            points={hexPoints(x, y, 11)}
            fill={dark ? "#F59E0B" : "#10B981"}
            fillOpacity={dark ? 0.55 : 0.2 + t * 0.6}
            stroke={dark ? "#FCD34D" : "#34D399"}
            strokeOpacity="0.7"
            strokeWidth="0.8"
          />
        );
      })}

      {lines.map(([name, r], i) => (
        <path
          key={name}
          d={linePath(r)}
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity={0.85 - i * 0.18}
          strokeWidth="1.4"
          strokeDasharray={i === 0 ? "0" : i === 1 ? "6 4" : "2 4"}
        />
      ))}

      {[
        ["Sumatra", 99.2, 0.3], ["Jawa", 110.0, -8.9], ["Kalimantan", 112.2, 1.2],
        ["Sulawesi", 121.6, -2.4], ["Papua", 138.4, -6.4],
      ].map(([n, lon, lat]) => {
        const [x, y] = px(lon as number, lat as number);
        return (
          <text key={n as string} x={x} y={y} fill="rgba(255,255,255,0.7)" fontSize="10.5" fontFamily="var(--font-mono)" letterSpacing="0.08em">
            {(n as string).toUpperCase()}
          </text>
        );
      })}
      {(() => {
        const [x, y] = px(116.6, -5.2);
        return (
          <text x={x - 112} y={y} fill="#fff" fontSize="10" fontFamily="var(--font-mono)">
            GARIS WALLACE
          </text>
        );
      })()}
    </svg>
  );
}

/** Kromatogram ilustratif (deterministik) */
export function DnaTrace({ className = "" }: { className?: string }) {
  const seq = "ATGTCACCACAAACAGAGACTAAAGCAAGTGTAGGA";
  const w = 360;
  const h = 78;
  const step = w / seq.length;
  const trace = (base: string) => {
    let d = "";
    for (let i = 0; i < seq.length; i++) {
      const cx = i * step + step / 2;
      const hit = seq[i] === base;
      const amp = hit ? 54 - ((i * 7) % 11) : 4 + ((i * 5 + base.charCodeAt(0)) % 7);
      const x0 = cx - step / 2;
      const x1 = cx + step / 2;
      if (i === 0) d += `M${x0.toFixed(1)} ${h - 14}`;
      d += ` Q${cx.toFixed(1)} ${(h - 14 - amp * 1.9).toFixed(1)} ${x1.toFixed(1)} ${h - 14}`;
    }
    return d;
  };
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={className} role="img" aria-label="Ilustrasi kromatogram barkode DNA">
      {(["A", "C", "G", "T"] as const).map((b) => (
        <path key={b} d={trace(b)} fill="none" stroke={CODE[b]} strokeWidth="1.3" strokeOpacity="0.9" />
      ))}
      {seq.split("").map((b, i) => (
        <text
          key={i}
          x={i * step + step / 2}
          y={h - 2}
          textAnchor="middle"
          fontSize="8.5"
          fontFamily="var(--font-mono)"
          fill={CODE[b]}
        >
          {b}
        </text>
      ))}
    </svg>
  );
}
