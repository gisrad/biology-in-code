"use client";

import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { safeUrl } from "@/lib/format";

/**
 * Foto dengan kotak rasio tetap. Bila URL kosong atau gagal dimuat,
 * tampilkan penanda netral — tidak pernah ikon gambar rusak.
 */
export default function Photo({
  src,
  alt,
  ratio = "aspect-[4/3]",
  className = "",
  imgClassName = "",
  label,
  eager = false,
}: {
  src?: string | null;
  alt: string;
  ratio?: string;
  className?: string;
  imgClassName?: string;
  label?: string;
  eager?: boolean;
}) {
  const url = safeUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  return (
    <div className={`relative w-full overflow-hidden bg-[#e8f0ec] ${ratio} ${className}`}>
      {url && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover ${imgClassName}`}
        />
      ) : (
        <div
          role="img"
          aria-label={alt}
          className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-forest/35"
        >
          <ImageOff size={22} strokeWidth={1.5} aria-hidden />
          {label && <span className="px-3 text-center text-[11px] leading-tight">{label}</span>}
        </div>
      )}
    </div>
  );
}
