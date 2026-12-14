import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  BrainCircuit,
  Cpu,
  GitBranch,
  GitCommit,
  GitMerge,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import type {
  AIVariant,
  EffectiveMemory,
  ExplorerSubView,
  MainBrain,
  MemoryCheckpoint,
  ProviderKey,
} from '../types';
import {
  formatContentPreview,
  formatRelativeTime,
  inferProvider,
  parsePendingConflicts,
  rollbackTargets,
} from '../utils/format';

export interface BranchGraphProps {
  viewMode: ExplorerSubView;
  repository: MainBrain;
  branches: AIVariant[];
  checkpoints: MemoryCheckpoint[];
  memories: EffectiveMemory[];
  selectedBranchId: string;
  onSelectBranch: (branchId: string) => void;
  onRollback: (branchId: string, checkpointId: string) => void;
  onOpenNewBranch: () => void;
  onOpenDiff: (branchId: string) => void;
  showInactiveDimmed?: boolean;
  showInheritanceLinks?: boolean;
  fitSignal?: number;
}

const CANVAS_W = 780;
const CANVAS_H = 440;
const CENTER_X = 390;
const CENTER_Y = 220;
const MAIN_RADIUS = 72; // 144px diameter
const CARD_W = 196;
const CARD_H = 88;

function ProviderIcon({
  providerKey,
  size = 18,
  color,
}: {
  providerKey: ProviderKey;
  size?: number;
  color?: string;
}) {
  const props = { size, strokeWidth: 1.75, style: { color }, 'aria-hidden': true as const };
  switch (providerKey) {
    case 'chatgpt':
      return <Bot {...props} />;
    case 'claude':
      return <Sparkles {...props} />;
    case 'gemini':
      return <Cpu {...props} />;
    case 'ollama':
      return <Terminal {...props} />;
    default:
      return <GitBranch {...props} />;
  }
}

interface PositionedVariant {
  branch: AIVariant;
  x: number; // card center X
  y: number; // card center Y
  provider: ReturnType<typeof inferProvider>;
  versionLabel: string;
}

function computeVariantPositions(
  variants: AIVariant[],
  checkpointMap: Map<string, MemoryCheckpoint>,
  mainVersion: string
): PositionedVariant[] {
  const count = variants.length;
  if (count === 0) return [];

  // Hand-tuned symmetric coordinates matching Stitch for 1–4 variants
  const presetCoords: Record<number, Array<{ x: number; y: number }>> = {
    1: [{ x: 616, y: 220 }],
    2: [
      { x: 146, y: 220 },
      { x: 634, y: 220 },
    ],
    3: [
      { x: 140, y: 122 },
      { x: 140, y: 318 },
      { x: 640, y: 220 },
    ],
    4: [
      { x: 132, y: 120 },
      { x: 132, y: 320 },
      { x: 648, y: 120 },
      { x: 648, y: 320 },
    ],
  };

  return variants.map((branch, idx) => {
    let x: number;
    let y: number;
    const preset = presetCoords[count];
    if (preset) {
      x = preset[idx].x;
      y = preset[idx].y;
    } else {
      // Radial ellipse around center for 5+ variants
      const angle = -Math.PI * 0.78 + (idx / count) * Math.PI * 2;
      x = CENTER_X + Math.cos(angle) * 270;
      y = CENTER_Y + Math.sin(angle) * 158;
    }

    const headCp = checkpointMap.get(branch.head_checkpoint_id);
    const versionLabel = headCp?.version_label ?? mainVersion;
    const provider = inferProvider(branch.name, branch.role_description);

    return { branch, x, y, provider, versionLabel };
  });
}

