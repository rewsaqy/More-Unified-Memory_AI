import React, { useMemo } from 'react';
import { ArrowRight, Clock } from 'lucide-react';
import type { AIVariant, MemoryCheckpoint } from '../types';
import { formatRelativeTime, inferProvider } from '../utils/format';

export interface NetworkTimelineProps {
  checkpoints: MemoryCheckpoint[];
  branches: AIVariant[];
  selectedBranchId: string;
  onSelectCheckpoint?: (checkpoint: MemoryCheckpoint) => void;
  onViewHistory: () => void;
}

export const NetworkTimeline: React.FC<NetworkTimelineProps> = ({
  checkpoints,
  branches,
  selectedBranchId,
  onSelectCheckpoint,
  onViewHistory,
}) => {
  const branchMap = useMemo(() => {
    const map = new Map<string, AIVariant>();
    branches.forEach((b) => map.set(b.id, b));
    return map;
  }, [branches]);

  const timelineItems = useMemo(() => {
    const sorted = [...checkpoints].sort((a, b) =>
      a.created_at.localeCompare(b.created_at)
    );
    // Keep the most recent 10 checkpoints chronological left-to-right
    return sorted.slice(-10);
  }, [checkpoints]);

  return (
    <section aria-label="Network Timeline" className="timeline-dock">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <Clock
            size={16}
            strokeWidth={1.75}
            style={{ color: 'var(--connection)', flexShrink: 0 }}
            aria-hidden="true"
          />
          <h2 className="title-sm">Network Timeline</h2>
          <span className="mono-xs text-muted tabular-nums">
            {checkpoints.length} {checkpoints.length === 1 ? 'checkpoint' : 'checkpoints'}
          </span>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onViewHistory}
        >
          <span>View History</span>
          <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      {timelineItems.length === 0 ? (
        <div className="body-sm text-secondary" style={{ padding: '4px 0' }}>
          No checkpoints recorded yet. Commit changes in an AI Variant to populate the timeline.
        </div>
      ) : (
        <div
          style={{
            overflowX: 'auto',
            paddingBottom: 2,
          }}
        >
          <div
            style={{
              position: 'relative',
              display: 'grid',
              gridAutoFlow: 'column',
              gridAutoColumns: 'minmax(112px, 1fr)',
              alignItems: 'start',
              gap: 8,
              paddingTop: 4,
              minWidth: timelineItems.length * 116,
            }}
          >
            {timelineItems.length > 1 && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: 10,
                  left: 56,
                  right: 56,
                  height: 2,
                  background: 'rgba(96, 165, 250, 0.35)',
                  pointerEvents: 'none',
                }}
              />
            )}

            {timelineItems.map((cp) => {
              const branch = branchMap.get(cp.branch_id);
              const isMain = branch?.is_main ?? false;
              const isSelectedBranch = cp.branch_id === selectedBranchId;
              const isHead = branch?.head_checkpoint_id === cp.id;
              const provider = branch
                ? inferProvider(branch.name, branch.role_description)
                : null;
              const dotColor = isMain
                ? '#8B5CF6'
                : provider?.hex ?? '#60A5FA';

              return (
                <button
                  key={cp.id}
                  type="button"
                  onClick={() => onSelectCheckpoint?.(cp)}
                  title={`${cp.version_label} · ${branch?.name ?? 'Unknown'} · ${cp.commit_rationale} (${cp.actor_identity})`}
                  style={{
                    position: 'relative',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 4,
                    padding: '0 6px 4px',
                    border: 0,
                    background: 'transparent',
                    cursor: 'pointer',
                    textAlign: 'center',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: 'var(--radius-full)',
                      background: dotColor,
                      border: '2px solid var(--surface)',
                      boxShadow: isSelectedBranch
                        ? `0 0 0 3px ${dotColor}38`
                        : isHead
                          ? `0 0 0 2px ${dotColor}26`
                          : 'none',
                      flexShrink: 0,
                    }}
                  />
                  <span
                    className="mono-sm tabular-nums truncate"
                    style={{
                      maxWidth: 112,
                      color: isSelectedBranch
                        ? 'var(--on-surface)'
                        : 'var(--on-surface)',
                    }}
                  >
                    {cp.version_label}
                  </span>
                  <span
                    className="label-sm truncate"
                    style={{
                      maxWidth: 112,
                      color: isSelectedBranch
                        ? 'var(--connection)'
                        : 'var(--on-surface-secondary)',
                    }}
                  >
                    {branch?.name ?? 'Branch'}
                  </span>
                  <span className="mono-xs text-muted tabular-nums">
                    {formatRelativeTime(cp.created_at)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
