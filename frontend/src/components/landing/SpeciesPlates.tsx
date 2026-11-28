import type { PlateId } from "@/lib/catalog";

/** Pelat vektor orisinal (nol raster). Garis memakai currentColor. */
export function Plate({ id, className = "" }: { id: PlateId; className?: string }) {
  const common = {
    viewBox: "0 0 120 120",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true,
  };
  const soft = { fill: "currentColor", fillOpacity: 0.14 };

  switch (id) {
    case "tree":
      return (
        <svg {...common}>
          <path d="M60 110V56M52 110q6-16 8-30M68 110q-6-16-8-30M60 74q-14-6-22-18M60 66q14-8 24-20" />
          <circle cx="60" cy="34" r="22" {...soft} />
          <circle cx="38" cy="50" r="14" {...soft} />
          <circle cx="82" cy="48" r="16" {...soft} />
          <path d="M20 110h80" />
        </svg>
      );
    case "mangrove":
      return (
        <svg {...common}>
          <path d="M60 72V52M60 72q-14 6-22 38M60 72q-6 12-8 38M60 72q6 12 8 38M60 72q14 6 22 38M60 72q-26-4-38 12" />
          <circle cx="60" cy="38" r="20" {...soft} />
          <circle cx="40" cy="48" r="11" {...soft} />
          <circle cx="82" cy="46" r="12" {...soft} />
          <path d="M8 110h104M14 104h92" strokeDasharray="3 5" />
        </svg>
      );
    case "rafflesia":
      return (
        <svg {...common}>
          {[0, 72, 144, 216, 288].map((r) => (
            <ellipse key={r} cx="60" cy="34" rx="15" ry="26" transform={`rotate(${r} 60 60)`} {...soft} />
          ))}
          <circle cx="60" cy="60" r="14" />
          <circle cx="60" cy="60" r="8" />
          <path d="M54 56h.1M66 56h.1M60 52h.1M54 64h.1M66 64h.1M60 68h.1" strokeWidth="2.4" />
        </svg>
      );
    case "titan":
      return (
        <svg {...common}>
          <path d="M44 110q-8-40 8-62 6-8 8-36 2 28 8 36 16 22 8 62Z" {...soft} />
          <path d="M60 14v60M52 110q-2-30 8-44 10 14 8 44" />
          <path d="M30 110h60" />
        </svg>
      );
    case "pitcher":
      return (
        <svg {...common}>
          <path d="M46 46q-10 26 4 48 10 12 20 0 14-22 4-48" {...soft} />
          <ellipse cx="60" cy="46" rx="16" ry="5" />
          <path d="M60 41q-2-12 14-18" />
          <ellipse cx="78" cy="22" rx="12" ry="5" transform="rotate(-24 78 22)" />
          <path d="M60 100q-26 4-42-16M46 70q6 4 14 4" />
        </svg>
      );
    case "orchid":
      return (
        <svg {...common}>
          <path d="M26 112q8-70 70-90" />
          <g transform="translate(70 38)">
            <ellipse cx="-12" cy="-6" rx="13" ry="10" {...soft} />
            <ellipse cx="12" cy="-6" rx="13" ry="10" {...soft} />
            <ellipse cx="0" cy="-16" rx="7" ry="10" {...soft} />
            <path d="M-5 4q5 10 10 0M0 2v8" />
          </g>
          <g transform="translate(44 76) scale(.7)">
            <ellipse cx="-12" cy="-6" rx="13" ry="10" {...soft} />
            <ellipse cx="12" cy="-6" rx="13" ry="10" {...soft} />
            <ellipse cx="0" cy="-16" rx="7" ry="10" {...soft} />
          </g>
          <path d="M34 104q-16-10-20-26M38 96q12-4 20 4" />
        </svg>
      );
    case "lizard":
      return (
        <svg {...common}>
          <path d="M6 88q22-4 34-20" />
          <ellipse cx="62" cy="68" rx="27" ry="11" {...soft} />
          <path d="M86 64l26 5-4 6-26-1" />
          <path d="M108 74l6 6" />
          <path d="M46 76l-8 16-8 2M76 76l8 16 8 2M50 60l-6-12-8-2M78 60l6-12 8-2" />
          <path d="M92 66h.1" strokeWidth="3" />
        </svg>
      );
    case "primate":
      return (
        <svg {...common}>
          <circle cx="60" cy="34" r="16" {...soft} />
          <path d="M48 30q12 8 24 0M54 40q6 5 12 0" />
          <path d="M44 20q-14-2-12 12M76 20q14-2 12 12" />
          <ellipse cx="60" cy="78" rx="22" ry="26" {...soft} />
          <path d="M40 56Q14 68 18 106M80 56q26 12 22 50" />
          <path d="M50 102l-4 10M70 102l4 10" />
        </svg>
      );
    case "bird":
      return (
        <svg {...common}>
          <path d="M14 108h72" />
          <ellipse cx="62" cy="56" rx="22" ry="12" transform="rotate(-18 62 56)" {...soft} />
          <circle cx="82" cy="40" r="9" {...soft} />
          <path d="M91 39l11 3-11 3M64 66l-4 38M72 62l4 42" />
          <path d="M44 62Q20 78 22 110M46 66Q30 86 34 112M48 66Q42 90 50 112" />
          <path d="M56 40q-8-18 4-26M62 42q0-18 14-22" />
        </svg>
      );
    case "cassowary":
      return (
        <svg {...common}>
          <ellipse cx="54" cy="68" rx="26" ry="20" {...soft} />
          <path d="M72 58q10-18 8-34" />
          <path d="M78 22q10-6 20 4l-12 6-8-2Z" {...soft} />
          <path d="M76 18q2-8 8-6" />
          <path d="M44 86l-2 24M64 86l4 24M38 110h12M62 110h14" />
        </svg>
      );
    case "hoofed":
      return (
        <svg {...common}>
          <ellipse cx="54" cy="64" rx="30" ry="16" {...soft} />
          <path d="M80 56q18-2 26 10l-4 8-18-2" />
          <path d="M88 50q-6-14 2-20M96 52q4-14 14-14" />
          <path d="M36 78v28M48 80v28M66 80v28M78 76v28" />
          <path d="M26 58q-8 4-10 14" />
        </svg>
      );
    case "feline":
      return (
        <svg {...common}>
          <ellipse cx="54" cy="70" rx="32" ry="14" {...soft} />
          <circle cx="92" cy="58" r="11" {...soft} />
          <path d="M84 50l-2-8 8 4M98 48l4-6 2 10" />
          <path d="M38 82v22M50 84v22M72 84v22M82 80v22" />
          <path d="M22 66q-14-4-12-26 2 10 10 14" />
          <path d="M40 60l4 14M50 58l3 14M60 58l2 14M70 60l1 14" />
        </svg>
      );
    case "bat":
      return (
        <svg {...common}>
          <path d="M60 46q-26-26-54 4 18-4 22 10 10-8 18 4l14 8 14-8q8-12 18-4 4-14 22-10-28-30-54-4Z" {...soft} />
          <ellipse cx="60" cy="62" rx="7" ry="14" />
          <circle cx="60" cy="46" r="6" />
          <path d="M56 41l-2-7M64 41l2-7M60 76v14" />
        </svg>
      );
    case "marsupial":
      return (
        <svg {...common}>
          <path d="M14 40h92" />
          <ellipse cx="58" cy="70" rx="20" ry="22" {...soft} />
          <circle cx="68" cy="40" r="11" {...soft} />
          <path d="M62 31l-2-8M76 32l4-7" />
          <path d="M44 84q-26 10-18 24 6 6 12-4" />
          <path d="M60 46v-6M74 58l8-16M44 60l-8-18" />
        </svg>
      );
    case "tarsier":
      return (
        <svg {...common}>
          <path d="M14 96h92" />
          <circle cx="60" cy="48" r="20" {...soft} />
          <circle cx="51" cy="46" r="9" />
          <circle cx="69" cy="46" r="9" />
          <circle cx="51" cy="46" r="3.4" fill="currentColor" />
          <circle cx="69" cy="46" r="3.4" fill="currentColor" />
          <path d="M42 32l-6-14 14 8M78 32l6-14-14 8" />
          <path d="M54 58q6 4 12 0" />
          <path d="M46 66q-6 18 4 30M74 66q6 18-4 30M62 68v22" />
          <path d="M46 96l-4-6M50 96l-2-8M74 96l4-6M70 96l2-8" />
        </svg>
      );
  }
}
