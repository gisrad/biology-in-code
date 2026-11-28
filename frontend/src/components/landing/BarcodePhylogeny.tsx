'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Dna, GitBranch } from 'lucide-react';
import { catalogById } from '@/lib/catalog';
import { REALM_LABEL } from '@/lib/format';
import type { Kingdom, MarkerGene, Realm } from '@/lib/types';

type FilterKey = 'Semua' | Kingdom | Realm;

interface PhyloLeafSpec {
  id: string;
  sci: string;
  vern: string;
  kingdom: Kingdom;
  cladeId: string;
  cladeLabel: string;
  realm: Realm;
  marker: MarkerGene;
}

interface TreeNode {
  id: string;
  label: string;
  sublabel?: string;
  depth: 0 | 1 | 2 | 3;
  parentId: string | null;
  x: number;
  y: number;
  leaf?: PhyloLeafSpec;
}

interface TreeEdge {
  id: string;
  parentId: string;
  childId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  length: number;
  depth: number;
  orderIndex: number;
}

const RAW_LEAVES: Array<{
  id: string;
  kingdom: Kingdom;
  cladeId: string;
  cladeLabel: string;
  realm: Realm;
  marker: MarkerGene;
}> = [
  // Plantae (7)
  { id: 'amorphophallus-titanum', kingdom: 'Plantae', cladeId: 'monocots', cladeLabel: 'Monocots', realm: 'Sunda', marker: 'ITS' },
  { id: 'phalaenopsis-amabilis', kingdom: 'Plantae', cladeId: 'monocots', cladeLabel: 'Monocots', realm: 'Sunda', marker: 'matK' },
  { id: 'shorea-leprosula', kingdom: 'Plantae', cladeId: 'malvales', cladeLabel: 'Malvales · Dipterocarpaceae', realm: 'Sunda', marker: 'rbcL' },
  { id: 'dipterocarpus-hasseltii', kingdom: 'Plantae', cladeId: 'malvales', cladeLabel: 'Malvales · Dipterocarpaceae', realm: 'Sunda', marker: 'rbcL' },
  { id: 'rafflesia-arnoldii', kingdom: 'Plantae', cladeId: 'malpighiales', cladeLabel: 'Malpighiales', realm: 'Sunda', marker: 'ITS' },
  { id: 'rhizophora-mucronata', kingdom: 'Plantae', cladeId: 'malpighiales', cladeLabel: 'Malpighiales', realm: 'Sunda', marker: 'rbcL' },
  { id: 'nepenthes-bicalcarata', kingdom: 'Plantae', cladeId: 'caryophyllales', cladeLabel: 'Caryophyllales', realm: 'Sunda', marker: 'matK' },
  // Animalia · Chordata (10)
  { id: 'varanus-komodoensis', kingdom: 'Animalia', cladeId: 'sauropsida', cladeLabel: 'Sauropsida', realm: 'Wallacea', marker: 'COI' },
  { id: 'casuarius-casuarius', kingdom: 'Animalia', cladeId: 'sauropsida', cladeLabel: 'Sauropsida', realm: 'Sahul', marker: 'COI' },
  { id: 'paradisaea-minor', kingdom: 'Animalia', cladeId: 'sauropsida', cladeLabel: 'Sauropsida', realm: 'Sahul', marker: 'COI' },
  { id: 'dendrolagus-mbaiso', kingdom: 'Animalia', cladeId: 'marsupialia', cladeLabel: 'Mammalia · Marsupialia', realm: 'Sahul', marker: '16S' },
  { id: 'ailurops-ursinus', kingdom: 'Animalia', cladeId: 'marsupialia', cladeLabel: 'Mammalia · Marsupialia', realm: 'Wallacea', marker: '16S' },
  { id: 'pongo-tapanuliensis', kingdom: 'Animalia', cladeId: 'placentalia', cladeLabel: 'Mammalia · Placentalia', realm: 'Sunda', marker: 'COI' },
  { id: 'tarsius-spectrum', kingdom: 'Animalia', cladeId: 'placentalia', cladeLabel: 'Mammalia · Placentalia', realm: 'Wallacea', marker: '16S' },
  { id: 'bubalus-depressicornis', kingdom: 'Animalia', cladeId: 'placentalia', cladeLabel: 'Mammalia · Placentalia', realm: 'Wallacea', marker: '16S' },
  { id: 'babyrousa-celebensis', kingdom: 'Animalia', cladeId: 'placentalia', cladeLabel: 'Mammalia · Placentalia', realm: 'Wallacea', marker: '16S' },
  { id: 'panthera-tigris-sumatrae', kingdom: 'Animalia', cladeId: 'placentalia', cladeLabel: 'Mammalia · Placentalia', realm: 'Sunda', marker: 'COI' },
];

