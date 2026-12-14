import React, { useMemo, useState } from 'react';
import {
  BookmarkCheck,
  ChevronDown,
  ChevronRight,
  GitBranch,
  GitMerge,
  History,
  Plus,
} from 'lucide-react';
import { ConfirmDialog } from '../components/Modals';
import type { MemoryCheckpoint, NavSection, RepoOverview } from '../types';
import {
  formatRelativeTime,
  formatTimestamp,
  inferProvider,
  rollbackDescription,
  rollbackTargets,
} from '../utils/format';

export interface CheckpointsViewProps {
  overview: RepoOverview;
  selectedBranchId: string;
  onSelectBranch: (branchId: string) => void;
  actorIdentity: string;
  onRollback: (branchId: string, checkpointId: string, rationale?: string) => Promise<void>;
  onOpenDiff: (branchId: string) => void;
  onNavigate: (section: NavSection) => void;
}

const kvRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
};

export const CheckpointsView: React.FC<CheckpointsViewProps> = ({
  overview,
  selectedBranchId,
  onSelectBranch,
  actorIdentity,
  onRollback,
  onOpenDiff,
  onNavigate,
}) => {
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [selectedCheckpointId, setSelectedCheckpointId] = useState<string | null>(null);
  const [expandedDiffIdx, setExpandedDiffIdx] = useState<number | null>(null);
  const [rollbackTarget, setRollbackTarget] = useState<MemoryCheckpoint | null>(null);

  const branchMap = useMemo(
    () => new Map(overview.branches.map((b) => [b.id, b])),
    [overview.branches]
  );

  const sortedCheckpoints = useMemo(
    () =>
      [...overview.checkpoints].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      ),
    [overview.checkpoints]
  );

  const visibleCheckpoints = useMemo(() => {
    if (branchFilter === 'all') return sortedCheckpoints;
    return sortedCheckpoints.filter((cp) => cp.branch_id === branchFilter);
  }, [sortedCheckpoints, branchFilter]);

  const selectedCheckpoint = useMemo(() => {
    if (selectedCheckpointId) {
      const found = visibleCheckpoints.find((cp) => cp.id === selectedCheckpointId);
      if (found) return found;
    }
    return visibleCheckpoints[0] ?? null;
  }, [visibleCheckpoints, selectedCheckpointId]);

  const selectedBranch = selectedCheckpoint
    ? branchMap.get(selectedCheckpoint.branch_id) ?? null
    : null;

  const rollbackBranch = rollbackTarget
    ? branchMap.get(rollbackTarget.branch_id) ?? null
    : null;

  const isSelectedHead = Boolean(
    selectedCheckpoint &&
      selectedBranch &&
      selectedBranch.head_checkpoint_id === selectedCheckpoint.id
  );

  const canRollback = Boolean(
    selectedCheckpoint &&
      selectedBranch &&
      rollbackTargets(selectedBranch, overview.checkpoints).has(selectedCheckpoint.id)
  );

  const parentCheckpoint = useMemo(() => {
    if (!selectedCheckpoint?.parent_checkpoint_id) return null;
    return (
      overview.checkpoints.find((c) => c.id === selectedCheckpoint.parent_checkpoint_id) ??
      null
    );
  }, [selectedCheckpoint, overview.checkpoints]);

  const getDotColor = (branchId: string): string => {
    const branch = branchMap.get(branchId);
    if (!branch || branch.is_main) return 'var(--primary-glow)';
    return inferProvider(branch.name, branch.role_description).hex;
  };

  return (
    <div className="view-shell">
      <div className="view-main">
        <div className="view-header">
          <div className="view-header-title">
            <div className="view-header-icon">
              <BookmarkCheck size={20} aria-hidden="true" />
            </div>
            <div>
              <h1 className="headline-lg">Checkpoints</h1>
              <p className="body-sm text-secondary">
                Immutable snapshots of Main Brain and AI Variant contexts for diff and rollback
              </p>
            </div>
          </div>

          <div className="view-header-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate('memories')}
            >
              <Plus size={15} aria-hidden="true" />
              <span>Stage &amp; Commit</span>
            </button>
          </div>
        </div>

        <div className="view-body">
          {/* 3 Metric Cards */}
          <section aria-label="Checkpoint metrics" className="metric-grid metric-grid--3">
            <div className="metric-card">
              <span className="label-sm text-secondary">Saved Checkpoints</span>
              <span className="metric-value">{overview.checkpoints.length}</span>
            </div>
            <div className="metric-card">
              <span className="label-sm text-secondary">Main Brain Version</span>
              <span
                className="metric-value mono"
                style={{ color: 'var(--connection)', fontSize: 20 }}
              >
                {overview.repository.current_version}
              </span>
            </div>
            <div className="metric-card">
              <span className="label-sm text-secondary">Active Branches</span>
              <span className="metric-value">{overview.branches.length}</span>
            </div>
          </section>

          {/* Branch Filter Pills */}
          <div
            role="group"
            aria-label="Filter checkpoints by branch"
            style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}
          >
            <button
              type="button"
              className={`btn btn-sm ${branchFilter === 'all' ? 'btn-primary' : 'btn-secondary'}`}
              aria-pressed={branchFilter === 'all'}
              onClick={() => setBranchFilter('all')}
            >
              All Branches ({overview.checkpoints.length})
            </button>
            {overview.branches.map((branch) => {
              const count = overview.checkpoints.filter((c) => c.branch_id === branch.id).length;
              const active = branchFilter === branch.id;
              const dotColor = branch.is_main
                ? 'var(--primary-glow)'
                : inferProvider(branch.name, branch.role_description).hex;
              return (
                <button
                  key={branch.id}
                  type="button"
                  className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                  aria-pressed={active}
                  onClick={() => {
                    setBranchFilter(branch.id);
                    if (selectedBranchId !== branch.id) {
                      onSelectBranch(branch.id);
                    }
                  }}
                >
                  <span
                    className="status-dot"
                    style={{ backgroundColor: dotColor }}
                    aria-hidden="true"
                  />
                  <span>{branch.name}</span>
                  <span className="mono-xs tabular-nums" style={{ opacity: 0.8 }}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Checkpoint Timeline List */}
          <section
            aria-label="Snapshot timeline"
            style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            {visibleCheckpoints.length === 0 ? (
              <div className="card-surface empty-state">
                <BookmarkCheck size={24} className="text-muted" aria-hidden="true" />
                <p className="body-sm text-secondary">No checkpoints recorded for this filter.</p>
              </div>
            ) : (
              visibleCheckpoints.map((cp) => {
                const branch = branchMap.get(cp.branch_id);
                const isHead = branch?.head_checkpoint_id === cp.id;
                const isSelected = selectedCheckpoint?.id === cp.id;
                const dotColor = getDotColor(cp.branch_id);
                const changeCount = Array.isArray(cp.diff_payload) ? cp.diff_payload.length : 0;

                return (
                  <button
                    key={cp.id}
                    type="button"
                    className="card-interactive"
                    style={{
                      width: '100%',
                      padding: 16,
                      textAlign: 'left',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 16,
                      background: isSelected ? 'var(--surface-card)' : 'var(--surface)',
                      borderColor: isSelected ? 'var(--primary-glow)' : 'var(--border-subtle)',
                    }}
                    onClick={() => {
                      setSelectedCheckpointId(cp.id);
                      setExpandedDiffIdx(null);
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 12,
                        minWidth: 0,
                      }}
                    >
                      <span
                        className="status-dot"
                        style={{
                          width: 10,
                          height: 10,
                          marginTop: 5,
                          backgroundColor: dotColor,
                        }}
                        aria-hidden="true"
                      />
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            flexWrap: 'wrap',
                          }}
                        >
                          <span
                            className="mono-sm tabular-nums"
                            style={{ color: 'var(--connection)' }}
                          >
                            {cp.version_label}
                          </span>
                          <span className="badge badge-muted">
                            <GitBranch size={11} aria-hidden="true" />
                            <span>{branch?.name ?? 'Unknown Branch'}</span>
                          </span>
                          {isHead && <span className="badge badge-success">Current HEAD</span>}
                          <span className="mono-xs text-secondary tabular-nums">
                            {changeCount} {changeCount === 1 ? 'change' : 'changes'}
                          </span>
                        </div>
                        <span className="body-sm text-secondary">{cp.commit_rationale}</span>
                        <span className="mono-xs text-muted">
                          {cp.actor_identity} • {cp.source_origin}
                        </span>
                      </div>
                    </div>

                    <span
                      className="mono-xs text-secondary tabular-nums"
                      style={{ flexShrink: 0 }}
                      title={formatTimestamp(cp.created_at)}
                    >
                      {formatRelativeTime(cp.created_at)}
                    </span>
                  </button>
                );
              })
            )}
          </section>
        </div>
      </div>

      {/* Right Sidebar — Snapshot Inspector */}
      <aside className="inspector-aside" aria-label="Snapshot inspector">
        {!selectedCheckpoint ? (
          <div className="inspector-body">
            <div className="empty-state">
              <p className="body-sm text-secondary">Select a checkpoint to inspect snapshot.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="inspector-header">
              <div style={kvRowStyle}>
                <span className="label-sm" style={{ color: 'var(--connection)' }}>
                  Snapshot Details
                </span>
                {isSelectedHead && <span className="badge badge-success">HEAD</span>}
              </div>
              <h2 className="headline-md mono">{selectedCheckpoint.version_label}</h2>
              <p className="mono-xs text-secondary tabular-nums">
                {selectedBranch?.name ?? 'Branch'} •{' '}
                {formatRelativeTime(selectedCheckpoint.created_at)}
              </p>
            </div>

            <div className="inspector-body">
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span className="title-sm">Provenance</span>
                <div style={kvRowStyle}>
                  <span className="body-sm text-secondary">Checkpoint ID</span>
                  <span className="mono-xs">{selectedCheckpoint.id.slice(0, 12)}</span>
                </div>
                <div style={kvRowStyle}>
                  <span className="body-sm text-secondary">Parent</span>
                  <span className="mono-xs">
                    {parentCheckpoint
                      ? parentCheckpoint.version_label
                      : selectedCheckpoint.parent_checkpoint_id
                        ? selectedCheckpoint.parent_checkpoint_id.slice(0, 12)
                        : 'Genesis'}
                  </span>
                </div>
                <div style={kvRowStyle}>
                  <span className="body-sm text-secondary">Actor</span>
                  <span className="mono-xs">{selectedCheckpoint.actor_identity}</span>
                </div>
                <div style={kvRowStyle}>
                  <span className="body-sm text-secondary">Origin</span>
                  <span className="mono-xs">{selectedCheckpoint.source_origin}</span>
                </div>
                <div style={kvRowStyle}>
                  <span className="body-sm text-secondary">Created</span>
                  <span className="mono-xs tabular-nums">
                    {formatTimestamp(selectedCheckpoint.created_at)}
                  </span>
                </div>
              </div>

              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="title-sm">Commit Rationale</span>
                <p className="body-sm text-secondary">
                  {selectedCheckpoint.commit_rationale || '—'}
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={kvRowStyle}>
                  <span className="title-sm">Diff Payload</span>
                  <span className="mono-xs text-secondary tabular-nums">
                    {selectedCheckpoint.diff_payload.length} entries
                  </span>
                </div>

                {selectedCheckpoint.diff_payload.length === 0 ? (
                  <div className="card">
                    <p className="body-sm text-secondary">
                      Genesis or metadata-only checkpoint (no topic deltas).
                    </p>
                  </div>
                ) : (
                  <div
                    className="card"
                    style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
                  >
                    {selectedCheckpoint.diff_payload.map((entry, idx) => {
                      const topic =
                        typeof entry.topic_key === 'string'
                          ? entry.topic_key
                          : `entry_${idx + 1}`;
                      const op =
                        typeof entry.operation === 'string'
                          ? entry.operation
                          : typeof entry.status === 'string'
                            ? entry.status
                            : 'Changed';
                      const open = expandedDiffIdx === idx;
                      const badgeCls =
                        op === 'Add'
                          ? 'badge-success'
                          : op === 'Delete' || op === 'Archived'
                            ? 'badge-danger'
                            : 'badge-warning';

                      return (
                        <div
                          key={`${topic}-${idx}`}
                          style={{
                            borderTop: idx > 0 ? '1px solid var(--border-subtle)' : undefined,
                          }}
                        >
                          <button
                            type="button"
                            aria-expanded={open}
                            onClick={() => setExpandedDiffIdx(open ? null : idx)}
                            style={{
                              width: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              padding: '8px 12px',
                              border: 0,
                              background: open ? 'var(--surface-elevated)' : 'transparent',
                              color: 'var(--on-surface)',
                              cursor: 'pointer',
                              textAlign: 'left',
                            }}
                          >
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                minWidth: 0,
                              }}
                            >
                              {open ? (
                                <ChevronDown size={13} className="text-secondary" aria-hidden="true" />
                              ) : (
                                <ChevronRight size={13} className="text-secondary" aria-hidden="true" />
                              )}
                              <span className="mono-xs truncate">{topic}</span>
                            </span>
                            <span className={`badge ${badgeCls}`}>{op}</span>
                          </button>
                          {open && (
                            <div
                              style={{
                                padding: '0 10px 10px',
                                background: 'var(--surface-elevated)',
                              }}
                            >
                              <pre className="code-block">
                                {JSON.stringify(entry, null, 2)}
                              </pre>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        <div className="inspector-footer">
          {selectedCheckpoint && selectedBranch && !selectedBranch.is_main && (
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => onOpenDiff(selectedBranch.id)}
            >
              <GitMerge size={15} aria-hidden="true" />
              <span>Open Diff &amp; Merge</span>
            </button>
          )}

          {selectedCheckpoint && selectedBranch && (
            <button
              type="button"
              className="btn btn-secondary btn-block"
              disabled={!canRollback}
              onClick={() => setRollbackTarget(selectedCheckpoint)}
            >
              <History size={15} aria-hidden="true" />
              <span>
                {isSelectedHead
                  ? 'Already Current HEAD'
                  : canRollback
                    ? `Rollback to ${selectedCheckpoint.version_label}`
                    : 'Not in this HEAD lineage'}
              </span>
            </button>
          )}
        </div>
      </aside>

      <ConfirmDialog
        open={Boolean(rollbackTarget)}
        title={`Rollback ${rollbackBranch?.name ?? 'Branch'}?`}
        description={
          rollbackTarget && rollbackBranch
            ? rollbackDescription(rollbackBranch, rollbackTarget.version_label, actorIdentity)
            : ''
        }
        confirmLabel="Confirm Rollback"
        danger
        requireRationale
        defaultRationale={
          rollbackTarget ? `Rollback to checkpoint ${rollbackTarget.version_label}` : ''
        }
        rationalePlaceholder="Reason for rolling back branch HEAD..."
        onClose={() => setRollbackTarget(null)}
        onConfirm={async (rationale) => {
          if (!rollbackTarget) return;
          await onRollback(rollbackTarget.branch_id, rollbackTarget.id, rationale);
        }}
      />
    </div>
  );
};
