import React, { useMemo, useState } from 'react';
import { GitBranch, GitCommit, RotateCcw } from 'lucide-react';
import type { AIVariant, MemoryCheckpoint } from '../types';

interface BranchGraphProps {
  branches: AIVariant[];
  checkpoints: MemoryCheckpoint[];
  selectedBranchId: string;
  onSelectBranch: (branchId: string) => void;
  onRollback: (branchId: string, checkpointId: string) => void;
}

const LANE_COLORS = ['#38bdf8', '#22c55e', '#f59e0b', '#a3e635', '#fb7185', '#2dd4bf'];

export const BranchGraph: React.FC<BranchGraphProps> = ({
  branches,
  checkpoints,
  selectedBranchId,
  onSelectBranch,
  onRollback,
}) => {
  const [selectedCpId, setSelectedCpId] = useState<string | null>(null);

  const layout = useMemo(() => {
    const sortedCps = [...checkpoints].sort((a, b) =>
      a.created_at.localeCompare(b.created_at)
    );
    const laneIndex = new Map<string, number>();
    branches.forEach((b, idx) => laneIndex.set(b.id, idx));

    const colSpacing = 126;
    const rowSpacing = 54;
    const padLeft = 170;
    const padTop = 36;

    const posMap = new Map<string, { x: number; y: number; lane: number }>();
    sortedCps.forEach((cp, idx) => {
      const lane = laneIndex.get(cp.branch_id) ?? 0;
      posMap.set(cp.id, {
        x: padLeft + idx * colSpacing,
        y: padTop + lane * rowSpacing,
        lane,
      });
    });

    const width = Math.max(760, padLeft + sortedCps.length * colSpacing + 80);
    const height = Math.max(210, padTop + branches.length * rowSpacing + 28);
    return { sortedCps, posMap, laneIndex, width, height, padLeft, padTop, rowSpacing };
  }, [branches, checkpoints]);

  const selectedCp = checkpoints.find((c) => c.id === selectedCpId) ?? null;
  const selectedCpBranch = selectedCp
    ? branches.find((b) => b.id === selectedCp.branch_id) ?? null
    : null;

  return (
    <div className="panel-card" style={{ padding: 0, overflow: 'hidden' }}>
      <div
        style={{
          padding: '10px 14px',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
          <GitBranch size={15} color="#38bdf8" />
          <span>Brain Branch Explorer — Evolution DAG</span>
        </div>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          Click any checkpoint node to inspect diff payload or trigger 1-click rollback
        </span>
      </div>

      <div style={{ overflowX: 'auto', background: '#0d1118' }}>
        <svg width={layout.width} height={layout.height} style={{ display: 'block' }}>
          {/* Swimlane backgrounds & labels */}
          {branches.map((branch, idx) => {
            const y = layout.padTop + idx * layout.rowSpacing;
            const color = LANE_COLORS[idx % LANE_COLORS.length];
            const isSelected = branch.id === selectedBranchId;
            return (
              <g key={branch.id} onClick={() => onSelectBranch(branch.id)} style={{ cursor: 'pointer' }}>
                <rect
                  x={0}
                  y={y - 22}
                  width={layout.width}
                  height={44}
                  fill={isSelected ? 'rgba(56, 189, 248, 0.06)' : 'transparent'}
                />
                <line
                  x1={145}
                  y1={y}
                  x2={layout.width - 20}
                  y2={y}
                  stroke="#1e293b"
                  strokeWidth={1.5}
                  strokeDasharray={branch.is_main ? undefined : '4 4'}
                />
                <circle cx={16} cy={y} r={4.5} fill={color} />
                <text
                  x={28}
                  y={y + 4}
                  fill={isSelected ? '#f8fafc' : '#94a3b8'}
                  fontSize={12}
                  fontWeight={branch.is_main || isSelected ? 600 : 500}
                >
                  {branch.name}
                </text>
              </g>
            );
          })}

          {/* Edges between checkpoints */}
          {layout.sortedCps.map((cp) => {
            if (!cp.parent_checkpoint_id) return null;
            const from = layout.posMap.get(cp.parent_checkpoint_id);
            const to = layout.posMap.get(cp.id);
            if (!from || !to) return null;
            const color = LANE_COLORS[to.lane % LANE_COLORS.length];
            const midX = (from.x + to.x) / 2;
            const d =
              from.y === to.y
                ? `M ${from.x} ${from.y} L ${to.x} ${to.y}`
                : `M ${from.x} ${from.y} C ${midX} ${from.y}, ${midX} ${to.y}, ${to.x} ${to.y}`;
            return (
              <path
                key={`edge-${cp.id}`}
                d={d}
                fill="none"
                stroke={color}
                strokeWidth={2}
                strokeOpacity={0.75}
              />
            );
          })}

          {/* Checkpoint nodes */}
          {layout.sortedCps.map((cp) => {
            const pos = layout.posMap.get(cp.id);
            if (!pos) return null;
            const color = LANE_COLORS[pos.lane % LANE_COLORS.length];
            const branch = branches.find((b) => b.id === cp.branch_id);
            const isHead = branch?.head_checkpoint_id === cp.id;
            const isSelected = selectedCpId === cp.id;

            return (
              <g
                key={cp.id}
                onClick={() => setSelectedCpId(cp.id)}
                style={{ cursor: 'pointer' }}
              >
                {isHead && (
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={11}
                    fill="none"
                    stroke={color}
                    strokeWidth={1.5}
                    strokeOpacity={0.55}
                  />
                )}
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={isSelected ? 7.5 : 6}
                  fill={isHead ? color : '#0b0e14'}
                  stroke={isSelected ? '#ffffff' : color}
                  strokeWidth={2.5}
                />
                <text
                  x={pos.x}
                  y={pos.y - 13}
                  textAnchor="middle"
                  fill="#cbd5e1"
                  fontSize={10.5}
                  fontFamily="var(--font-mono)"
                >
                  {cp.version_label}
                </text>
                {isHead && (
                  <text
                    x={pos.x}
                    y={pos.y + 19}
                    textAnchor="middle"
                    fill={color}
                    fontSize={9.5}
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

      {selectedCp && selectedCpBranch && (
        <div
          style={{
            padding: '10px 14px',
            borderTop: '1px solid var(--border-subtle)',
            background: '#131924',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <GitCommit size={14} color="#38bdf8" />
              <span className="mono" style={{ fontWeight: 600 }}>
                {selectedCp.version_label}
              </span>
              <span className="tag">{selectedCpBranch.name}</span>
              <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                by {selectedCp.actor_identity} · {new Date(selectedCp.created_at).toLocaleString()}
              </span>
            </div>
            <div style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
              {selectedCp.commit_rationale} ({selectedCp.diff_payload.length} changes)
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {selectedCpBranch.head_checkpoint_id !== selectedCp.id && (
              <button
                onClick={() => onRollback(selectedCpBranch.id, selectedCp.id)}
                title="1-Click Instant Rollback (preserves immutable history)"
              >
                <RotateCcw size={13} />
                Rollback to {selectedCp.version_label}
              </button>
            )}
            <button onClick={() => setSelectedCpId(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
};