const LEAVES: PhyloLeafSpec[] = RAW_LEAVES.map((item) => {
  const cat = catalogById(item.id);
  return {
    ...item,
    sci: cat?.sci ?? item.id,
    vern: cat?.vern ?? item.id,
  };
});

const FILTER_OPTIONS: FilterKey[] = [
  'Semua',
  'Plantae',
  'Animalia',
  'Sunda',
  'Wallacea',
  'Sahul',
];

const REALM_DOT_COLOR: Record<Realm, string> = {
  Sunda: '#047857',
  Wallacea: '#D97706',
  Sahul: '#0D9488',
};

const BASE_COLOR: Record<'A' | 'T' | 'C' | 'G', string> = {
  A: '#34D399',
  T: '#FB7185',
  C: '#5EEAD4',
  G: '#FCD34D',
};

const MARKER_PRIMER: Record<MarkerGene, string> = {
  rbcL: 'ATGTCACCACAAACAGAGACTAAAGC',
  matK: 'ATGGAGGAGTTACAAGGATATTTAGA',
  ITS: 'TCGTAACAAGGTTTCCGTAGGTGAAC',
  COI: 'CCTCTACCTAATCTTTGGAGCATGAG',
  '16S': 'CGCCTGTTTATCAAAAACATAGCCTC',
};

