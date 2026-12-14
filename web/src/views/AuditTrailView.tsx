import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  RefreshCw,
  ScrollText,
  Search,
  Shield,
} from 'lucide-react';
import { api } from '../api';
import type { AuditLogEntry, RepoOverview } from '../types';
import { formatRelativeTime, formatTimestamp } from '../utils/format';

export interface AuditTrailViewProps {
  overview: RepoOverview;
  selectedBranchId: string;
  onError: (err: unknown) => void;
}

type AuditCategory = 'all' | 'merges' | 'checkpoints' | 'staging' | 'locks' | 'sync';

const AUDIT_CATEGORIES: Array<{ id: AuditCategory; label: string }> = [
  { id: 'all', label: 'All Events' },
  { id: 'merges', label: 'Merges' },
  { id: 'checkpoints', label: 'Checkpoints' },
  { id: 'staging', label: 'Staging' },
  { id: 'locks', label: 'Locks' },
  { id: 'sync', label: 'Sync' },
];

function classifyAction(actionType: string): AuditCategory {
  const upper = actionType.toUpperCase();
  if (upper.includes('MERGE')) return 'merges';
  if (upper.includes('LOCK')) return 'locks';
  if (upper.includes('SYNC')) return 'sync';
  if (upper.includes('STAGE') || upper.includes('UNSTAGE')) return 'staging';
  return 'checkpoints';
}

function actionBadgeClass(actionType: string): string {
  const upper = actionType.toUpperCase();
  if (upper.includes('MERGE')) return 'badge-primary';
  if (upper.includes('CHECKPOINT') || upper.includes('INIT_MAIN')) return 'badge-success';
  if (upper.includes('ROLLBACK') || upper.includes('LOCK')) return 'badge-warning';
  if (upper.includes('STAGE') || upper.includes('SYNC') || upper.includes('VARIANT')) {
    return 'badge-connection';
  }
  return 'badge-muted';
}

function formatActionLabel(actionType: string): string {
  return actionType
    .split('_')
    .map((part) => (part.length > 0 ? part[0] + part.slice(1).toLowerCase() : part))
    .join(' ');
}

const kvRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
};

const rowButtonStyle: React.CSSProperties = {
  background: 'none',
  border: 0,
  padding: 0,
  color: 'inherit',
  cursor: 'pointer',
  textAlign: 'left',
};

