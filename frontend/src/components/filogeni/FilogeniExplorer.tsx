'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Dna,
  ExternalLink,
  GitBranch,
  MapPin,
  Search,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import {
  BIOREGION_COLOR,
  BIOREGIONS,
  fmtInt,
  isTrue,
  safeUrl,
} from '@/lib/format';
import { IucnBadge, SourcePill } from '@/components/ui/Badges';
import type {
  Bioregion,
  Kingdom,
  PhyloNode,
  SpeciesDetailResponse,
} from '@/lib/types';

function countLeaves(node: PhyloNode): number {
  if (!node.children || node.children.length === 0) {
    return node.slug ? 1 : 0;
  }
  return node.children.reduce((sum, c) => sum + countLeaves(c), 0);
}

function collectExpandablePaths(node: PhyloNode, prefix = 'root'): string[] {
  const paths: string[] = [];
  if (node.children && node.children.length > 0) {
    paths.push(prefix);
    node.children.forEach((child, idx) => {
      paths.push(...collectExpandablePaths(child, `${prefix}/${child.name}-${idx}`));
    });
  }
  return paths;
}

function filterTreeByQuery(node: PhyloNode, qLower: string): PhyloNode | null {
  if (!qLower) return node;
  const selfMatch =
    node.name.toLowerCase().includes(qLower) ||
    (node.common_name_id?.toLowerCase().includes(qLower) ?? false);

  if (!node.children || node.children.length === 0) {
    return selfMatch ? node : null;
  }

  if (selfMatch) return node;
  const keptChildren = node.children
    .map((c) => filterTreeByQuery(c, qLower))
    .filter((c): c is PhyloNode => c !== null);

  if (keptChildren.length === 0) return null;
  return { ...node, children: keptChildren };
}

function findFirstLeaf(node: PhyloNode): PhyloNode | null {
  if (node.slug) return node;
  for (const c of node.children ?? []) {
    const found = findFirstLeaf(c);
    if (found) return found;
  }
  return null;
}

