"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Hand,
  Maximize2,
  Minimize2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";

export type MolRepr = "cartoon" | "molecular-surface" | "ball-and-stick";
export type MolColor = "plddt" | "chain" | "hydrophobicity" | "element";

interface MolComponentRef {
  cell?: { obj?: { label?: string } };
}

interface MolViewerHandle {
  plugin: {
    clear: () => Promise<void>;
    layout: { updateProps: (p: Record<string, unknown>) => void };
    helpers?: {
      viewportScreenshot?: {
        download?: (filename?: string) => Promise<void>;
      };
    };
    canvas3d?: {
      requestCameraReset: () => void;
      props: { trackball?: Record<string, unknown> };
      setProps: (p: Record<string, unknown>) => void;
      getImagePass?: (opts?: unknown) => unknown;
    };
    managers: {
      structure: {
        hierarchy: {
          current: {
            structures: Array<{ cell?: unknown; components: MolComponentRef[] }>;
          };
        };
        component: {
          updateRepresentationsTheme: (
            components: unknown[],
            params: { color?: string; transparency?: string },
          ) => Promise<void> | undefined;
          removeRepresentations: (components: unknown[]) => Promise<void> | undefined;
          addRepresentation: (
            components: unknown[],
            type: string,
          ) => Promise<void> | undefined;
        };
      };
    };
    dataTransaction: (fn: () => Promise<void>) => Promise<void>;
  };
  loadStructureFromUrl: (
    url: string,
    format: string,
    isBinary?: boolean,
    options?: Record<string, unknown>,
  ) => Promise<void>;
  loadFiles: (files: File[]) => Promise<void>;
  structureInteractivity: (opts: {
    expression?: (Q: unknown) => unknown;
    action: ("highlight" | "select" | "focus")[];
  }) => void;
  handleResize: () => void;
  dispose: () => void;
}

declare global {
  interface Window {
    molstar?: {
      Viewer: {
        create: (el: HTMLElement, opts?: Record<string, unknown>) => Promise<MolViewerHandle>;
      };
    };
  }
}

let molstarAssetPromise: Promise<void> | null = null;

function loadMolstarAssets(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("SSR"));
  if (window.molstar?.Viewer) return Promise.resolve();
  if (molstarAssetPromise) return molstarAssetPromise;

  molstarAssetPromise = new Promise<void>((resolve, reject) => {
    if (!document.querySelector('link[data-molstar="css"]')) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "/vendor/molstar/molstar.css";
      link.setAttribute("data-molstar", "css");
      document.head.appendChild(link);
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-molstar="js"]');
    if (existing) {
      if (window.molstar?.Viewer) {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Failed loading molstar.js")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "/vendor/molstar/molstar.js";
    script.async = true;
    script.setAttribute("data-molstar", "js");
    script.onload = () => resolve();
    script.onerror = () => {
      molstarAssetPromise = null;
      reject(new Error("Failed loading /vendor/molstar/molstar.js"));
    };
    document.head.appendChild(script);
  });

  return molstarAssetPromise;
}