/** Deterministic illustrative DNA base matrix (8 cols x 10 rows = 80 bp) for visual display. */
function buildIllustrativeMatrix(taxonId: string, marker: MarkerGene): Array<'A' | 'T' | 'C' | 'G'> {
  const primer = MARKER_PRIMER[marker];
  const alphabet: Array<'A' | 'T' | 'C' | 'G'> = ['A', 'T', 'C', 'G'];
  let hash = 2166136261;
  for (let i = 0; i < taxonId.length; i++) {
    hash ^= taxonId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bases: Array<'A' | 'T' | 'C' | 'G'> = [];
  for (let i = 0; i < 80; i++) {
    if (i < primer.length) {
      bases.push(primer[i] as 'A' | 'T' | 'C' | 'G');
    } else {
      hash ^= hash << 13;
      hash ^= hash >>> 17;
      hash ^= hash << 5;
      bases.push(alphabet[Math.abs(hash) % 4]);
    }
  }
  return bases;
}

const DEPTH_X: Record<0 | 1 | 2 | 3, number> = {
  0: 26,
  1: 122,
  2: 268,
  3: 452,
};

function buildCladogramGeometry() {
  const nodesMap = new Map<string, TreeNode>();

  // 1. Create leaves (evenly distributed across viewBox height 540)
  LEAVES.forEach((leaf, idx) => {
    const y = 26 + idx * 30;
    nodesMap.set(leaf.id, {
      id: leaf.id,
      label: leaf.sci,
      depth: 3,
      parentId: leaf.cladeId,
      x: DEPTH_X[3],
      y,
      leaf,
    });
  });

  // 2. Group leaves by clade (depth 2)
  const cladeOrder: Array<{ id: string; label: string; kingdom: Kingdom }> = [
    { id: 'monocots', label: 'Monocots', kingdom: 'Plantae' },
    { id: 'malvales', label: 'Malvales · Dipterocarpaceae', kingdom: 'Plantae' },
    { id: 'malpighiales', label: 'Malpighiales', kingdom: 'Plantae' },
    { id: 'caryophyllales', label: 'Caryophyllales', kingdom: 'Plantae' },
    { id: 'sauropsida', label: 'Sauropsida', kingdom: 'Animalia' },
    { id: 'marsupialia', label: 'Marsupialia', kingdom: 'Animalia' },
    { id: 'placentalia', label: 'Placentalia', kingdom: 'Animalia' },
  ];

  for (const clade of cladeOrder) {
    const childYs = LEAVES.filter((l) => l.cladeId === clade.id).map(
      (l) => nodesMap.get(l.id)!.y,
    );
    const midY = (Math.min(...childYs) + Math.max(...childYs)) / 2;
    nodesMap.set(clade.id, {
      id: clade.id,
      label: clade.label,
      depth: 2,
      parentId: clade.kingdom === 'Plantae' ? 'plantae' : 'animalia',
      x: DEPTH_X[2],
      y: midY,
    });
  }

  // 3. Kingdoms (depth 1)
  const plantYs = cladeOrder
    .filter((c) => c.kingdom === 'Plantae')
    .map((c) => nodesMap.get(c.id)!.y);
  const animalYs = cladeOrder
    .filter((c) => c.kingdom === 'Animalia')
    .map((c) => nodesMap.get(c.id)!.y);

  const plantY = (Math.min(...plantYs) + Math.max(...plantYs)) / 2;
  const animalY = (Math.min(...animalYs) + Math.max(...animalYs)) / 2;

  nodesMap.set('plantae', {
    id: 'plantae',
    label: 'Plantae',
    sublabel: 'rbcL · matK · ITS',
    depth: 1,
    parentId: 'eukaryota',
    x: DEPTH_X[1],
    y: plantY,
  });

  nodesMap.set('animalia', {
    id: 'animalia',
    label: 'Animalia',
    sublabel: 'Chordata · COI · 16S',
    depth: 1,
    parentId: 'eukaryota',
    x: DEPTH_X[1],
    y: animalY,
  });

  // 4. Root (depth 0)
  nodesMap.set('eukaryota', {
    id: 'eukaryota',
    label: 'Eukaryota',
    depth: 0,
    parentId: null,
    x: DEPTH_X[0],
    y: (plantY + animalY) / 2,
  });

  const nodes = Array.from(nodesMap.values());
  const edges: TreeEdge[] = [];
  let orderIndex = 0;

  for (const node of nodes) {
    if (!node.parentId) continue;
    const parent = nodesMap.get(node.parentId);
    if (!parent) continue;
    const length = Math.abs(node.y - parent.y) + Math.abs(node.x - parent.x);
    edges.push({
      id: `${parent.id}__${node.id}`,
      parentId: parent.id,
      childId: node.id,
      x1: parent.x,
      y1: parent.y,
      x2: node.x,
      y2: node.y,
      length,
      depth: node.depth,
      orderIndex: orderIndex++,
    });
  }

  return { nodes, nodesMap, edges };
}

const GEOMETRY = buildCladogramGeometry();

function getAncestorSet(nodeId: string): Set<string> {
  const set = new Set<string>();
  let curr: string | null = nodeId;
  while (curr) {
    set.add(curr);
    curr = GEOMETRY.nodesMap.get(curr)?.parentId ?? null;
  }
  return set;
}

function matchesFilter(leaf: PhyloLeafSpec, filter: FilterKey): boolean {
  if (filter === 'Semua') return true;
  if (filter === 'Plantae' || filter === 'Animalia') return leaf.kingdom === filter;
  return leaf.realm === filter;
}

export default function BarcodePhylogeny() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [filter, setFilter] = useState<FilterKey>('Semua');
  const [selectedId, setSelectedId] = useState<string>('shorea-leprosula');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [drawn, setDrawn] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  // Detect prefers-reduced-motion & scroll-into-view trigger
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) {
      setReducedMotion(true);
      setDrawn(true);
      return;
    }

    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setDrawn(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setDrawn(true);
          observer.disconnect();
        }
      },
      { threshold: 0.14 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Keep selected taxon inside active filter when filter switches
  const handleFilterChange = (next: FilterKey) => {
    setFilter(next);
    const currentLeaf = LEAVES.find((l) => l.id === selectedId);
    if (!currentLeaf || !matchesFilter(currentLeaf, next)) {
      const firstMatch = LEAVES.find((l) => matchesFilter(l, next));
      if (firstMatch) setSelectedId(firstMatch.id);
    }
  };

  const activeId = hoveredId ?? selectedId;
  const activeLeaf = useMemo(
    () => LEAVES.find((l) => l.id === activeId) ?? LEAVES[2],
    [activeId],
  );

  const activeAncestors = useMemo(() => getAncestorSet(activeLeaf.id), [activeLeaf.id]);

  // Set of nodes that belong to at least one matching leaf under the active filter
  const matchingNodeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const leaf of LEAVES) {
      if (matchesFilter(leaf, filter)) {
        for (const anc of getAncestorSet(leaf.id)) {
          ids.add(anc);
        }
      }
    }
    return ids;
  }, [filter]);

  const baseMatrix = useMemo(
    () => buildIllustrativeMatrix(activeLeaf.id, activeLeaf.marker),
    [activeLeaf.id, activeLeaf.marker],
  );

  const gcPct = useMemo(() => {
    const gc = baseMatrix.filter((b) => b === 'G' || b === 'C').length;
    return Math.round((gc / baseMatrix.length) * 100);
  }, [baseMatrix]);

  const activeCount = useMemo(
    () => LEAVES.filter((l) => matchesFilter(l, filter)).length,
    [filter],
  );

  const cladeBreadcrumb = `Eukaryota → ${
    activeLeaf.kingdom === 'Animalia' ? 'Animalia · Chordata' : 'Plantae'
  } → ${activeLeaf.cladeLabel}`;

  return (
    <section
      ref={sectionRef}
      id="filogeni"
      aria-labelledby="phylo-heading"
      className="mx-auto max-w-[1320px] border-t border-forest/[0.14] px-5 py-16 sm:px-8"
    >
      {/* Section Header + Filter Pills */}
      <div className="mb-8 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow mb-3 text-brand">Barcode ke Filogeni</p>
          <h2
            id="phylo-heading"
            className="max-w-2xl text-[clamp(1.75rem,3vw,2.5rem)] font-bold leading-[1.06] text-forest"
          >
            Dari untai A–T–C–G ke percabangan taksonomi Nusantara.
          </h2>
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter kladogram taksonomi"
        >
          {FILTER_OPTIONS.map((opt) => {
            const on = filter === opt;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => handleFilterChange(opt)}
                aria-pressed={on}
                className={`rounded-[5px] border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  on
                    ? 'border-forest bg-forest text-jade'
                    : 'border-forest/[0.14] bg-white text-forest/75 hover:border-brand hover:text-brand'
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>
      </div>

      {/* Split Editorial Cladogram Card */}
      <div className="grid overflow-hidden rounded-[10px] border border-forest/[0.14] bg-white lg:grid-cols-[340px_1fr]">
        {/* LEFT: Dark Forest Vertical DNA Base Matrix & Selected Taxon Card */}
        <div className="relative flex flex-col justify-between bg-forest p-5 text-white sm:p-6">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(85% 55% at 0% 0%, rgba(4,120,87,0.34), transparent 70%)',
            }}
          />

          <div className="relative space-y-4">
            {/* Matrix Header */}
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.12] pb-3">
              <div className="flex items-center gap-2">
                <Dna className="h-4 w-4 text-jade" />
                <span className="eyebrow !text-[10.5px] text-white/80">
                  Matriks Basa DNA
                </span>
              </div>
              <span className="num-mono rounded bg-brand px-2 py-0.5 text-[11px] font-semibold text-white">
                {activeLeaf.marker}
              </span>
            </div>

            {/* Vertical 8x10 DNA Base Matrix */}
            <div className="rounded-md border border-white/[0.12] bg-[#031B13]/90 p-3">
              <div className="mb-2 flex items-center justify-between font-mono text-[10px] text-white/55">
                <span>5&prime; → 3&prime; (80 bp ilustratif)</span>
                <span className="text-jade">GC {gcPct}%</span>
              </div>
              <div
                className="grid grid-cols-8 gap-1 font-mono text-[11px] font-medium"
                aria-label={`Matriks basa DNA ilustratif untuk ${activeLeaf.sci}`}
              >
                {baseMatrix.map((base, idx) => (
                  <div
                    key={`${activeLeaf.id}-b-${idx}`}
                    className="flex h-6 items-center justify-center rounded-[3px] border border-white/[0.06] bg-white/[0.03]"
                    style={{ color: BASE_COLOR[base] }}
                  >
                    {base}
                  </div>
                ))}
              </div>
              <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.08] pt-2 font-mono text-[10px]">
                {(['A', 'T', 'C', 'G'] as const).map((b) => (
                  <span key={b} className="inline-flex items-center gap-1 text-white/75">
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ backgroundColor: BASE_COLOR[b] }}
                    />
                    {b}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Selected Taxon Detail Block */}
          <div className="relative mt-5 space-y-3 rounded-md border border-white/[0.14] bg-white/[0.04] p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="eyebrow !text-[10px] text-jade">Takson Aktif</p>
                <h3 className="mt-1 truncate text-base font-bold italic text-white">
                  {activeLeaf.sci}
                </h3>
                <p className="text-xs text-white/70">{activeLeaf.vern}</p>
              </div>
              <span
                className="shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold text-white"
                style={{ backgroundColor: REALM_DOT_COLOR[activeLeaf.realm] }}
              >
                {REALM_LABEL[activeLeaf.realm]}
              </span>
            </div>

            <div className="flex items-start gap-1.5 border-t border-white/[0.1] pt-2.5 font-mono text-[10.5px] leading-snug text-white/70">
              <GitBranch className="mt-0.5 h-3.5 w-3.5 shrink-0 text-jade" />
              <span>{cladeBreadcrumb}</span>
            </div>

            <Link
              href={`/explorer?taxon=${activeLeaf.id}`}
              className="btn-emerald-sm w-full justify-center"
            >
              Lihat di Peta H3
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* RIGHT: Swiss-Grid Orthogonal SVG Cladogram */}
        <div className="flex min-w-0 flex-col justify-between bg-white">
          {/* Top Legend Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-forest/[0.12] bg-canvas/70 px-4 py-2.5 sm:px-5">
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-forest/75">
              {(['Sunda', 'Wallacea', 'Sahul'] as const).map((r) => (
                <span key={r} className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: REALM_DOT_COLOR[r] }}
                  />
                  {REALM_LABEL[r]}
                </span>
              ))}
            </div>
            <span className="num-mono text-[11px] text-forest/60">
              {activeCount} / {LEAVES.length} takson tampil · sorot/klik simpul
            </span>
          </div>

          {/* Scroll-safe SVG container (zero page-level overflow on 390px mobile) */}
          <div className="scrollbar-thin w-full overflow-x-auto px-3 py-3 sm:px-5">
            <svg
              viewBox="0 0 760 540"
              role="img"
              aria-label="Kladogram skematis 17 takson ikonik Nusantara berakar pada Eukaryota"
              className="block h-auto w-full min-w-[600px]"
            >
              {/* Subtle Swiss-grid vertical depth guides */}
              <g stroke="rgba(4, 36, 25, 0.06)" strokeDasharray="3 4">
                <line x1={DEPTH_X[0]} y1={12} x2={DEPTH_X[0]} y2={522} />
                <line x1={DEPTH_X[1]} y1={12} x2={DEPTH_X[1]} y2={522} />
                <line x1={DEPTH_X[2]} y1={12} x2={DEPTH_X[2]} y2={522} />
                <line x1={DEPTH_X[3]} y1={12} x2={DEPTH_X[3]} y2={522} />
              </g>

              {/* Column Depth Captions */}
              <g
                fontFamily="JetBrains Mono, ui-monospace, monospace"
                fontSize="9"
                fill="rgba(4, 36, 25, 0.42)"
                letterSpacing="0.08em"
              >
                <text x={DEPTH_X[0]} y={534} textAnchor="start">
                  DOMAIN
                </text>
                <text x={DEPTH_X[1]} y={534} textAnchor="middle">
                  KINGDOM
                </text>
                <text x={DEPTH_X[2]} y={534} textAnchor="middle">
                  KLAD UTAMA
                </text>
                <text x={DEPTH_X[3] + 18} y={534} textAnchor="start">
                  TAKSON &amp; LOKUS
                </text>
              </g>

              {/* Orthogonal Cladogram Branches */}
              <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                {GEOMETRY.edges.map((edge) => {
                  const isHighlighted =
                    activeAncestors.has(edge.parentId) &&
                    activeAncestors.has(edge.childId);
                  const isVisible = matchingNodeIds.has(edge.childId);
                  const delayMs = reducedMotion
                    ? 0
                    : (edge.depth - 1) * 180 + edge.orderIndex * 18;

                  return (
                    <path
                      key={edge.id}
                      d={`M ${edge.x1} ${edge.y1} L ${edge.x1} ${edge.y2} L ${edge.x2} ${edge.y2}`}
                      stroke={isHighlighted ? '#047857' : 'rgba(4, 36, 25, 0.24)'}
                      strokeWidth={isHighlighted ? 2.5 : 1.25}
                      strokeDasharray={edge.length}
                      strokeDashoffset={drawn ? 0 : edge.length}
                      opacity={isVisible ? 1 : 0.18}
                      style={{
                        transition: reducedMotion
                          ? 'stroke 160ms ease, stroke-width 160ms ease, opacity 180ms ease'
                          : `stroke-dashoffset 520ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms, stroke 160ms ease, stroke-width 160ms ease, opacity 180ms ease`,
                      }}
                    />
                  );
                })}
              </g>

              {/* Internal Nodes (Eukaryota, Plantae, Animalia, Clades) */}
              <g>
                {GEOMETRY.nodes
                  .filter((n) => n.depth < 3)
                  .map((node) => {
                    const isHighlighted = activeAncestors.has(node.id);
                    const isVisible = matchingNodeIds.has(node.id);
                    return (
                      <g
                        key={node.id}
                        opacity={isVisible ? 1 : 0.22}
                        style={{ transition: 'opacity 180ms ease' }}
                      >
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r={isHighlighted ? 4.5 : 3.2}
                          fill={isHighlighted ? '#047857' : '#FFFFFF'}
                          stroke={isHighlighted ? '#042419' : 'rgba(4, 36, 25, 0.45)'}
                          strokeWidth={1.5}
                        />
                        <text
                          x={node.depth === 0 ? node.x + 6 : node.x - 6}
                          y={node.y - 7}
                          textAnchor={node.depth === 0 ? 'start' : 'end'}
                          fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
                          fontSize={node.depth <= 1 ? '10.5' : '9.5'}
                          fontWeight={isHighlighted ? 700 : 600}
                          fill={isHighlighted ? '#042419' : 'rgba(4, 36, 25, 0.72)'}
                        >
                          {node.label}
                        </text>
                        {node.sublabel && (
                          <text
                            x={node.x - 6}
                            y={node.y + 13}
                            textAnchor="end"
                            fontFamily="JetBrains Mono, ui-monospace, monospace"
                            fontSize="8.5"
                            fill="rgba(4, 36, 25, 0.48)"
                          >
                            {node.sublabel}
                          </text>
                        )}
                      </g>
                    );
                  })}
              </g>

              {/* Interactive Leaf Taxa Rows */}
              <g>
                {GEOMETRY.nodes
                  .filter((n) => n.depth === 3 && n.leaf)
                  .map((node) => {
                    const leaf = node.leaf!;
                    const isSelected = activeLeaf.id === leaf.id;
                    const isVisible = matchesFilter(leaf, filter);
                    const dotColor = REALM_DOT_COLOR[leaf.realm];

                    return (
                      <g
                        key={leaf.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`${leaf.sci} (${leaf.vern}), ${REALM_LABEL[leaf.realm]}, lokus ${leaf.marker}`}
                        onMouseEnter={() => setHoveredId(leaf.id)}
                        onMouseLeave={() => setHoveredId(null)}
                        onClick={() => setSelectedId(leaf.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedId(leaf.id);
                          }
                        }}
                        className="cursor-pointer outline-none"
                        opacity={isVisible ? 1 : 0.22}
                        style={{ transition: 'opacity 180ms ease' }}
                      >
                        {/* Invisible wide hit-area row */}
                        <rect
                          x={DEPTH_X[3] - 10}
                          y={node.y - 13}
                          width={318}
                          height={26}
                          rx={4}
                          fill={isSelected ? 'rgba(4, 120, 87, 0.09)' : 'transparent'}
                        />

                        {/* Active halo ring */}
                        {isSelected && (
                          <circle
                            cx={node.x}
                            cy={node.y}
                            r={8.5}
                            fill="none"
                            stroke={dotColor}
                            strokeWidth={1.5}
                            opacity={0.45}
                          />
                        )}

                        {/* Realm-colored leaf dot */}
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r={isSelected ? 5 : 4}
                          fill={dotColor}
                          stroke="#FFFFFF"
                          strokeWidth={1.5}
                        />

                        {/* Italicized Scientific Name */}
                        <text
                          x={node.x + 14}
                          y={node.y + 3.5}
                          fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
                          fontSize="11.5"
                          fontStyle="italic"
                          fontWeight={isSelected ? 700 : 500}
                          fill={isSelected ? '#042419' : 'rgba(4, 36, 25, 0.84)'}
                        >
                          {leaf.sci}
                        </text>

                        {/* Right-aligned locus badge */}
                        <rect
                          x={702}
                          y={node.y - 8.5}
                          width={44}
                          height={17}
                          rx={3}
                          fill={isSelected ? '#042419' : '#F6FAF8'}
                          stroke={isSelected ? '#042419' : 'rgba(4, 36, 25, 0.14)'}
                          strokeWidth={1}
                        />
                        <text
                          x={724}
                          y={node.y + 3.2}
                          textAnchor="middle"
                          fontFamily="JetBrains Mono, ui-monospace, monospace"
                          fontSize="9.5"
                          fontWeight={600}
                          fill={isSelected ? '#34D399' : '#047857'}
                        >
                          {leaf.marker}
                        </text>
                      </g>
                    );
                  })}
              </g>
            </svg>
          </div>

          {/* Explicit Honest Footer Caption */}
          <div className="border-t border-forest/[0.12] bg-canvas/50 px-4 py-2.5 text-[11px] text-forest/65 sm:px-5">
            <span className="font-mono">
              Topologi taksonomi skematis (bukan skala jarak cabang molekuler terukur)
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