export function FilogeniExplorer() {
  const { lang, t } = useI18n();

  const [kingdom, setKingdom] = useState<Kingdom | ''>('');
  const [bioregion, setBioregion] = useState<Bioregion | ''>('');
  const [onlyBarcode, setOnlyBarcode] = useState(false);
  const [searchQ, setSearchQ] = useState('');

  const [rootNode, setRootNode] = useState<PhyloNode | null>(null);
  const [totalTaxa, setTotalTaxa] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [expanded, setExpanded] = useState<Set<string>>(new Set(['root']));
  const [selectedLeaf, setSelectedLeaf] = useState<PhyloNode | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<SpeciesDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});

  // Load hierarchical taxonomy tree from API
  useEffect(() => {
    const ac = new AbortController();
    setLoading(true);
    setError(null);

    api
      .phylogenyTree(
        {
          kingdom: kingdom || undefined,
          bioregion: bioregion || undefined,
          has_barcode: onlyBarcode ? 1 : undefined,
        },
        ac.signal,
      )
      .then((res) => {
        setRootNode(res.tree);
        setTotalTaxa(res.total ?? countLeaves(res.tree));

        // Expand top 3 levels by default (Root -> Kingdom -> Phylum -> Class)
        const initialOpen = new Set<string>(['root']);
        for (const [kIdx, kNode] of (res.tree.children ?? []).entries()) {
          const kPath = `root/${kNode.name}-${kIdx}`;
          initialOpen.add(kPath);
          for (const [pIdx, pNode] of (kNode.children ?? []).entries()) {
            const pPath = `${kPath}/${pNode.name}-${pIdx}`;
            initialOpen.add(pPath);
            for (const [cIdx, cNode] of (pNode.children ?? []).entries()) {
              initialOpen.add(`${pPath}/${cNode.name}-${cIdx}`);
            }
          }
        }
        setExpanded(initialOpen);

        const first = findFirstLeaf(res.tree);
        if (first) setSelectedLeaf((prev) => prev ?? first);
      })
      .catch((err) => {
        if (ac.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : t('Gagal memuat pohon taksonomi.', 'Failed to load taxonomy tree.'),
        );
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });

    return () => ac.abort();
  }, [kingdom, bioregion, onlyBarcode, t]);

  // Fetch rich species dossier when leaf is clicked
  useEffect(() => {
    const slug = selectedLeaf?.slug;
    if (!slug) {
      setSelectedDetail(null);
      return;
    }
    const ac = new AbortController();
    setDetailLoading(true);
    api
      .speciesDetail(slug, ac.signal)
      .then((res) => setSelectedDetail(res))
      .catch(() => {
        if (!ac.signal.aborted) setSelectedDetail(null);
      })
      .finally(() => {
        if (!ac.signal.aborted) setDetailLoading(false);
      });
    return () => ac.abort();
  }, [selectedLeaf?.slug]);

  const filteredTree = useMemo(() => {
    if (!rootNode) return null;
    return filterTreeByQuery(rootNode, searchQ.trim().toLowerCase());
  }, [rootNode, searchQ]);

  const displayedCount = useMemo(
    () => (filteredTree ? countLeaves(filteredTree) : 0),
    [filteredTree],
  );

  const togglePath = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const handleExpandAll = () => {
    if (!filteredTree) return;
    setExpanded(new Set(collectExpandablePaths(filteredTree)));
  };

  const handleCollapseAll = () => {
    setExpanded(new Set(['root']));
  };

  return (
    <main className="mx-auto w-full max-w-[1320px] flex-1 px-5 py-10 sm:px-8">
      {/* Header */}
      <div className="mb-8 flex flex-col gap-4 border-b border-forest/[0.14] pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow mb-2 text-brand">
            {t('Penjelajah Taksonomi & Biogeografi', 'Taxonomy & Biogeography Explorer')}
          </p>
          <h1 className="text-[clamp(1.75rem,3.2vw,2.5rem)] font-bold leading-[1.08] text-forest">
            {t(
              'Pohon Hierarki Taksonomi Nusantara',
              'Indonesian Taxonomic Hierarchy Tree',
            )}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-forest/70">
            {t(
              'Telusuri 120 spesies berfoto riil dari Kingdom hingga Famili & Spesies berdasarkan Hierarki Taksonomi GBIF Backbone.',
              'Browse 120 verified-photo Indonesian species from Kingdom down to Family & Species based on the GBIF Backbone Taxonomy hierarchy.',
            )}
          </p>
        </div>

        <SourcePill
          label={t(
            'Hierarki taksonomi GBIF Backbone',
            'GBIF Backbone Taxonomy Hierarchy',
          )}
        />
      </div>

      {/* Filter Bar */}
      <div className="card mb-6 flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[210px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-forest/45" />
            <input
              type="search"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder={t(
                'Cari spesies, famili, ordo, atau nama lokal…',
                'Search species, family, order, or common name…',
              )}
              className="w-full rounded-[5px] border border-forest/[0.16] bg-white py-1.5 pl-9 pr-3 text-xs text-forest focus:border-brand focus:outline-none"
            />
          </div>

          <select
            aria-label="Kingdom"
            value={kingdom}
            onChange={(e) => setKingdom(e.target.value as Kingdom | '')}
            className="rounded-[5px] border border-forest/[0.16] bg-white px-2.5 py-1.5 text-xs font-semibold text-forest focus:border-brand focus:outline-none"
          >
            <option value="">{t('Semua Kingdom', 'All Kingdoms')}</option>
            <option value="Plantae">Plantae</option>
            <option value="Animalia">Animalia</option>
          </select>

          <select
            aria-label="Bioregion"
            value={bioregion}
            onChange={(e) => setBioregion(e.target.value as Bioregion | '')}
            className="rounded-[5px] border border-forest/[0.16] bg-white px-2.5 py-1.5 text-xs font-semibold text-forest focus:border-brand focus:outline-none"
          >
            <option value="">{t('Semua Bioregion', 'All Bioregions')}</option>
            {BIOREGIONS.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[5px] border border-forest/[0.14] bg-canvas px-2.5 py-1.5 text-xs font-semibold text-forest">
            <input
              type="checkbox"
              checked={onlyBarcode}
              onChange={(e) => setOnlyBarcode(e.target.checked)}
              className="h-3.5 w-3.5 accent-brand"
            />
            {t('Ber-Barcode NCBI', 'NCBI Barcoded')}
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExpandAll}
            className="btn-outline !px-2.5 !py-1.5 !text-xs"
          >
            {t('Buka Semua', 'Expand All')}
          </button>
          <button
            type="button"
            onClick={handleCollapseAll}
            className="btn-outline !px-2.5 !py-1.5 !text-xs"
          >
            {t('Tutup', 'Collapse')}
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-5 flex items-start gap-2 rounded-md border border-rose-300 bg-rose-50 p-3 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Split: Expandable Tree + Sticky Leaf Detail Panel */}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        {/* Left: Hierarchical Taxonomy Tree */}
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-forest/[0.12] bg-canvas/70 px-4 py-2.5">
            <div className="flex items-center gap-2 font-mono text-[11px] text-forest/75">
              <GitBranch className="h-3.5 w-3.5 text-brand" />
              <span>
                {fmtInt(displayedCount, lang)} / {fmtInt(totalTaxa, lang)}{' '}
                {t('spesies tampil', 'species displayed')}
              </span>
            </div>

            <div className="flex items-center gap-3 font-mono text-[10.5px] text-forest/70">
              {BIOREGIONS.map((b) => (
                <span key={b} className="inline-flex items-center gap-1">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: BIOREGION_COLOR[b] }}
                  />
                  {b}
                </span>
              ))}
            </div>
          </div>

          <div className="scrollbar-thin max-h-[680px] overflow-y-auto p-4">
            {loading && (
              <div className="space-y-2 py-6 text-center font-mono text-xs text-brand">
                {t('Memuat pohon taksonomi…', 'Loading taxonomy tree…')}
              </div>
            )}

            {!loading && !filteredTree && (
              <div className="py-10 text-center text-xs text-forest/60">
                {t(
                  'Tidak ada takson cocok dengan filter pencarian.',
                  'No taxa match the current filter.',
                )}
              </div>
            )}

            {!loading && filteredTree && (
              <TreeBranch
                node={filteredTree}
                path="root"
                depth={0}
                expanded={expanded}
                forceExpand={Boolean(searchQ.trim())}
                selectedSlug={selectedLeaf?.slug ?? null}
                lang={lang}
                onToggle={togglePath}
                onSelectLeaf={setSelectedLeaf}
              />
            )}
          </div>

          <div className="border-t border-forest/[0.1] bg-canvas/50 px-4 py-2 font-mono text-[10.5px] text-forest/60">
            {t(
              'Hierarki taksonomi GBIF Backbone (Kingdom → Filum → Kelas → Ordo → Famili → Spesies; bukan jarak filogenetik molekuler terukur).',
              'GBIF Backbone Taxonomy hierarchy (Kingdom → Phylum → Class → Order → Family → Species; schematic taxonomy, not molecular branch length).',
            )}
          </div>
        </div>

        {/* Right: Selected Leaf Detail Drawer/Panel */}
        <aside className="card overflow-hidden lg:sticky lg:top-20">
          <div className="border-b border-forest/[0.12] bg-forest px-4 py-3 text-white">
            <div className="eyebrow !text-[10px] text-jade">
              {t('Detail Spesies Terpilih', 'Selected Species Detail')}
            </div>
            <div className="mt-0.5 truncate text-sm font-bold italic">
              {selectedLeaf?.name ?? t('Pilih spesies di pohon', 'Select a leaf species')}
            </div>
          </div>

          <div className="space-y-4 p-4">
            {!selectedLeaf ? (
              <p className="py-8 text-center text-xs text-forest/60">
                {t(
                  'Klik salah satu spesies pada pohon taksonomi untuk melihat foto riil, status IUCN, dan informasi barcode NCBI.',
                  'Click any leaf species in the taxonomy tree to inspect its verified photo, IUCN status, and NCBI barcode details.',
                )}
              </p>
            ) : (
              <>
                <div className="overflow-hidden rounded-lg border border-forest/[0.12] bg-canvas">
                  <div className="aspect-[4/3] w-full bg-forest/5">
                    {!imgFailed[selectedLeaf.slug ?? selectedLeaf.name] &&
                    (selectedDetail?.primary_photo_url ??
                      selectedLeaf.primary_photo_thumb) ? (
                      <img
                        src={
                          selectedDetail?.primary_photo_url ??
                          selectedLeaf.primary_photo_thumb
                        }
                        alt={selectedLeaf.name}
                        loading="lazy"
                        onError={() =>
                          setImgFailed((p) => ({
                            ...p,
                            [selectedLeaf.slug ?? selectedLeaf.name]: true,
                          }))
                        }
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-forest/45">
                        {selectedLeaf.name}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold italic text-forest">
                      {selectedLeaf.name}
                    </h2>
                    <p className="text-xs text-forest/70">
                      {selectedDetail?.common_name_id ??
                        selectedLeaf.common_name_id ??
                        '—'}
                    </p>
                  </div>
                  {(selectedDetail?.iucn_status ?? selectedLeaf.iucn_status) && (
                    <IucnBadge
                      status={
                        selectedDetail?.iucn_status ??
                        selectedLeaf.iucn_status ??
                        'NE'
                      }
                      lang={lang}
                    />
                  )}
                </div>

                {/* Bioregion & Barcode Badges */}
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
                  {(selectedDetail?.bioregion ?? selectedLeaf.bioregion) && (
                    <span
                      className="rounded px-2 py-0.5 font-semibold text-white"
                      style={{
                        backgroundColor:
                          BIOREGION_COLOR[
                            (selectedDetail?.bioregion ??
                              selectedLeaf.bioregion)!
                          ] ?? '#047857',
                      }}
                    >
                      {selectedDetail?.bioregion ?? selectedLeaf.bioregion}
                    </span>
                  )}
                  {isTrue(selectedDetail?.has_barcode ?? selectedLeaf.has_barcode) ? (
                    <span className="inline-flex items-center gap-1 rounded bg-forest px-2 py-0.5 text-jade">
                      <Dna className="h-3 w-3" />
                      {selectedDetail?.accession
                        ? `NCBI ${selectedDetail.accession}`
                        : 'NCBI GenBank'}
                    </span>
                  ) : (
                    <span className="rounded border border-forest/[0.14] bg-canvas px-2 py-0.5 text-forest/65">
                      {t('Belum ber-barcode NCBI', 'No NCBI barcode yet')}
                    </span>
                  )}
                </div>

                {detailLoading && (
                  <div className="h-14 animate-pulse rounded bg-canvas" />
                )}

                {!detailLoading && selectedDetail && (
                  <div className="space-y-2 rounded-md border border-forest/[0.12] bg-canvas p-3 text-xs">
                    <div className="font-mono text-[10.5px] text-forest/70">
                      {[
                        selectedDetail.kingdom,
                        selectedDetail.phylum,
                        selectedDetail.class_name,
                        selectedDetail.order_name,
                        selectedDetail.family,
                      ]
                        .filter(Boolean)
                        .join(' › ')}
                    </div>
                    <div className="flex items-center justify-between border-t border-forest/[0.08] pt-2 font-mono text-[11px]">
                      <span className="text-forest/65">
                        {t('Catatan GBIF ID', 'GBIF ID Records')}
                      </span>
                      <span className="font-semibold text-forest">
                        {fmtInt(selectedDetail.occurrence_count, lang)}
                      </span>
                    </div>
                    {selectedDetail.accession && safeUrl(selectedDetail.accession_url) && (
                      <a
                        href={safeUrl(selectedDetail.accession_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-brand hover:underline"
                      >
                        NCBI GenBank {selectedDetail.accession} ({selectedDetail.gene})
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}

                {selectedLeaf.slug && (
                  <div className="space-y-2">
                    <Link
                      href={`/spesies?id=${encodeURIComponent(selectedLeaf.slug)}`}
                      className="btn-emerald-sm w-full justify-center"
                    >
                      {t('Buka Dossier Spesies', 'Open Species Dossier')}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      href={`/peta?species=${encodeURIComponent(selectedLeaf.slug)}`}
                      className="btn-outline w-full justify-center !text-xs"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      {t('Lihat Sebaran di Peta', 'View on Map')}
                    </Link>
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}

function TreeBranch({
  node,
  path,
  depth,
  expanded,
  forceExpand,
  selectedSlug,
  lang,
  onToggle,
  onSelectLeaf,
}: {
  node: PhyloNode;
  path: string;
  depth: number;
  expanded: Set<string>;
  forceExpand: boolean;
  selectedSlug: string | null;
  lang: 'id' | 'en';
  onToggle: (path: string) => void;
  onSelectLeaf: (leaf: PhyloNode) => void;
}) {
  const isLeaf = !node.children || node.children.length === 0;
  const isOpen = forceExpand || expanded.has(path);

  if (isLeaf && node.slug) {
    const active = selectedSlug === node.slug;
    return (
      <button
        type="button"
        onClick={() => onSelectLeaf(node)}
        className={`group flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
          active
            ? 'bg-emerald-50 text-forest ring-1 ring-brand/40'
            : 'hover:bg-canvas'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{
              backgroundColor: node.bioregion
                ? BIOREGION_COLOR[node.bioregion]
                : '#047857',
            }}
          />
          <span className="truncate text-xs font-bold italic text-forest">
            {node.name}
          </span>
          {node.common_name_id && (
            <span className="hidden truncate text-[11px] text-forest/60 sm:inline">
              — {node.common_name_id}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isTrue(node.has_barcode) && (
            <span
              title="NCBI GenBank Barcode"
              className="rounded bg-forest px-1.5 py-0.5 font-mono text-[9px] text-jade"
            >
              DNA
            </span>
          )}
          {node.iucn_status && <IucnBadge status={node.iucn_status} lang={lang} />}
        </div>
      </button>
    );
  }

  const leafCount = node.species_count ?? countLeaves(node);

  return (
    <div className={depth > 0 ? 'mt-0.5' : ''}>
      <button
        type="button"
        onClick={() => onToggle(path)}
        className="flex w-full items-center justify-between gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-canvas"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {isOpen ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-brand" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-forest/50" />
          )}
          <span className="rounded bg-canvas px-1.5 py-0.5 font-mono text-[9px] uppercase text-forest/60 border border-forest/[0.1]">
            {node.rank}
          </span>
          <span className="truncate text-xs font-bold text-forest">
            {node.name}
          </span>
        </span>
        <span className="shrink-0 font-mono text-[10px] text-forest/55">
          {leafCount}
        </span>
      </button>

      {isOpen && node.children && node.children.length > 0 && (
        <div className="ml-3.5 border-l border-forest/[0.16] pl-3">
          {node.children.map((child, idx) => (
            <TreeBranch
              key={`${path}/${child.name}-${idx}`}
              node={child}
              path={`${path}/${child.name}-${idx}`}
              depth={depth + 1}
              expanded={expanded}
              forceExpand={forceExpand}
              selectedSlug={selectedSlug}
              lang={lang}
              onToggle={onToggle}
              onSelectLeaf={onSelectLeaf}
            />
          ))}
        </div>
      )}
    </div>
  );
}