export const BranchGraph: React.FC<BranchGraphProps> = ({
  viewMode,
  repository,
  branches,
  checkpoints,
  memories,
  selectedBranchId,
  onSelectBranch,
  onRollback,
  onOpenNewBranch,
  onOpenDiff,
  showInactiveDimmed = false,
  showInheritanceLinks = true,
  fitSignal = 0,
}) => {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [hoveredBranchId, setHoveredBranchId] = useState<string | null>(null);
  const [selectedCpId, setSelectedCpId] = useState<string | null>(null);
  const panStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ active: false, startX: 0, startY: 0, originX: 0, originY: 0 });
  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  useEffect(() => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  }, [fitSignal]);

  const [canvasEl, setCanvasEl] = useState<HTMLElement | null>(null);
  const [fitScale, setFitScale] = useState(1);
  useEffect(() => {
    if (!canvasEl || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      setFitScale(Math.max(0.4, Math.min(1, entry.contentRect.width / CANVAS_W)));
    });
    observer.observe(canvasEl);
    return () => observer.disconnect();
  }, [canvasEl]);

  const checkpointMap = useMemo(() => {
    const map = new Map<string, MemoryCheckpoint>();
    checkpoints.forEach((cp) => map.set(cp.id, cp));
    return map;
  }, [checkpoints]);

  const mainBranch = useMemo(
    () => branches.find((b) => b.is_main) ?? branches[0] ?? null,
    [branches]
  );

  const variantBranches = useMemo(
    () => branches.filter((b) => !b.is_main),
    [branches]
  );

  const selectedBranch = useMemo(
    () => branches.find((b) => b.id === selectedBranchId) ?? mainBranch,
    [branches, selectedBranchId, mainBranch]
  );

  const positionedVariants = useMemo(
    () => computeVariantPositions(variantBranches, checkpointMap, repository.current_version),
    [variantBranches, checkpointMap, repository.current_version]
  );

  // Lineage DAG layout
  const dagLayout = useMemo(() => {
    const sortedCps = [...checkpoints].sort((a, b) =>
      a.created_at.localeCompare(b.created_at)
    );
    const laneIndex = new Map<string, number>();
    branches.forEach((b, idx) => laneIndex.set(b.id, idx));

    const colSpacing = 128;
    const rowSpacing = 62;
    const padLeft = 188;
    const padTop = 48;

    const posMap = new Map<string, { x: number; y: number; lane: number }>();
    sortedCps.forEach((cp, idx) => {
      const lane = laneIndex.get(cp.branch_id) ?? 0;
      posMap.set(cp.id, {
        x: padLeft + idx * colSpacing,
        y: padTop + lane * rowSpacing,
        lane,
      });
    });

    const width = Math.max(760, padLeft + sortedCps.length * colSpacing + 90);
    const height = Math.max(260, padTop + branches.length * rowSpacing + 36);
    return { sortedCps, posMap, width, height, padTop, rowSpacing };
  }, [branches, checkpoints]);

  // Shared base-snapshot inheritance links between variants
  const inheritancePairs = useMemo(() => {
    if (!showInheritanceLinks || positionedVariants.length < 2) return [];
    const pairs: Array<{ from: PositionedVariant; to: PositionedVariant; key: string }> = [];
    const byBase = new Map<string, PositionedVariant[]>();
    positionedVariants.forEach((pv) => {
      const key = pv.branch.base_checkpoint_id;
      const list = byBase.get(key) ?? [];
      list.push(pv);
      byBase.set(key, list);
    });
    byBase.forEach((group) => {
      for (let i = 0; i < group.length - 1; i++) {
        pairs.push({
          from: group[i],
          to: group[i + 1],
          key: `${group[i].branch.id}-${group[i + 1].branch.id}`,
        });
      }
    });
    return pairs;
  }, [positionedVariants, showInheritanceLinks]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    panStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
    };
    setIsPanning(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panStateRef.current.active) return;
    const dx = e.clientX - panStateRef.current.startX;
    const dy = e.clientY - panStateRef.current.startY;
    setPan({
      x: Math.max(-220, Math.min(220, panStateRef.current.originX + dx)),
      y: Math.max(-160, Math.min(160, panStateRef.current.originY + dy)),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panStateRef.current.active) return;
    panStateRef.current.active = false;
    setIsPanning(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const zoomIn = () => setScale((s) => Math.min(1.4, Number((s + 0.1).toFixed(2))));
  const zoomOut = () => setScale((s) => Math.max(0.7, Number((s - 0.1).toFixed(2))));
  const zoomReset = () => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  };

  const selectedCp = checkpoints.find((c) => c.id === selectedCpId) ?? null;
  const selectedCpBranch = selectedCp
    ? branches.find((b) => b.id === selectedCp.branch_id) ?? null
    : null;

  // ============================================================================
  // VIEW 1: NETWORK VIEW (Radial Hub-and-Spoke Neuron Link)
  // ============================================================================
  if (viewMode === 'network') {
    const isMainSelected = mainBranch ? selectedBranchId === mainBranch.id : true;
    const mainX = variantBranches.length === 0 ? 235 : CENTER_X;
    const mainY = CENTER_Y;

    return (
      <section
        ref={setCanvasEl}
        aria-label="Neural connection graph"
        className="canvas-frame canvas-grid"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ cursor: isPanning ? 'grabbing' : 'grab' }}
      >
        {/* Top-Left Zoom Controls */}
        <div className="graph-zoom-bar" role="group" aria-label="Canvas zoom controls">
          <button
            type="button"
            className="graph-zoom-btn"
            aria-label="Zoom out"
            onClick={zoomOut}
          >
            <Minus size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="graph-zoom-btn mono-xs tabular-nums"
            aria-label="Reset zoom to 100%"
            onClick={zoomReset}
            style={{ width: 52 }}
          >
            {Math.round(scale * 100)}%
          </button>
          <button
            type="button"
            className="graph-zoom-btn"
            aria-label="Zoom in"
            onClick={zoomIn}
          >
            <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="graph-zoom-btn"
            aria-label="Fit graph to view"
            onClick={zoomReset}
          >
            <Maximize2 size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Top-Right Connection Legend */}
        <div className="graph-legend" aria-label="Connection legend">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span
              aria-hidden="true"
              style={{
                width: 16,
                height: 2,
                borderRadius: 9999,
                background: 'var(--connection)',
                display: 'inline-block',
              }}
            />
            <span className="label-sm text-secondary">Core Connection</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span
              aria-hidden="true"
              style={{
                width: 16,
                height: 0,
                borderTop: '1.5px dashed var(--primary-glow)',
                display: 'inline-block',
              }}
            />
            <span className="label-sm text-secondary">Base Snapshot</span>
          </div>
        </div>

        {/* Transformable Neural Graph Stage */}
        <div
          style={{
            position: 'relative',
            width: CANVAS_W,
            height: CANVAS_H,
            flexShrink: 0,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale * fitScale})`,
            transformOrigin: 'center center',
            transition:
              isPanning || prefersReducedMotion
                ? 'none'
                : 'transform var(--dur-enter) var(--ease-enter)',
          }}
        >
          {/* SVG Neural Pathways */}
          <svg
            width={CANVAS_W}
            height={CANVAS_H}
            viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
            fill="none"
            aria-hidden="true"
            style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
          >
            {variantBranches.length === 0 ? (
              <>
                <path
                  d={`M ${mainX + MAIN_RADIUS} ${mainY} C ${mainX + 125} ${mainY}, ${410 - 65} ${mainY}, 420 ${mainY}`}
                  stroke="#8B5CF6"
                  strokeWidth={1.75}
                  strokeDasharray="5 5"
                  strokeOpacity={0.65}
                />
                <circle cx={mainX + MAIN_RADIUS} cy={mainY} r={3.5} fill="#8B5CF6" />
                <circle cx={420} cy={mainY} r={3.5} fill="#60A5FA" />
              </>
            ) : (
              <>
                {/* Core connections: Main Brain -> each AI Variant */}
                {positionedVariants.map((pv) => {
                  const isRight = pv.x >= mainX;
                  const stacked = Math.abs(pv.x - mainX) < CARD_W / 2 + MAIN_RADIUS / 2;
                  const isBelow = pv.y > mainY;
                  const targetX = stacked ? pv.x : isRight ? pv.x - CARD_W / 2 : pv.x + CARD_W / 2;
                  const targetY = stacked ? pv.y + (isBelow ? -CARD_H / 2 : CARD_H / 2) : pv.y;
                  const angle = Math.atan2(targetY - mainY, targetX - mainX);
                  const startX = mainX + Math.cos(angle) * MAIN_RADIUS;
                  const startY = mainY + Math.sin(angle) * MAIN_RADIUS;
                  const ctrlOffset = Math.abs(targetX - startX) * 0.45;
                  const c1x = isRight ? startX + ctrlOffset : startX - ctrlOffset;
                  const c2x = isRight ? targetX - ctrlOffset : targetX + ctrlOffset;
                  const midY = (startY + targetY) / 2;
                  const d = stacked
                    ? `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${startX.toFixed(1)} ${midY.toFixed(1)}, ${targetX.toFixed(1)} ${midY.toFixed(1)}, ${targetX.toFixed(1)} ${targetY.toFixed(1)}`
                    : `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${c1x.toFixed(1)} ${startY.toFixed(1)}, ${c2x.toFixed(1)} ${targetY.toFixed(1)}, ${targetX.toFixed(1)} ${targetY.toFixed(1)}`;

                  const isHighlighted =
                    selectedBranchId === pv.branch.id ||
                    hoveredBranchId === pv.branch.id ||
                    isMainSelected;

                  return (
                    <g key={`conn-${pv.branch.id}`}>
                      <path
                        d={d}
                        stroke={
                          selectedBranchId === pv.branch.id ? pv.provider.hex : '#60A5FA'
                        }
                        strokeWidth={isHighlighted ? 2.25 : 1.75}
                        strokeOpacity={isHighlighted ? 0.88 : 0.42}
                      />
                      <circle
                        cx={startX}
                        cy={startY}
                        r={isHighlighted ? 4 : 3}
                        fill="#8B5CF6"
                      />
                      <circle
                        cx={targetX}
                        cy={targetY}
                        r={isHighlighted ? 4 : 3}
                        fill={pv.provider.hex}
                      />
                    </g>
                  );
                })}

                {/* Subtle dashed Base Snapshot links between sibling variants */}
                {inheritancePairs.map(({ from, to, key }) => {
                  const midX = (from.x + to.x) / 2;
                  const midY = (from.y + to.y) / 2;
                  const d = `M ${from.x} ${from.y} Q ${midX} ${midY}, ${to.x} ${to.y}`;
                  return (
                    <path
                      key={`base-${key}`}
                      d={d}
                      stroke="#8B5CF6"
                      strokeWidth={1.4}
                      strokeDasharray="4 4"
                      strokeOpacity={0.38}
                    />
                  );
                })}
              </>
            )}
          </svg>

          {/* Center Node: Main Brain */}
          {mainBranch && (
            <button
              type="button"
              className="node-main-brain"
              aria-pressed={isMainSelected}
              onClick={() => onSelectBranch(mainBranch.id)}
              onMouseEnter={() => setHoveredBranchId(mainBranch.id)}
              onMouseLeave={() => setHoveredBranchId(null)}
              style={{
                position: 'absolute',
                left: mainX - MAIN_RADIUS,
                top: mainY - MAIN_RADIUS,
                width: MAIN_RADIUS * 2,
                height: MAIN_RADIUS * 2,
                borderColor: isMainSelected ? '#A78BFA' : 'var(--primary-glow)',
                boxShadow: isMainSelected
                  ? '0 0 32px rgba(139, 92, 246, 0.32)'
                  : '0 0 24px rgba(139, 92, 246, 0.2)',
              }}
            >
              <BrainCircuit
                size={28}
                strokeWidth={1.75}
                style={{ color: 'var(--primary-glow)' }}
                aria-hidden="true"
              />
              <span className="title-sm">Main Brain</span>
              <span className="mono-xs text-secondary tabular-nums">
                {repository.current_version}
              </span>
              <span className="mono-xs text-muted tabular-nums">
                {mainBranch.effective_memory_count} mem
              </span>
            </button>
          )}

          {/* Empty AI Variant State */}
          {variantBranches.length === 0 ? (
            <div
              className="card"
              style={{
                position: 'absolute',
                left: 420,
                top: CENTER_Y - 76,
                width: 280,
                padding: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                borderStyle: 'dashed',
                borderColor: 'var(--border-strong)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <GitBranch
                  size={16}
                  strokeWidth={1.75}
                  style={{ color: 'var(--connection)' }}
                  aria-hidden="true"
                />
                <span className="title-sm">No AI Variants connected</span>
              </div>
              <p className="body-sm text-secondary">
                Create an isolated AI Context to stage drafts, commit checkpoints, and merge selectively into Main Brain.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onOpenNewBranch}
              >
                <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>New AI Variant</span>
              </button>
            </div>
          ) : (
            /* AI Variant Cards */
            positionedVariants.map((pv) => {
              const { branch, x, y, provider, versionLabel } = pv;
              const isSelected = selectedBranchId === branch.id;
              const conflicts = parsePendingConflicts(branch.pending_sync_conflicts);
              const isInactive =
                branch.status === 'Archived' ||
                (branch.delta_memory_count === 0 && branch.uncommitted_count === 0);
              const dimmed = showInactiveDimmed && isInactive && !isSelected;

              return (
                <button
                  key={branch.id}
                  type="button"
                  className="node-variant"
                  aria-pressed={isSelected}
                  onClick={() => onSelectBranch(branch.id)}
                  onMouseEnter={() => setHoveredBranchId(branch.id)}
                  onMouseLeave={() => setHoveredBranchId(null)}
                  style={{
                    position: 'absolute',
                    left: x - CARD_W / 2,
                    top: y - CARD_H / 2,
                    width: CARD_W,
                    minHeight: CARD_H,
                    opacity: dimmed ? 0.35 : 1,
                    borderColor: isSelected ? provider.hex : `${provider.hex}66`,
                    boxShadow: isSelected
                      ? `0 0 0 1px ${provider.hex}55, 0 0 18px ${provider.hex}22`
                      : 'none',
                  }}
                >
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 'var(--radius-default)',
                      background: `${provider.hex}1F`,
                      border: `1px solid ${provider.hex}4D`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <ProviderIcon providerKey={provider.key} size={18} color={provider.hex} />
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                      minWidth: 0,
                      flex: 1,
                    }}
                  >
                    <span className="title-sm truncate">{branch.name}</span>
                    <span className="mono-xs text-secondary tabular-nums truncate">
                      {versionLabel}
                    </span>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        marginTop: 2,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span
                        className={`status-dot ${
                          conflicts.length > 0
                            ? 'status-dot--warning'
                            : branch.status === 'Active'
                              ? 'status-dot--success'
                              : 'status-dot--muted'
                        }`}
                        style={{ width: 6, height: 6 }}
                      />
                      <span
                        className="label-sm"
                        style={{
                          color:
                            conflicts.length > 0
                              ? 'var(--warning)'
                              : branch.status === 'Active'
                                ? 'var(--success)'
                                : 'var(--on-surface-secondary)',
                        }}
                      >
                        {conflicts.length > 0
                          ? `${conflicts.length} conflict`
                          : branch.status}
                      </span>
                      {branch.delta_memory_count > 0 && (
                        <span className="mono-xs text-secondary tabular-nums">
                          +{branch.delta_memory_count}
                        </span>
                      )}
                      {branch.uncommitted_count > 0 && (
                        <span
                          className="mono-xs tabular-nums"
                          style={{ color: 'var(--connection)' }}
                        >
                          {branch.uncommitted_count} staged
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>
    );
  }

  // ============================================================================
  // VIEW 2: LINEAGE VIEW (Evolution DAG across Main & AI Variants)
  // ============================================================================
  if (viewMode === 'lineage') {
    return (
      <section
        aria-label="Checkpoint lineage graph"
        className="canvas-frame"
        style={{
          flexDirection: 'column',
          alignItems: 'stretch',
          justifyContent: 'space-between',
        }}
      >
        <div
          style={{
            padding: '10px 16px',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            background: 'var(--surface)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <GitBranch
              size={15}
              strokeWidth={1.75}
              style={{ color: 'var(--primary-glow)' }}
              aria-hidden="true"
            />
            <span className="title-sm">Evolution DAG</span>
            <span className="mono-xs text-secondary tabular-nums">
              {branches.length} lanes · {checkpoints.length} checkpoints
            </span>
          </div>
          <span className="body-sm text-secondary">
            Click any checkpoint node to inspect payload or rollback
          </span>
        </div>

        <div
          className="canvas-grid"
          style={{ flex: 1, overflow: 'auto', minHeight: 260 }}
        >
          <svg
            width={dagLayout.width}
            height={dagLayout.height}
            style={{ display: 'block' }}
            role="img"
            aria-label="Branch checkpoint lineage DAG"
          >
            {/* Branch swimlanes */}
            {branches.map((branch, idx) => {
              const y = dagLayout.padTop + idx * dagLayout.rowSpacing;
              const laneColor = branch.is_main
                ? '#8B5CF6'
                : inferProvider(branch.name, branch.role_description).hex;
              const isSelected = branch.id === selectedBranchId;

              return (
                <g
                  key={branch.id}
                  onClick={() => onSelectBranch(branch.id)}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x={0}
                    y={y - 24}
                    width={dagLayout.width}
                    height={48}
                    fill={isSelected ? 'rgba(124, 58, 237, 0.09)' : 'transparent'}
                  />
                  <line
                    x1={164}
                    y1={y}
                    x2={dagLayout.width - 24}
                    y2={y}
                    stroke="#26314D"
                    strokeWidth={1.5}
                    strokeDasharray={branch.is_main ? undefined : '4 4'}
                  />
                  <circle cx={20} cy={y} r={4.5} fill={laneColor} />
                  <text
                    x={32}
                    y={y + 4}
                    fill={isSelected ? '#F8FAFC' : '#94A3B8'}
                    fontSize={12}
                    fontFamily="var(--font-display)"
                    fontWeight={branch.is_main || isSelected ? 600 : 500}
                  >
                    {branch.name.length > 18
                      ? `${branch.name.slice(0, 17)}…`
                      : branch.name}
                  </text>
                </g>
              );
            })}

            {/* Edges */}
            {dagLayout.sortedCps.map((cp) => {
              if (!cp.parent_checkpoint_id) return null;
              const from = dagLayout.posMap.get(cp.parent_checkpoint_id);
              const to = dagLayout.posMap.get(cp.id);
              if (!from || !to) return null;
              const targetBranch = branches.find((b) => b.id === cp.branch_id);
              const color = targetBranch?.is_main
                ? '#8B5CF6'
                : targetBranch
                  ? inferProvider(targetBranch.name, targetBranch.role_description).hex
                  : '#60A5FA';
              const midX = (from.x + to.x) / 2;
              const d =
                from.y === to.y
                  ? `M ${from.x} ${from.y} L ${to.x} ${to.y}`
                  : `M ${from.x} ${from.y} C ${midX} ${from.y}, ${midX} ${to.y}, ${to.x} ${to.y}`;
              return (
                <path
                  key={`dag-edge-${cp.id}`}
                  d={d}
                  fill="none"
                  stroke={color}
                  strokeWidth={2}
                  strokeOpacity={0.78}
                />
              );
            })}

            {/* Checkpoint nodes */}
            {dagLayout.sortedCps.map((cp) => {
              const pos = dagLayout.posMap.get(cp.id);
              if (!pos) return null;
              const branch = branches.find((b) => b.id === cp.branch_id);
              const color = branch?.is_main
                ? '#8B5CF6'
                : branch
                  ? inferProvider(branch.name, branch.role_description).hex
                  : '#60A5FA';
              const isHead = branch?.head_checkpoint_id === cp.id;
              const isSelected = selectedCpId === cp.id;

              return (
                <g
                  key={cp.id}
                  onClick={() => {
                    setSelectedCpId(cp.id);
                    if (branch) onSelectBranch(branch.id);
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  {isHead && (
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={12}
                      fill="none"
                      stroke={color}
                      strokeWidth={1.5}
                      strokeOpacity={0.5}
                    />
                  )}
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={isSelected ? 7.5 : 6}
                    fill={isHead ? color : '#0B1020'}
                    stroke={isSelected ? '#FFFFFF' : color}
                    strokeWidth={2.5}
                  />
                  <text
                    x={pos.x}
                    y={pos.y - 14}
                    textAnchor="middle"
                    fill="#CBD5E1"
                    fontSize={11}
                    fontFamily="var(--font-mono)"
                  >
                    {cp.version_label}
                  </text>
                  {isHead && (
                    <text
                      x={pos.x}
                      y={pos.y + 21}
                      textAnchor="middle"
                      fill={color}
                      fontSize={9.5}
                      fontFamily="var(--font-display)"
                      fontWeight={600}
                    >
                      HEAD
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Selected Checkpoint Inline Bar */}
        {selectedCp && selectedCpBranch && (
          <div
            style={{
              padding: '12px 16px',
              borderTop: '1px solid var(--border-subtle)',
              background: 'var(--surface-card)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <GitCommit
                  size={15}
                  strokeWidth={1.75}
                  style={{ color: 'var(--connection)' }}
                  aria-hidden="true"
                />
                <span className="mono-sm tabular-nums">{selectedCp.version_label}</span>
                <span className="badge badge-primary">{selectedCpBranch.name}</span>
                <span className="mono-xs text-secondary tabular-nums">
                  {selectedCp.actor_identity} · {formatRelativeTime(selectedCp.created_at)}
                </span>
              </div>
              <div className="body-sm text-secondary">
                {selectedCp.commit_rationale}{' '}
                <span className="mono-xs text-muted tabular-nums">
                  ({selectedCp.diff_payload.length}{' '}
                  {selectedCp.diff_payload.length === 1 ? 'change' : 'changes'})
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {!selectedCpBranch.is_main && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onOpenDiff(selectedCpBranch.id)}
                >
                  <GitMerge size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>Diff &amp; Merge</span>
                </button>
              )}
              {rollbackTargets(selectedCpBranch, checkpoints).has(selectedCp.id) && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => onRollback(selectedCpBranch.id, selectedCp.id)}
                >
                  <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>Rollback to {selectedCp.version_label}</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                aria-label="Close checkpoint details"
                onClick={() => setSelectedCpId(null)}
              >
                <X size={15} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </section>
    );
  }

  // ============================================================================
  // VIEW 3: CONTEXT VIEW (Branches Table + 3-Layer Resolution Breakdown)
  // ============================================================================
  const baseMemories = memories.filter((m) => m.source_layer === 'base');
  const deltaMemories = memories.filter((m) => m.source_layer === 'delta');
  const workingMemories = memories.filter((m) => m.source_layer === 'working_context');

  return (
    <section
      aria-label="Context comparison and layer breakdown"
      className="canvas-frame"
      style={{
        flexDirection: 'column',
        alignItems: 'stretch',
        justifyContent: 'flex-start',
        padding: 16,
        gap: 16,
        overflowY: 'auto',
      }}
    >
      {/* Branch Matrix Table */}
      <div
        className="table-wrapper"
        tabIndex={0}
        role="region"
        aria-label="Connected AI contexts"
      >
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Context</th>
              <th scope="col">Base / Head</th>
              <th scope="col">Sync Mode</th>
              <th scope="col">Memories</th>
              <th scope="col">Delta / Staged</th>
              <th scope="col">Status</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            {branches.map((branch) => {
              const isSelected = branch.id === selectedBranchId;
              const provider = inferProvider(branch.name, branch.role_description);
              const headCp = checkpointMap.get(branch.head_checkpoint_id);
              const baseCp = checkpointMap.get(branch.base_checkpoint_id);
              const conflicts = parsePendingConflicts(branch.pending_sync_conflicts);

              return (
                <tr
                  key={branch.id}
                  className={isSelected ? 'data-table-row--selected' : undefined}
                  onClick={() => onSelectBranch(branch.id)}
                  style={{ cursor: 'pointer' }}
                >
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        className="status-dot"
                        style={{
                          background: branch.is_main ? '#8B5CF6' : provider.hex,
                        }}
                      />
                      <span className="title-sm">{branch.name}</span>
                    </div>
                  </td>
                  <td className="mono-xs text-secondary tabular-nums">
                    {branch.is_main
                      ? repository.current_version
                      : `${baseCp?.version_label ?? 'base'} → ${headCp?.version_label ?? 'head'}`}
                  </td>
                  <td className="body-sm text-secondary">
                    {branch.is_main ? 'Protected Root' : branch.sync_mode}
                  </td>
                  <td className="mono-sm tabular-nums">{branch.effective_memory_count}</td>
                  <td className="mono-xs tabular-nums">
                    {branch.is_main ? (
                      <span className="text-muted">—</span>
                    ) : (
                      <span style={{ display: 'inline-flex', gap: 6 }}>
                        <span className="badge badge-warning">
                          +{branch.delta_memory_count} delta
                        </span>
                        {branch.uncommitted_count > 0 && (
                          <span className="badge badge-success">
                            {branch.uncommitted_count} staged
                          </span>
                        )}
                      </span>
                    )}
                  </td>
                  <td>
                    {branch.is_main ? (
                      <span className="badge badge-success">Protected</span>
                    ) : conflicts.length > 0 ? (
                      <span className="badge badge-warning">
                        {conflicts.length} conflict
                      </span>
                    ) : (
                      <span className="badge badge-connection">{branch.status}</span>
                    )}
                  </td>
                  <td>
                    {branch.is_main ? (
                      <span className="mono-xs text-muted">Read-only</span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenDiff(branch.id);
                        }}
                      >
                        <GitMerge size={13} strokeWidth={1.75} aria-hidden="true" />
                        <span>Diff</span>
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Selected Branch 3-Layer Resolution Preview */}
      {selectedBranch && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <span className="section-heading">
              Layer Resolution — {selectedBranch.name}
            </span>
            <span className="mono-xs text-secondary tabular-nums">
              Working Context → Branch Delta → Base Snapshot
            </span>
          </div>

          <div className="metric-grid metric-grid--3">
            {/* Layer 1: Working Context */}
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="title-sm">Working Context</span>
                <span className="badge badge-success tabular-nums">
                  {workingMemories.length} staged
                </span>
              </div>
              {workingMemories.length === 0 ? (
                <p className="body-sm text-muted">
                  {selectedBranch.is_main
                    ? 'Main Brain has no working context.'
                    : 'No uncommitted drafts staged.'}
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {workingMemories.slice(0, 4).map((m) => (
                    <div key={m.topic_key} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span className="mono-xs">{m.topic_key}</span>
                      <span className="body-sm text-secondary truncate">
                        {formatContentPreview(m.content, 64)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Layer 2: Branch Delta */}
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="title-sm">Branch Delta</span>
                <span className="badge badge-warning tabular-nums">
                  {deltaMemories.length} committed
                </span>
              </div>
              {deltaMemories.length === 0 ? (
                <p className="body-sm text-muted">No committed overrides on this branch.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {deltaMemories.slice(0, 4).map((m) => (
                    <div key={m.topic_key} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span className="mono-xs">{m.topic_key}</span>
                      <span className="body-sm text-secondary truncate">
                        {formatContentPreview(m.content, 64)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Layer 3: Base Snapshot */}
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="title-sm">Base Snapshot</span>
                <span className="badge badge-primary tabular-nums">
                  {baseMemories.length} inherited
                </span>
              </div>
              {baseMemories.length === 0 ? (
                <p className="body-sm text-muted">No inherited Main Brain memories yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {baseMemories.slice(0, 4).map((m) => (
                    <div key={m.topic_key} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span className="mono-xs">{m.topic_key}</span>
                      <span className="body-sm text-secondary truncate">
                        {formatContentPreview(m.content, 64)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