export const AuditTrailView: React.FC<AuditTrailViewProps> = ({
  overview,
  selectedBranchId,
  onError,
}) => {
  const branchSelectId = useId();
  const searchInputId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [entries, setEntries] = useState<AuditLogEntry[]>(overview.audit_logs);
  const [loading, setLoading] = useState(false);
  const [filterBranchId, setFilterBranchId] = useState<string>('');
  const [category, setCategory] = useState<AuditCategory>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    overview.audit_logs[0]?.id ?? null
  );
  const [payloadExpanded, setPayloadExpanded] = useState(true);

  const branchNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of overview.branches) {
      map.set(b.id, b.name);
    }
    return map;
  }, [overview.branches]);

  const fetchAudit = useCallback(
    async (branchIdParam: string) => {
      setLoading(true);
      try {
        const res = await api.getAudit(
          overview.repository.id,
          branchIdParam || undefined
        );
        setEntries(res.audit_logs);
        setSelectedId((prev) =>
          prev && res.audit_logs.some((e) => e.id === prev)
            ? prev
            : res.audit_logs[0]?.id ?? null
        );
      } catch (err) {
        onError(err);
      } finally {
        setLoading(false);
      }
    },
    [overview.repository.id, onError]
  );

  useEffect(() => {
    void fetchAudit(filterBranchId);
  }, [fetchAudit, filterBranchId, overview.audit_logs[0]?.id]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (category !== 'all' && classifyAction(entry.action_type) !== category) {
        return false;
      }
      if (!q) return true;
      const branchLabel = (branchNameMap.get(entry.branch_id) ?? '').toLowerCase();
      const payloadText = entry.diff_payload
        ? JSON.stringify(entry.diff_payload).toLowerCase()
        : '';
      return (
        entry.action_type.toLowerCase().includes(q) ||
        entry.actor_identity.toLowerCase().includes(q) ||
        entry.source_origin.toLowerCase().includes(q) ||
        entry.rationale.toLowerCase().includes(q) ||
        branchLabel.includes(q) ||
        payloadText.includes(q)
      );
    });
  }, [entries, category, query, branchNameMap]);

  const selectedEntry = useMemo(
    () =>
      filteredEntries.find((e) => e.id === selectedId) ?? filteredEntries[0] ?? null,
    [filteredEntries, selectedId]
  );

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx = idx;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % AUDIT_CATEGORIES.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + AUDIT_CATEGORIES.length) % AUDIT_CATEGORIES.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = AUDIT_CATEGORIES.length - 1;
    } else {
      return;
    }
    e.preventDefault();
    setCategory(AUDIT_CATEGORIES[nextIdx].id);
    tabRefs.current[nextIdx]?.focus();
  };

  const handleExportJson = () => {
    const exportPayload = {
      repository: {
        id: overview.repository.id,
        name: overview.repository.name,
        version: overview.repository.current_version,
      },
      exported_at: new Date().toISOString(),
      filter: {
        branch_id: filterBranchId || 'all',
        category,
        query: query.trim() || null,
      },
      count: filteredEntries.length,
      audit_logs: filteredEntries,
    };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeRepo = overview.repository.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const stamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `mum-audit-${safeRepo || 'repo'}-${stamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const selectedHasPayload =
    selectedEntry?.diff_payload && Object.keys(selectedEntry.diff_payload).length > 0;

  return (
    <div className="view-shell">
      <div className="view-main">
        <div className="view-header">
          <div className="view-header-title">
            <div className="view-header-icon">
              <ScrollText size={20} aria-hidden="true" />
            </div>
            <div>
              <h1 className="headline-lg">Audit Trail</h1>
              <p className="body-sm text-secondary">
                Immutable forensic log of merges, checkpoints, staging, locks, and sync events
              </p>
            </div>
          </div>

          <div className="view-header-actions">
            {selectedBranchId && filterBranchId !== selectedBranchId && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setFilterBranchId(selectedBranchId)}
              >
                Filter to Selected Branch
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              disabled={loading}
              onClick={() => void fetchAudit(filterBranchId)}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>{loading ? 'Loading...' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        <div className="view-body">
          {/* Filters Toolbar */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div className="tablist" role="tablist" aria-label="Filter audit events">
              {AUDIT_CATEGORIES.map((cat, idx) => {
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    ref={(el) => {
                      tabRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`audit-tab-${cat.id}`}
                    className="tab"
                    aria-selected={active}
                    tabIndex={active ? 0 : -1}
                    onClick={() => setCategory(cat.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <label htmlFor={branchSelectId} className="visually-hidden">
                Filter by branch
              </label>
              <select
                id={branchSelectId}
                className="select"
                style={{ width: 'auto', minWidth: 160 }}
                value={filterBranchId}
                onChange={(e) => setFilterBranchId(e.target.value)}
              >
                <option value="">All Branches</option>
                {overview.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>

              <div className="search-box" style={{ maxWidth: 260, height: 36 }}>
                <Search size={14} className="text-secondary" aria-hidden="true" />
                <label htmlFor={searchInputId} className="visually-hidden">
                  Search audit trail
                </label>
                <input
                  id={searchInputId}
                  type="search"
                  placeholder="Filter action, actor, rationale..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div style={kvRowStyle}>
            <span className="mono-xs text-secondary tabular-nums">
              Showing {filteredEntries.length} of {entries.length} immutable records
            </span>
            <span className="badge badge-muted">
              <Shield size={11} aria-hidden="true" />
              <span>Append-Only Forensic Log</span>
            </span>
          </div>

          {/* Audit Table */}
          <div
            className="table-wrapper"
            tabIndex={0}
            role="region"
            aria-label="Audit trail records"
            style={{ flex: 1, minHeight: 240 }}
          >
            {filteredEntries.length === 0 ? (
              <div className="empty-state">
                <ScrollText size={24} className="text-muted" aria-hidden="true" />
                <p className="body-sm text-secondary">
                  {loading
                    ? 'Loading audit records...'
                    : 'No audit events match the active filters.'}
                </p>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Event</th>
                    <th scope="col">Actor &amp; Origin</th>
                    <th scope="col">Branch</th>
                    <th scope="col">Rationale</th>
                    <th scope="col" style={{ textAlign: 'right' }}>
                      Time
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEntries.map((entry) => {
                    const isSelected = selectedEntry?.id === entry.id;
                    const branchName = branchNameMap.get(entry.branch_id) ?? 'Repository';
                    return (
                      <tr
                        key={entry.id}
                        className={isSelected ? 'data-table-row--selected' : undefined}
                        style={{ cursor: 'pointer' }}
                        onClick={() => setSelectedId(entry.id)}
                      >
                        <td>
                          <button
                            type="button"
                            style={rowButtonStyle}
                            onClick={() => setSelectedId(entry.id)}
                          >
                            <span className={`badge mono ${actionBadgeClass(entry.action_type)}`}>
                              {entry.action_type}
                            </span>
                          </button>
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                            <span className="title-sm">{entry.actor_identity}</span>
                            <span className="mono-xs text-secondary">{entry.source_origin}</span>
                          </div>
                        </td>
                        <td>
                          <span className="mono-xs text-secondary">{branchName}</span>
                        </td>
                        <td>
                          <span className="body-sm text-secondary">{entry.rationale}</span>
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <span
                            className="mono-xs text-secondary tabular-nums"
                            title={formatTimestamp(entry.created_at)}
                          >
                            {formatRelativeTime(entry.created_at)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Right Sidebar — Event Inspector */}
      <aside className="inspector-aside" aria-label="Audit event inspector">
        {!selectedEntry ? (
          <div className="inspector-body">
            <div className="empty-state">
              <p className="body-sm text-secondary">Select an audit event to inspect details.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="inspector-header">
              <div style={kvRowStyle}>
                <span className="label-sm" style={{ color: 'var(--connection)' }}>
                  Event Details
                </span>
                <span className={`badge mono ${actionBadgeClass(selectedEntry.action_type)}`}>
                  {classifyAction(selectedEntry.action_type)}
                </span>
              </div>
              <h2 className="headline-md">
                {formatActionLabel(selectedEntry.action_type)}
              </h2>
              <p className="mono-xs text-secondary tabular-nums">
                {selectedEntry.id.slice(0, 12)} • {formatRelativeTime(selectedEntry.created_at)}
              </p>
            </div>

            <div className="inspector-body">
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span className="title-sm">Forensic Metadata</span>
                <div style={kvRowStyle}>
                  <span className="body-sm text-secondary">Action</span>
                  <span className="mono-xs">{selectedEntry.action_type}</span>
                </div>
                <div style={kvRowStyle}>
                  <span className="body-sm text-secondary">Actor</span>
                  <span className="mono-xs">{selectedEntry.actor_identity}</span>
                </div>
                <div style={kvRowStyle}>
                  <span className="body-sm text-secondary">Source</span>
                  <span className="mono-xs">{selectedEntry.source_origin}</span>
                </div>
                <div style={kvRowStyle}>
                  <span className="body-sm text-secondary">Branch</span>
                  <span className="mono-xs">
                    {branchNameMap.get(selectedEntry.branch_id) ??
                      selectedEntry.branch_id.slice(0, 8)}
                  </span>
                </div>
                {selectedEntry.checkpoint_id && (
                  <div style={kvRowStyle}>
                    <span className="body-sm text-secondary">Checkpoint</span>
                    <span className="mono-xs">{selectedEntry.checkpoint_id.slice(0, 12)}</span>
                  </div>
                )}
                <div style={kvRowStyle}>
                  <span className="body-sm text-secondary">Timestamp</span>
                  <span className="mono-xs tabular-nums">
                    {formatTimestamp(selectedEntry.created_at)}
                  </span>
                </div>
              </div>

              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="title-sm">Rationale</span>
                <p className="body-sm text-secondary">{selectedEntry.rationale || '—'}</p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ width: '100%', justifyContent: 'space-between', padding: '4px 6px' }}
                  aria-expanded={payloadExpanded}
                  onClick={() => setPayloadExpanded((v) => !v)}
                >
                  <span className="title-sm">Diff Payload JSON</span>
                  {payloadExpanded ? (
                    <ChevronDown size={14} aria-hidden="true" />
                  ) : (
                    <ChevronRight size={14} aria-hidden="true" />
                  )}
                </button>
                {payloadExpanded && (
                  <pre className="code-block">
                    {selectedHasPayload
                      ? JSON.stringify(selectedEntry.diff_payload, null, 2)
                      : '{}'}
                  </pre>
                )}
              </div>
            </div>
          </>
        )}

        <div className="inspector-footer">
          <button
            type="button"
            className="btn btn-secondary btn-block"
            disabled={filteredEntries.length === 0}
            onClick={handleExportJson}
          >
            <Download size={15} aria-hidden="true" />
            <span>Export Audit Log (JSON)</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