function hasWebGLSupport(): boolean {
  if (typeof document === "undefined") return true;
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export interface MolstarViewportProps {
  bcifUrl?: string | null;
  cifUrl?: string | null;
  label?: string;
  isAlphaFold?: boolean;
  localFile?: File | null;
  focusRange?: { start: number; end: number; key: number } | null;
  heightClass?: string;
}

export default function MolstarViewport({
  bcifUrl,
  cifUrl,
  label = "BIO Structure",
  isAlphaFold = false,
  localFile = null,
  focusRange = null,
  heightClass = "h-[52vh] min-h-[340px] md:h-[620px]",
}: MolstarViewportProps) {
  const { t } = useI18n();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<MolViewerHandle | null>(null);

  const [ready, setReady] = useState(false);
  const [loadingModel, setLoadingModel] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [webglOk, setWebglOk] = useState(true);

  const [repr, setRepr] = useState<MolRepr>("cartoon");
  const [colorMode, setColorMode] = useState<MolColor>(isAlphaFold ? "plddt" : "chain");
  const [proMode, setProMode] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [touchUnlocked, setTouchUnlocked] = useState(false);

  // Sync default color theme when switching between PDB & AlphaFold
  useEffect(() => {
    setColorMode(isAlphaFold ? "plddt" : "chain");
  }, [isAlphaFold, bcifUrl, cifUrl]);

  // Initialize Mol* Viewer once with StrictMode-safe cleanup
  useEffect(() => {
    if (!hasWebGLSupport()) {
      setWebglOk(false);
      setLoadingModel(false);
      return;
    }

    let cancelled = false;
    let localViewer: MolViewerHandle | null = null;

    (async () => {
      try {
        await loadMolstarAssets();
        if (cancelled || !hostRef.current || !window.molstar?.Viewer) return;
        hostRef.current.innerHTML = "";
        localViewer = await window.molstar.Viewer.create(hostRef.current, {
          layoutIsExpanded: false,
          layoutShowControls: false,
          layoutShowRemoteState: false,
          layoutShowSequence: false,
          layoutShowLog: false,
          layoutShowLeftPanel: false,
          viewportShowExpand: false,
          viewportShowControls: false,
          viewportShowReset: false,
          viewportShowScreenshotControls: false,
          viewportBackgroundColor: "#071410",
          allowMajorPerformanceCaveat: true,
          extensions: ["ma-quality-assessment", "backgrounds", "model-export"],
          pdbProvider: "rcsb",
        });
        if (cancelled) {
          localViewer.dispose();
          return;
        }
        viewerRef.current = localViewer;
        setReady(true);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : t("Gagal memuat mesin 3D Mol*.", "Failed to load Mol* 3D engine."),
          );
          setLoadingModel(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      setReady(false);
      if (localViewer) {
        try {
          localViewer.dispose();
        } catch {
          /* ignore */
        }
      }
      if (viewerRef.current === localViewer) {
        viewerRef.current = null;
      }
    };
  }, [t]);

  const resolveColorTheme = (nextColor: MolColor, af: boolean): string => {
    if (nextColor === "plddt") return af ? "plddt-confidence" : "uncertainty";
    if (nextColor === "chain") return "chain-id";
    if (nextColor === "hydrophobicity") return "hydrophobicity";
    return "element-symbol";
  };

  const applyColorTheme = useCallback(async (v: MolViewerHandle, nextColor: MolColor, af: boolean) => {
    try {
      const structs = v.plugin.managers.structure.hierarchy.current.structures;
      if (!structs || structs.length === 0) return;
      const allComps = structs.flatMap((s) => s.components ?? []);
      const nonSolvent = allComps.filter((c) => !/water|ion/i.test(c.cell?.obj?.label ?? ""));
      const target = nonSolvent.length > 0 ? nonSolvent : allComps;
      if (target.length === 0) return;

      const themeColor = resolveColorTheme(nextColor, af);
      await v.plugin.dataTransaction(async () => {
        await v.plugin.managers.structure.component.updateRepresentationsTheme(target, {
          color: themeColor,
        });
      });
    } catch {
      /* fallback cleanly to Mol* default preset theme */
    }
  }, []);

  const applyRepresentation = useCallback(
    async (v: MolViewerHandle, nextRepr: MolRepr, nextColor: MolColor, af: boolean) => {
      try {
        const structs = v.plugin.managers.structure.hierarchy.current.structures;
        if (!structs || structs.length === 0) return;
        const allComps = structs.flatMap((s) => s.components ?? []);
        const nonSolvent = allComps.filter((c) => !/water|ion/i.test(c.cell?.obj?.label ?? ""));
        const target = nonSolvent.length > 0 ? nonSolvent : allComps;
        if (target.length === 0) return;

        await v.plugin.dataTransaction(async () => {
          await v.plugin.managers.structure.component.removeRepresentations(target);
          await v.plugin.managers.structure.component.addRepresentation(target, nextRepr);
        });
        await applyColorTheme(v, nextColor, af);
      } catch {
        /* fallback cleanly to Mol* default preset representation */
      }
    },
    [applyColorTheme],
  );

  // Load remote .bcif (fallback .cif) or private local File
  useEffect(() => {
    const v = viewerRef.current;
    if (!ready || !v) return;
    if (!localFile && !bcifUrl && !cifUrl) {
      setLoadingModel(false);
      return;
    }

    let cancelled = false;
    setLoadingModel(true);
    setErrorMsg(null);

    (async () => {
      try {
        await v.plugin.clear();
        if (localFile) {
          await v.loadFiles([localFile]);
        } else if (bcifUrl) {
          try {
            await v.loadStructureFromUrl(bcifUrl, "mmcif", true, { label });
          } catch {
            if (cifUrl) {
              await v.loadStructureFromUrl(cifUrl, "mmcif", false, { label });
            } else {
              throw new Error("Unable to fetch BinaryCIF or mmCIF structure.");
            }
          }
        } else if (cifUrl) {
          await v.loadStructureFromUrl(cifUrl, "mmcif", false, { label });
        }

        if (!cancelled) {
          setRepr("cartoon");
          const defaultColor: MolColor = isAlphaFold ? "plddt" : "chain";
          setColorMode(defaultColor);
          await applyColorTheme(v, defaultColor, isAlphaFold);
          setLoadingModel(false);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : t("Struktur 3D gagal dimuat.", "Failed to load 3D structure."),
          );
          setLoadingModel(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ready, bcifUrl, cifUrl, localFile, label, isAlphaFold, applyColorTheme, t]);

  // Apply Pro mode panel visibility
  const toggleProMode = () => {
    const next = !proMode;
    setProMode(next);
    const v = viewerRef.current;
    if (v) {
      v.plugin.layout.updateProps({
        showControls: next,
        showSequence: next,
        showLeftPanel: next,
      });
      setTimeout(() => v.handleResize(), 80);
    }
  };

  // Toggle gentle turntable spin
  const toggleSpin = () => {
    const next = !spinning;
    setSpinning(next);
    const canvas3d = viewerRef.current?.plugin?.canvas3d;
    if (canvas3d) {
      canvas3d.setProps({
        trackball: {
          ...(canvas3d.props?.trackball ?? {}),
          animate: next ? { name: "spin", params: { speed: 0.16, axis: [0, -1, 0] } } : { name: "off", params: {} },
        },
      });
    }
  };

  const resetCamera = () => {
    viewerRef.current?.plugin?.canvas3d?.requestCameraReset();
  };

  const downloadPng = () => {
    const filename = `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-molstar.png`;
    const screenshotHelper = viewerRef.current?.plugin?.helpers?.viewportScreenshot;
    if (screenshotHelper?.download) {
      void screenshotHelper.download(filename);
      return;
    }
    const container = hostRef.current;
    const canvas = container?.querySelector("canvas");
    if (!canvas) return;
    try {
      const url = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
    } catch {
      /* tainted canvas safeguard */
    }
  };

  // Focus domain residue range via MolScript expression
  useEffect(() => {
    const v = viewerRef.current;
    if (!ready || !v || !focusRange) return;
    try {
      v.structureInteractivity({
        expression: (Q: unknown) => {
          const qb = Q as {
            struct: {
              generator: { atomGroups: (o: unknown) => unknown };
              atomProperty: { macromolecular: { label_seq_id: () => unknown } };
            };
            core: {
              logic: { and: (a: unknown[]) => unknown };
              rel: { gre: (a: unknown[]) => unknown; lte: (a: unknown[]) => unknown };
            };
          };
          const seqId = qb.struct.atomProperty.macromolecular.label_seq_id();
          return qb.struct.generator.atomGroups({
            "residue-test": qb.core.logic.and([
              qb.core.rel.gre([seqId, focusRange.start]),
              qb.core.rel.lte([seqId, focusRange.end]),
            ]),
          });
        },
        action: ["select", "focus"],
      });
    } catch {
      /* ignore if residue ids differ on PDB entry */
    }
  }, [ready, focusRange]);

  if (!webglOk) {
    return (
      <div className="flex min-h-[280px] flex-col items-center justify-center rounded-[10px] border border-forest/[0.14] bg-[#071410] p-6 text-center text-white">
        <p className="text-sm font-semibold">{t("WebGL2 tidak aktif di peramban ini", "WebGL2 is disabled in this browser")}</p>
        <p className="mt-1.5 max-w-md text-xs text-white/65">
          {t(
            "Silakan lihat peta keyakinan pLDDT / PAE atau unduh berkas .cif di panel samping.",
            "Please inspect the pLDDT / PAE confidence map or download the .cif file from the side panel.",
          )}
        </p>
      </div>
    );
  }

  return (
    <div className={`relative w-full overflow-hidden rounded-[10px] border border-forest/[0.2] bg-[#071410] ${heightClass}`}>
      {/* Mol* Mount Target */}
      <div ref={hostRef} className="h-full w-full" aria-label={label} />

      {/* Mobile Scroll-Guard Overlay (<768px) */}
      {!touchUnlocked && !loadingModel && !errorMsg && (
        <div className="absolute inset-0 z-20 flex items-end justify-center bg-gradient-to-t from-black/50 via-transparent to-transparent p-4 md:hidden pointer-events-none">
          <button
            type="button"
            onClick={() => setTouchUnlocked(true)}
            className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/25 bg-[#0B1220]/90 px-4 py-2 text-xs font-semibold text-white backdrop-blur"
          >
            <Hand size={14} className="text-jade" aria-hidden />
            {t("Ketuk untuk putar 3D", "Tap to rotate 3D")}
          </button>
        </div>
      )}
      {!touchUnlocked && <div className="absolute inset-0 z-10 md:hidden" aria-hidden />}

      {/* Lock back button on mobile */}
      {touchUnlocked && (
        <button
          type="button"
          onClick={() => setTouchUnlocked(false)}
          className="absolute right-3 top-3 z-30 inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur md:hidden"
        >
          <Minimize2 size={12} aria-hidden />
          {t("Kunci 3D", "Lock 3D")}
        </button>
      )}

      {/* Loading Indicator */}
      {loadingModel && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#071410]/85 text-white">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-jade/30 border-t-jade" />
          <p className="num-mono mt-3 text-xs text-white/80">
            {t("Memuat struktur 3D (BinaryCIF)…", "Loading 3D structure (BinaryCIF)…")}
          </p>
        </div>
      )}

      {/* Error State */}
      {errorMsg && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#071410]/95 p-6 text-center text-white">
          <p className="text-sm font-semibold text-rose-300">{errorMsg}</p>
        </div>
      )}

      {/* Mode Bersih Floating Glass Toolbar */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-30 hidden flex-wrap items-center justify-between gap-2 md:flex">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-lg border border-white/15 bg-[#0B1220]/85 p-1.5 backdrop-blur-md">
          {([
            ["cartoon", t("Kartun", "Cartoon")],
            ["molecular-surface", t("Permukaan", "Surface")],
            ["ball-and-stick", t("Atom", "Atoms")],
          ] as const).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setRepr(id);
                if (viewerRef.current) void applyRepresentation(viewerRef.current, id, colorMode, isAlphaFold);
              }}
              className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                repr === id ? "bg-brand text-white" : "text-white/75 hover:bg-white/10 hover:text-white"
              }`}
            >
              {lbl}
            </button>
          ))}
          <span className="mx-0.5 h-4 w-px bg-white/15" aria-hidden />
          {([
            ["plddt", isAlphaFold ? "pLDDT" : t("Faktor-B", "B-factor")],
            ["chain", t("Rantai", "Chain")],
            ["hydrophobicity", t("Hidrofobisitas", "Hydrophobicity")],
            ["element", t("Elemen", "Element")],
          ] as const).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setColorMode(id);
                if (viewerRef.current) void applyColorTheme(viewerRef.current, id, isAlphaFold);
              }}
              className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                colorMode === id ? "bg-white/20 text-jade" : "text-white/70 hover:bg-white/10 hover:text-white"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0B1220]/85 p-1.5 backdrop-blur-md">
          <button
            type="button"
            onClick={toggleSpin}
            title={t("Putar model", "Spin structure")}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
              spinning ? "bg-brand text-white" : "text-white/75 hover:bg-white/10 hover:text-white"
            }`}
          >
            <RotateCw size={13} aria-hidden />
            {t("Putar", "Spin")}
          </button>
          <button
            type="button"
            onClick={resetCamera}
            title={t("Reset kamera", "Reset camera")}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-white/75 hover:bg-white/10 hover:text-white"
          >
            <RotateCcw size={13} aria-hidden />
          </button>
          <button
            type="button"
            onClick={downloadPng}
            title={t("Ekspor PNG", "Export PNG")}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-white/75 hover:bg-white/10 hover:text-white"
          >
            <Camera size={13} aria-hidden />
            PNG
          </button>
          <button
            type="button"
            onClick={toggleProMode}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              proMode ? "bg-jade text-forest" : "border border-white/20 text-white hover:bg-white/10"
            }`}
          >
            {proMode ? <Maximize2 size={12} aria-hidden /> : <SlidersHorizontal size={12} aria-hidden />}
            {proMode ? t("Mode Bersih", "Clean Mode") : t("Mode Lab Pro", "Pro Lab Mode")}
          </button>
        </div>
      </div>
    </div>
  );
}
