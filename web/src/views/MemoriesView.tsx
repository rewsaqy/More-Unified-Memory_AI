import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Clock,
  Database,
  Edit3,
  GitBranch,
  GitMerge,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { api } from '../api';
import { ConfirmDialog } from '../components/Modals';
import type {
  AIWorkingContextChange,
  EffectiveMemory,
  MemoryEditLock,
  MemorySearchHit,
  RepoOverview,
  WorkingOperation,
} from '../types';
import {
  estimateBytes,
  formatBytes,
  formatContent,
  formatContentPreview,
  formatLockRemaining,
  formatRelativeTime,
  formatTimestamp,
  inferProvider,
} from '../utils/format';

export interface MemoriesViewProps {
  overview: RepoOverview;
  selectedBranchId: string;
  onSelectBranch: (branchId: string) => void;
  memories: EffectiveMemory[];
  workingChanges: AIWorkingContextChange[];
  globalSearchQuery: string;
  onGlobalSearchChange: (q: string) => void;
  actorIdentity: string;
  onRefresh: () => Promise<void>;
  onOpenDiff: (branchId: string) => void;
  onOpenNewBranch: () => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown) => void;
}

type LayerFilter = 'all' | 'base' | 'delta' | 'working_context';
type InspectorTab = 'detail' | 'working';

const LAYER_TABS: Array<{ id: LayerFilter; label: string }> = [
  { id: 'all', label: 'All Layers' },
  { id: 'base', label: 'Base' },
  { id: 'delta', label: 'Delta' },
  { id: 'working_context', label: 'Working Context' },
];

const kvRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
};

const inspectorPanelStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  flex: 1,
  minHeight: 0,
  overflow: 'hidden',
};

export const MemoriesView: React.FC<MemoriesViewProps> = ({
  overview,
  selectedBranchId,
  onSelectBranch,
  memories,
  workingChanges,
  globalSearchQuery,
  onGlobalSearchChange,
  actorIdentity,
  onRefresh,
  onOpenDiff,
  onOpenNewBranch,
  onNotify,
  onError,
}) => {
  const searchInputId = useId();
  const archivedCheckboxId = useId();
  const stageTopicId = useId();
  const stageOpId = useId();
  const stageContentId = useId();
  const stageRationaleId = useId();
  const commitRationaleId = useId();

  const layerTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const inspectorTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [layerFilter, setLayerFilter] = useState<LayerFilter>('all');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [archivedMemories, setArchivedMemories] = useState<EffectiveMemory[] | null>(null);

  const [searchHits, setSearchHits] = useState<MemorySearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);

  const [selectedTopicKey, setSelectedTopicKey] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('detail');

  // Live 1s clock for lock TTL countdowns
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Working Context staging form
  const [stageTopic, setStageTopic] = useState('');
  const [stageOp, setStageOp] = useState<WorkingOperation>('Add');
  const [stageContent, setStageContent] = useState('');
  const [stageRationale, setStageRationale] = useState('');
  const [staging, setStaging] = useState(false);

  // Selective commit state
  const [selectedCommitTopics, setSelectedCommitTopics] = useState<Set<string>>(new Set());
  const [commitRationale, setCommitRationale] = useState('');
  const [committing, setCommitting] = useState(false);

  // Lock operation state
  const [lockBusyTopic, setLockBusyTopic] = useState<string | null>(null);
  const [forceReleaseTarget, setForceReleaseTarget] = useState<MemoryEditLock | null>(null);

  const selectedBranch = useMemo(
    () => overview.branches.find((b) => b.id === selectedBranchId) ?? null,
    [overview.branches, selectedBranchId]
  );

  const firstVariant = useMemo(
    () => overview.branches.find((b) => !b.is_main) ?? null,
    [overview.branches]
  );

  const lockByTopic = useMemo(() => {
    const map = new Map<string, MemoryEditLock>();
    for (const lock of overview.locks) {
      map.set(lock.topic_key, lock);
    }
    return map;
  }, [overview.locks]);

  const branchNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of overview.branches) {
      map.set(b.id, b.name);
    }
    return map;
  }, [overview.branches]);

  // 1-second timer only while there are active locks
  useEffect(() => {
    if (overview.locks.length === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [overview.locks.length]);

  // Sync selectedCommitTopics when workingChanges change (default: all checked)
  useEffect(() => {
    setSelectedCommitTopics(new Set(workingChanges.map((wc) => wc.topic_key)));
  }, [workingChanges]);

  // Fetch archived memories when Include Archived toggle is active
  useEffect(() => {
    if (!includeArchived || !selectedBranchId) {
      setArchivedMemories(null);
      return;
    }
    let cancelled = false;
    api
      .getMemories(selectedBranchId, {
        includeUncommitted: true,
        includeArchived: true,
      })
      .then((res) => {
        if (!cancelled) setArchivedMemories(res.memories);
      })
      .catch((err) => {
        if (!cancelled) onError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [includeArchived, selectedBranchId, memories, onError]);

  // Debounced live FTS5 search via api.searchMemories
  useEffect(() => {
    const q = globalSearchQuery.trim();
    if (!q || !selectedBranchId) {
      setSearchHits(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      api
        .searchMemories(selectedBranchId, q, {
          limit: 50,
          includeUncommitted: true,
          includeArchived,
        })
        .then((res) => {
          if (!cancelled) {
            setSearchHits(res.results);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            onError(err);
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [globalSearchQuery, selectedBranchId, includeArchived, memories, onError]);

  const activeBaseList = includeArchived && archivedMemories ? archivedMemories : memories;

  const hitByTopic = useMemo(() => {
    const map = new Map<string, MemorySearchHit>();
    if (searchHits) {
      for (const hit of searchHits) {
        map.set(hit.memory.topic_key, hit);
      }
    }
    return map;
  }, [searchHits]);

  const rawRows: EffectiveMemory[] = useMemo(() => {
    if (globalSearchQuery.trim() && searchHits !== null) {
      return searchHits.map((h) => h.memory);
    }
    return activeBaseList;
  }, [globalSearchQuery, searchHits, activeBaseList]);

  const filteredRows = useMemo(() => {
    if (layerFilter === 'all') return rawRows;
    return rawRows.filter((m) => m.source_layer === layerFilter);
  }, [rawRows, layerFilter]);

  const selectedMemory = useMemo(() => {
    if (selectedTopicKey) {
      const found = filteredRows.find((m) => m.topic_key === selectedTopicKey);
      if (found) return found;
    }
    return filteredRows[0] ?? null;
  }, [filteredRows, selectedTopicKey]);

  const metrics = useMemo(() => {
    const baseCount = activeBaseList.filter((m) => m.source_layer === 'base').length;
    const deltaCount = activeBaseList.filter((m) => m.source_layer === 'delta').length;
    const stagedCount = workingChanges.length;
    return {
      total: activeBaseList.length,
      baseCount,
      deltaCount,
      stagedCount,
      locksCount: overview.locks.length,
    };
  }, [activeBaseList, workingChanges.length, overview.locks.length]);

  const handleLayerTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % LAYER_TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + LAYER_TABS.length) % LAYER_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = LAYER_TABS.length - 1;
    else return;
    e.preventDefault();
    setLayerFilter(LAYER_TABS[next].id);
    layerTabRefs.current[next]?.focus();
  };

  const handleInspectorTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    const tabs: InspectorTab[] = ['detail', 'working'];
    let next = idx;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      next = idx === 0 ? 1 : 0;
    } else if (e.key === 'Home') {
      next = 0;
    } else if (e.key === 'End') {
      next = 1;
    } else {
      return;
    }
    e.preventDefault();
    setInspectorTab(tabs[next]);
    inspectorTabRefs.current[next]?.focus();
  };

  const loadIntoWorkingContext = (mem: EffectiveMemory, op: WorkingOperation) => {
    setStageTopic(mem.topic_key);
    setStageOp(op);
    setStageContent(op === 'Delete' ? '' : formatContent(mem.content));
    setStageRationale(
      op === 'Delete' ? `Archive ${mem.topic_key}` : `Update ${mem.topic_key}`
    );
    setInspectorTab('working');
  };

  const handleStageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranch || selectedBranch.is_main || !stageTopic.trim() || staging) return;
    setStaging(true);
    try {
      let parsedContent: unknown = stageContent;
      if (stageOp !== 'Delete') {
        const trimmed = stageContent.trim();
        if (
          (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
          (trimmed.startsWith('[') && trimmed.endsWith(']'))
        ) {
          try {
            parsedContent = JSON.parse(trimmed);
          } catch {
            parsedContent = stageContent;
          }
        }
      }

      const res = await api.stageChange(selectedBranch.id, {
        topicKey: stageTopic.trim(),
        operation: stageOp,
        proposedContent: stageOp === 'Delete' ? undefined : parsedContent,
        actorIdentity,
        rationale: stageRationale.trim() || `${stageOp} ${stageTopic.trim()}`,
      });

      setStageTopic('');
      setStageContent('');
      setStageRationale('');
      await onRefresh();

      const warnSuffix =
        res.change.warnings && res.change.warnings.length > 0
          ? ` (Warning: ${res.change.warnings.join('; ')})`
          : '';
      onNotify(
        `Staged ${stageOp === 'Delete' ? 'Archive' : stageOp} for '${res.change.topic_key}'.${warnSuffix}`
      );
    } catch (err) {
      onError(err);
    } finally {
      setStaging(false);
    }
  };

  const handleUnstage = async (topicKey: string) => {
    if (!selectedBranch || selectedBranch.is_main) return;
    try {
      await api.unstageChange(selectedBranch.id, topicKey, {
        actorIdentity,
        rationale: `Unstaged ${topicKey} from Web UI`,
      });
      await onRefresh();
      onNotify(`Unstaged '${topicKey}' from Working Context.`);
    } catch (err) {
      onError(err);
    }
  };

  const handleCommitCheckpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranch || selectedBranch.is_main || committing) return;
    const topicsToCommit = workingChanges
      .map((wc) => wc.topic_key)
      .filter((k) => selectedCommitTopics.has(k));
    if (topicsToCommit.length === 0) return;

    setCommitting(true);
    try {
      const isSubset = topicsToCommit.length < workingChanges.length;
      const res = await api.commitCheckpoint(selectedBranch.id, {
        actorIdentity,
        commitRationale: commitRationale.trim() || 'Memory Checkpoint',
        sourceOrigin: 'web-ui',
        topicKeys: isSubset ? topicsToCommit : undefined,
      });
      setCommitRationale('');
      await onRefresh();
      const warnSuffix =
        res.warnings && res.warnings.length > 0
          ? ` (Warning: ${res.warnings.join('; ')})`
          : '';
      onNotify(
        `Committed checkpoint ${res.checkpoint.version_label} (${res.committedUnits.length} units).${warnSuffix}`
      );
    } catch (err) {
      onError(err);
    } finally {
      setCommitting(false);
    }
  };

  const handleAcquireLock = async (topicKey: string) => {
    if (!selectedBranch || selectedBranch.is_main || lockBusyTopic) return;
    setLockBusyTopic(topicKey);
    try {
      await api.acquireLock(overview.repository.id, {
        branchId: selectedBranch.id,
        topicKey,
        actorIdentity,
        reason: `Locked via Web UI on ${selectedBranch.name}`,
      });
      await onRefresh();
      onNotify(`Acquired 30m Memory Edit Lock on '${topicKey}'.`);
    } catch (err) {
      onError(err);
    } finally {
      setLockBusyTopic(null);
    }
  };

  const handleRenewLock = async (topicKey: string) => {
    if (!selectedBranch || selectedBranch.is_main || lockBusyTopic) return;
    setLockBusyTopic(topicKey);
    try {
      await api.renewLock(overview.repository.id, topicKey, {
        branchId: selectedBranch.id,
        actorIdentity,
      });
      await onRefresh();
      onNotify(`Renewed Memory Edit Lock on '${topicKey}' (+30m).`);
    } catch (err) {
      onError(err);
    } finally {
      setLockBusyTopic(null);
    }
  };

  const handleReleaseLock = async (lock: MemoryEditLock, force: boolean) => {
    if (lockBusyTopic) return;
    setLockBusyTopic(lock.topic_key);
    try {
      await api.releaseLock(overview.repository.id, lock.topic_key, {
        branchId: selectedBranch?.id ?? lock.locked_by_branch_id,
        actorIdentity,
        force,
        reason: force
          ? `Force released by ${actorIdentity}`
          : `Released by ${actorIdentity}`,
      });
      await onRefresh();
      onNotify(
        `${force ? 'Force-released' : 'Released'} Memory Edit Lock on '${lock.topic_key}'.`
      );
    } catch (err) {
      onError(err);
    } finally {
      setLockBusyTopic(null);
    }
  };

  const selectedLock = selectedMemory
    ? lockByTopic.get(selectedMemory.topic_key) ?? null
    : null;
  const selectedLockTtl = selectedLock
    ? formatLockRemaining(selectedLock.expires_at, nowMs)
    : null;
  const selectedLockOwnedByBranch = Boolean(
    selectedLock && selectedBranch && selectedLock.locked_by_branch_id === selectedBranch.id
  );
  const selectedBytes = selectedMemory ? estimateBytes(selectedMemory.content) : 0;

  return (
    <div className="view-shell">
      <div className="view-main">
        <div className="view-header">
          <div className="view-header-title">
            <div className="view-header-icon">
              <Database size={20} aria-hidden="true" />
            </div>
            <div>
              <h1 className="headline-lg">Memories</h1>
              <p className="body-sm text-secondary">
                Inspect inherited rules, run FTS5 search, manage edit locks, and stage Working Context changes
              </p>
            </div>
          </div>

          <div className="view-header-actions">
            {selectedBranch && !selectedBranch.is_main && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onOpenDiff(selectedBranch.id)}
              >
                <GitMerge size={15} aria-hidden="true" />
                <span>Diff &amp; Merge</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setStageTopic('');
                setStageOp('Add');
                setStageContent('');
                setStageRationale('');
                setInspectorTab('working');
              }}
            >
              <Plus size={15} aria-hidden="true" />
              <span>Stage Memory</span>
            </button>
          </div>
        </div>

        <div className="view-body">
          {/* 4 Glanceable Metric Cards */}
          <section aria-label="Memory metrics" className="metric-grid">
            <div className="metric-card">
              <span className="label-sm text-secondary">Effective Memories</span>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <span className="metric-value">{metrics.total}</span>
                <span className="mono-xs text-secondary truncate">
                  {selectedBranch?.name ?? 'Branch'}
                </span>
              </div>
            </div>
            <div className="metric-card">
              <span className="label-sm text-secondary">Base Layer (Main)</span>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <span className="metric-value">{metrics.baseCount}</span>
                <span className="mono-xs" style={{ color: 'var(--connection)' }}>
                  Protected
                </span>
              </div>
            </div>
            <div className="metric-card">
              <span className="label-sm text-secondary">Variant Deltas</span>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <span className="metric-value">{metrics.deltaCount}</span>
                <span className="mono-xs tabular-nums" style={{ color: 'var(--success)' }}>
                  +{metrics.stagedCount} staged
                </span>
              </div>
            </div>
            <div className="metric-card">
              <span className="label-sm text-secondary">Memory Edit Locks</span>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <span className="metric-value">{metrics.locksCount}</span>
                <span className="mono-xs" style={{ color: 'var(--warning)' }}>
                  30m TTL
                </span>
              </div>
            </div>
          </section>

          {/* Branch Selector Pills */}
          <div
            role="group"
            aria-label="Select branch context"
            style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}
          >
            {overview.branches.map((branch) => {
              const active = branch.id === selectedBranchId;
              const dotColor = branch.is_main
                ? 'var(--primary-glow)'
                : inferProvider(branch.name, branch.role_description).hex;
              return (
                <button
                  key={branch.id}
                  type="button"
                  className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                  aria-pressed={active}
                  onClick={() => onSelectBranch(branch.id)}
                >
                  <span
                    className="status-dot"
                    style={{ backgroundColor: dotColor }}
                    aria-hidden="true"
                  />
                  <span>{branch.name}</span>
                  {branch.is_main ? (
                    <span className="mono-xs" style={{ opacity: 0.85 }}>
                      Protected
                    </span>
                  ) : branch.uncommitted_count > 0 ? (
                    <span
                      className="mono-xs tabular-nums"
                      style={{ color: active ? '#DCFCE7' : 'var(--success)' }}
                    >
                      {branch.uncommitted_count} staged
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Search, Layer Filter & Archived Toggle */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div className="search-box" style={{ flex: '1 1 240px', maxWidth: 380, height: 36 }}>
              <Search size={15} className="text-secondary" aria-hidden="true" />
              <label htmlFor={searchInputId} className="visually-hidden">
                Full-text search memories
              </label>
              <input
                id={searchInputId}
                type="search"
                placeholder="FTS5 search topic_key or content..."
                value={globalSearchQuery}
                onChange={(e) => onGlobalSearchChange(e.target.value)}
              />
              {globalSearchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => onGlobalSearchChange('')}
                  style={{
                    background: 'none',
                    border: 0,
                    padding: 2,
                    color: 'var(--on-surface-secondary)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                  }}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="tablist" role="tablist" aria-label="Filter by memory layer">
              {LAYER_TABS.map((tab, idx) => {
                const active = layerFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      layerTabRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`mem-layer-tab-${tab.id}`}
                    className="tab"
                    aria-selected={active}
                    tabIndex={active ? 0 : -1}
                    onClick={() => setLayerFilter(tab.id)}
                    onKeyDown={(e) => handleLayerTabKeyDown(e, idx)}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <label htmlFor={archivedCheckboxId} className="checkbox-row">
              <input
                id={archivedCheckboxId}
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
              />
              <span className="label-sm">Include Archived</span>
            </label>
          </div>

          {/* Read Order + Count Strip */}
          <div style={{ ...kvRowStyle, flexWrap: 'wrap' }}>
            <span className="mono-xs" style={{ color: 'var(--connection)' }}>
              Read order: Working Context -&gt; Delta -&gt; Base
            </span>
            <span className="mono-xs text-secondary tabular-nums">
              {searching
                ? 'Searching FTS5 index...'
                : globalSearchQuery.trim()
                  ? `${filteredRows.length} FTS5 ${filteredRows.length === 1 ? 'match' : 'matches'} for "${globalSearchQuery.trim()}"`
                  : `Showing ${filteredRows.length} of ${activeBaseList.length} memories`}
            </span>
          </div>

          {/* Memories Data Table */}
          <div
            className="table-wrapper"
            tabIndex={0}
            role="region"
            aria-label="Memories table"
            style={{ flex: 1, minHeight: 240 }}
          >
            {filteredRows.length === 0 ? (
              <div className="empty-state">
                <Database size={24} className="text-muted" aria-hidden="true" />
                <p className="body-sm text-secondary" style={{ maxWidth: 440 }}>
                  {globalSearchQuery.trim()
                    ? `No FTS5 matches found for "${globalSearchQuery.trim()}".`
                    : selectedBranch?.is_main
                      ? 'Main Brain has no memories in this layer yet. Create an AI Variant, stage memories, commit a checkpoint, and selectively merge to populate Main Brain.'
                      : 'No memories in this layer. Stage a new memory in Working Context to get started.'}
                </p>
              </div>
            ) : (
              <table className="data-table" style={{ tableLayout: 'fixed', width: '100%' }}>
                <colgroup>
                  <col style={{ width: '43%' }} />
                  <col style={{ width: '16%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '17%' }} />
                  <col style={{ width: '12%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">Memory</th>
                    <th scope="col">Layer</th>
                    <th scope="col">Status</th>
                    <th scope="col">Lock &amp; TTL</th>
                    <th scope="col" style={{ textAlign: 'right' }}>
                      Updated
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((mem) => {
                    const isSelected = selectedMemory?.topic_key === mem.topic_key;
                    const lock = lockByTopic.get(mem.topic_key);
                    const ttl = lock ? formatLockRemaining(lock.expires_at, nowMs) : null;
                    const hit = hitByTopic.get(mem.topic_key);

                    const layerBadgeClass =
                      mem.source_layer === 'working_context'
                        ? 'badge-success'
                        : mem.source_layer === 'delta'
                          ? 'badge-warning'
                          : 'badge-primary';
                    const layerLabel =
                      mem.source_layer === 'working_context'
                        ? `Staged (${mem.working_operation === 'Delete' ? 'Archive' : mem.working_operation ?? 'Draft'})`
                        : mem.source_layer === 'delta'
                          ? 'Delta'
                          : 'Base';

                    const statusBadgeClass =
                      mem.status === 'Archived'
                        ? 'badge-muted'
                        : mem.status === 'Modified'
                          ? 'badge-warning'
                          : 'badge-success';

                    return (
                      <tr
                        key={`${mem.topic_key}-${mem.version_id}`}
                        className={isSelected ? 'data-table-row--selected' : undefined}
                        style={{ cursor: 'pointer' }}
                        onClick={() => {
                          setSelectedTopicKey(mem.topic_key);
                          setInspectorTab('detail');
                        }}
                      >
                        <td style={{ minWidth: 0 }}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTopicKey(mem.topic_key);
                              setInspectorTab('detail');
                            }}
                            style={{
                              background: 'none',
                              border: 0,
                              padding: 0,
                              color: 'inherit',
                              cursor: 'pointer',
                              textAlign: 'left',
                              width: '100%',
                              minWidth: 0,
                              maxWidth: '100%',
                              overflow: 'hidden',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 4,
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                flexWrap: 'wrap',
                                minWidth: 0,
                              }}
                            >
                              <span
                                className="mono-sm"
                                style={{
                                  color: 'var(--on-surface)',
                                  overflowWrap: 'anywhere',
                                }}
                              >
                                {mem.topic_key}
                              </span>
                              {hit && hit.matched_terms.length > 0 && (
                                <span className="badge badge-connection mono">
                                  FTS5: {hit.matched_terms.slice(0, 3).join(', ')}
                                </span>
                              )}
                            </div>
                            <span
                              className="body-sm text-secondary"
                              style={{
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                                overflowWrap: 'anywhere',
                                wordBreak: 'break-word',
                              }}
                            >
                              {formatContentPreview(mem.content, 110)}
                            </span>
                            <span className="mono-xs text-muted truncate">
                              {mem.actor_identity}
                            </span>
                          </button>
                        </td>
                        <td>
                          <span className={`badge ${layerBadgeClass}`}>{layerLabel}</span>
                        </td>
                        <td>
                          <span className={`badge ${statusBadgeClass}`}>{mem.status}</span>
                        </td>
                        <td style={{ minWidth: 0 }}>
                          {lock && ttl ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                              <span
                                className="mono-xs tabular-nums"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  color: ttl.expired
                                    ? 'var(--on-surface-muted)'
                                    : ttl.urgent
                                      ? 'var(--warning)'
                                      : 'var(--success)',
                                }}
                              >
                                <Lock size={12} aria-hidden="true" />
                                <span>{ttl.label}</span>
                              </span>
                              <span className="mono-xs text-muted truncate">
                                {branchNameById.get(lock.locked_by_branch_id) ??
                                  lock.locked_by_actor}
                              </span>
                            </div>
                          ) : (
                            <span
                              className="label-sm text-muted"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            >
                              <Unlock size={12} aria-hidden="true" />
                              <span>Unlocked</span>
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <span
                            className="mono-xs text-secondary tabular-nums"
                            title={formatTimestamp(mem.created_at)}
                          >
                            {formatRelativeTime(mem.created_at)}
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

      {/* Right Sidebar — Memory Inspector & AI Working Context */}
      <aside className="inspector-aside" aria-label="Memory inspector and working context">
        <div className="inspector-header">
          <div className="tablist tablist--full" role="tablist" aria-label="Inspector mode">
            <button
              ref={(el) => {
                inspectorTabRefs.current[0] = el;
              }}
              type="button"
              role="tab"
              id="mem-insp-tab-detail"
              className="tab"
              aria-selected={inspectorTab === 'detail'}
              tabIndex={inspectorTab === 'detail' ? 0 : -1}
              onClick={() => setInspectorTab('detail')}
              onKeyDown={(e) => handleInspectorTabKeyDown(e, 0)}
            >
              Memory
            </button>
            <button
              ref={(el) => {
                inspectorTabRefs.current[1] = el;
              }}
              type="button"
              role="tab"
              id="mem-insp-tab-working"
              className="tab"
              aria-selected={inspectorTab === 'working'}
              tabIndex={inspectorTab === 'working' ? 0 : -1}
              onClick={() => setInspectorTab('working')}
              onKeyDown={(e) => handleInspectorTabKeyDown(e, 1)}
            >
              <span>Working Context</span>
              {workingChanges.length > 0 && (
                <span className="badge badge-success mono tabular-nums">
                  {workingChanges.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* TAB 1: Selected Memory Detail & Lock Controls */}
        {inspectorTab === 'detail' && (
          <div
            role="tabpanel"
            aria-labelledby="mem-insp-tab-detail"
            style={inspectorPanelStyle}
          >
            <div className="inspector-body">
              {!selectedMemory ? (
                <div className="empty-state">
                  <p className="body-sm text-secondary">
                    Select a memory row to inspect payload, provenance, and lock status.
                  </p>
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={kvRowStyle}>
                      <span className="label-sm" style={{ color: 'var(--connection)' }}>
                        Memory Inspector
                      </span>
                      {selectedLock && selectedLockTtl ? (
                        <span
                          className={`badge mono tabular-nums ${
                            selectedLockTtl.urgent ? 'badge-warning' : 'badge-success'
                          }`}
                        >
                          <Lock size={11} aria-hidden="true" />
                          <span>{selectedLockTtl.label}</span>
                        </span>
                      ) : (
                        <span className="badge badge-muted">Unlocked</span>
                      )}
                    </div>
                    <h2 className="headline-md mono truncate">{selectedMemory.topic_key}</h2>
                    <p className="mono-xs text-secondary tabular-nums">
                      {selectedBranch?.name ?? 'Branch'} • {selectedMemory.source_layer} •{' '}
                      {formatRelativeTime(selectedMemory.created_at)}
                    </p>
                  </div>

                  {/* Memory Value with <untrusted_memory_data> boundary */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={kvRowStyle}>
                      <span className="title-sm">Memory Value</span>
                      <span className="mono-xs text-secondary tabular-nums">
                        {formatBytes(selectedBytes)} / 64 KB max
                      </span>
                    </div>

                    <div className="untrusted-frame">
                      <div className="untrusted-tag">
                        <span>&lt;untrusted_memory_data&gt;</span>
                      </div>
                      <pre
                        className="code-block"
                        style={{ border: 0, borderRadius: 0, maxHeight: 220 }}
                      >
                        {formatContent(selectedMemory.content)}
                      </pre>
                      <div className="untrusted-tag untrusted-tag--closing">
                        <span>&lt;/untrusted_memory_data&gt;</span>
                      </div>
                    </div>

                    <div className="card" style={{ ...kvRowStyle, padding: '8px 12px' }}>
                      <span className="label-sm text-secondary">Secret Scrubbing</span>
                      <span className="mono-xs" style={{ color: 'var(--success)' }}>
                        [REDACTED] Active
                      </span>
                    </div>
                  </div>

                  {/* Provenance Metadata */}
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span className="title-sm">Provenance</span>
                    <div style={kvRowStyle}>
                      <span className="body-sm text-secondary">Status</span>
                      <span className="mono-xs">{selectedMemory.status}</span>
                    </div>
                    <div style={kvRowStyle}>
                      <span className="body-sm text-secondary">Actor</span>
                      <span className="mono-xs">{selectedMemory.actor_identity}</span>
                    </div>
                    <div style={kvRowStyle}>
                      <span className="body-sm text-secondary">Updated</span>
                      <span className="mono-xs tabular-nums">
                        {formatTimestamp(selectedMemory.created_at)}
                      </span>
                    </div>
                  </div>

                  {/* Memory Edit Lock Controls */}
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={kvRowStyle}>
                      <span className="title-sm">Memory Edit Lock</span>
                      <Clock size={14} className="text-secondary" aria-hidden="true" />
                    </div>

                    {selectedBranch?.is_main ? (
                      <p className="body-sm text-secondary">
                        Main Brain is read-only. Switch to an AI Variant to acquire or renew
                        cooperative edit locks.
                      </p>
                    ) : !selectedLock ? (
                      <>
                        <p className="body-sm text-secondary">
                          No active edit lock on this topic. Acquire a 30-minute lock before
                          coordinating edits across variants.
                        </p>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm btn-block"
                          disabled={lockBusyTopic === selectedMemory.topic_key}
                          onClick={() => void handleAcquireLock(selectedMemory.topic_key)}
                        >
                          <Lock size={13} aria-hidden="true" />
                          <span>Acquire Lock (30m)</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <div style={kvRowStyle}>
                          <span className="body-sm text-secondary">Holder</span>
                          <span className="mono-xs">
                            {branchNameById.get(selectedLock.locked_by_branch_id) ??
                              selectedLock.locked_by_actor}
                          </span>
                        </div>
                        <div style={kvRowStyle}>
                          <span className="body-sm text-secondary">TTL Remaining</span>
                          <span
                            className="mono-xs tabular-nums"
                            style={{
                              color: selectedLockTtl?.urgent
                                ? 'var(--warning)'
                                : 'var(--success)',
                            }}
                          >
                            {selectedLockTtl?.label ?? '—'}
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          {selectedLockOwnedByBranch && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ flex: 1 }}
                              disabled={lockBusyTopic === selectedLock.topic_key}
                              onClick={() => void handleRenewLock(selectedLock.topic_key)}
                            >
                              <RefreshCw size={12} aria-hidden="true" />
                              <span>Renew</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className={`btn btn-sm ${
                              selectedLockOwnedByBranch ? 'btn-secondary' : 'btn-danger'
                            }`}
                            style={{ flex: 1 }}
                            disabled={lockBusyTopic === selectedLock.topic_key}
                            onClick={() => {
                              if (selectedLockOwnedByBranch) {
                                void handleReleaseLock(selectedLock, false);
                              } else {
                                setForceReleaseTarget(selectedLock);
                              }
                            }}
                          >
                            <Unlock size={12} aria-hidden="true" />
                            <span>
                              {selectedLockOwnedByBranch ? 'Release' : 'Force Release'}
                            </span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Detail Inspector Footer Actions */}
            <div className="inspector-footer">
              {selectedBranch?.is_main ? (
                <>
                  <div className="banner banner-info">
                    <Shield size={14} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                    <span>
                      Main Brain is protected (Zero Direct Write). Edit inside an AI Variant.
                    </span>
                  </div>
                  {firstVariant ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-block"
                      onClick={() => onSelectBranch(firstVariant.id)}
                    >
                      <GitBranch size={14} aria-hidden="true" />
                      <span>Switch to {firstVariant.name}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-block"
                      onClick={onOpenNewBranch}
                    >
                      <Plus size={14} aria-hidden="true" />
                      <span>Create AI Variant</span>
                    </button>
                  )}
                </>
              ) : selectedMemory ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-block"
                    onClick={() => loadIntoWorkingContext(selectedMemory, 'Update')}
                  >
                    <Edit3 size={14} aria-hidden="true" />
                    <span>Edit in Working Context</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-block"
                    onClick={() => loadIntoWorkingContext(selectedMemory, 'Delete')}
                  >
                    <Archive size={14} aria-hidden="true" />
                    <span>Archive (Soft-Delete)</span>
                  </button>
                </>
              ) : null}
            </div>
          </div>
        )}

        {/* TAB 2: AI Working Context Staging & Commit Panel */}
        {inspectorTab === 'working' && (
          <div
            role="tabpanel"
            aria-labelledby="mem-insp-tab-working"
            style={inspectorPanelStyle}
          >
            <div className="inspector-body">
              {!selectedBranch || selectedBranch.is_main ? (
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Shield size={18} style={{ color: 'var(--connection)' }} aria-hidden="true" />
                    <h2 className="title-sm">Zero Direct Write Protection</h2>
                  </div>
                  <p className="body-sm text-secondary">
                    Direct writes to <strong>Main Brain</strong> are forbidden by design. Stage
                    and commit changes on an isolated AI Variant, then promote approved topics
                    through Selective Merge.
                  </p>
                  {firstVariant && (
                    <button
                      type="button"
                      className="btn btn-primary btn-block"
                      onClick={() => onSelectBranch(firstVariant.id)}
                    >
                      <GitBranch size={14} aria-hidden="true" />
                      <span>Switch to {firstVariant.name}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-block"
                    onClick={onOpenNewBranch}
                  >
                    <Plus size={14} aria-hidden="true" />
                    <span>Create AI Variant</span>
                  </button>
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span className="label-sm" style={{ color: 'var(--connection)' }}>
                      AI Working Context
                    </span>
                    <h2 className="headline-md">{selectedBranch.name}</h2>
                    <p className="body-sm text-secondary">
                      Stage draft Add, Update, or Archive mutations before committing a checkpoint.
                    </p>
                  </div>

                  {/* Stage Mutation Form */}
                  <form
                    className="card"
                    onSubmit={handleStageSubmit}
                    style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                  >
                    <span className="title-sm">Stage Mutation</span>

                    <div className="field">
                      <label htmlFor={stageTopicId} className="field-label">
                        Topic Key
                      </label>
                      <input
                        id={stageTopicId}
                        className="input mono"
                        type="text"
                        placeholder="e.g. api_error_envelope"
                        value={stageTopic}
                        onChange={(e) => setStageTopic(e.target.value)}
                        required
                      />
                    </div>

                    <div className="field">
                      <label htmlFor={stageOpId} className="field-label">
                        Operation
                      </label>
                      <select
                        id={stageOpId}
                        className="select"
                        value={stageOp}
                        onChange={(e) => setStageOp(e.target.value as WorkingOperation)}
                      >
                        <option value="Add">Add</option>
                        <option value="Update">Update</option>
                        <option value="Delete">Archive (Soft-Delete)</option>
                      </select>
                    </div>

                    {stageOp !== 'Delete' && (
                      <div className="field">
                        <label htmlFor={stageContentId} className="field-label">
                          Content (JSON or plain text)
                        </label>
                        <textarea
                          id={stageContentId}
                          className="textarea mono"
                          rows={4}
                          placeholder='{"rule": "Use strict error envelopes"} or plain text...'
                          value={stageContent}
                          onChange={(e) => setStageContent(e.target.value)}
                          required
                        />
                      </div>
                    )}

                    <div className="field">
                      <label htmlFor={stageRationaleId} className="field-label">
                        Rationale
                      </label>
                      <input
                        id={stageRationaleId}
                        className="input"
                        type="text"
                        placeholder="Why is this memory changing?"
                        value={stageRationale}
                        onChange={(e) => setStageRationale(e.target.value)}
                      />
                    </div>

                    <button
                      type="submit"
                      className="btn btn-primary btn-block"
                      disabled={
                        staging ||
                        !stageTopic.trim() ||
                        (stageOp !== 'Delete' && !stageContent.trim())
                      }
                    >
                      <Plus size={14} aria-hidden="true" />
                      <span>{staging ? 'Staging...' : 'Stage in Working Context'}</span>
                    </button>
                  </form>

                  {/* Staged Changes + Selective Checkpoint Commit */}
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={kvRowStyle}>
                      <span className="title-sm">
                        Staged Changes ({workingChanges.length})
                      </span>
                      {workingChanges.length > 0 && (
                        <span className="mono-xs text-secondary tabular-nums">
                          {selectedCommitTopics.size} selected
                        </span>
                      )}
                    </div>

                    {workingChanges.length === 0 ? (
                      <p className="body-sm text-secondary">Working Context is clean.</p>
                    ) : (
                      <>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {workingChanges.map((wc) => {
                            const checked = selectedCommitTopics.has(wc.topic_key);
                            return (
                              <div
                                key={wc.id}
                                style={{
                                  background: 'var(--surface-canvas)',
                                  border: '1px solid var(--border-subtle)',
                                  borderRadius: 'var(--radius-default)',
                                  padding: 8,
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 4,
                                }}
                              >
                                <div style={kvRowStyle}>
                                  <label className="checkbox-row" style={{ minWidth: 0, flex: 1 }}>
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) => {
                                        setSelectedCommitTopics((prev) => {
                                          const next = new Set(prev);
                                          if (e.target.checked) next.add(wc.topic_key);
                                          else next.delete(wc.topic_key);
                                          return next;
                                        });
                                      }}
                                    />
                                    <span
                                      className="mono-xs truncate"
                                      style={{ color: 'var(--on-surface)' }}
                                    >
                                      {wc.topic_key}
                                    </span>
                                  </label>

                                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                                    <span className="badge badge-success">
                                      {wc.operation === 'Delete' ? 'Archive' : wc.operation}
                                    </span>
                                    <button
                                      type="button"
                                      className="btn btn-icon btn-secondary"
                                      style={{ width: 26, height: 26 }}
                                      aria-label={`Unstage ${wc.topic_key}`}
                                      onClick={() => void handleUnstage(wc.topic_key)}
                                    >
                                      <Trash2 size={12} aria-hidden="true" />
                                    </button>
                                  </div>
                                </div>
                                <span className="body-sm text-secondary">{wc.rationale}</span>
                              </div>
                            );
                          })}
                        </div>

                        <form
                          onSubmit={handleCommitCheckpoint}
                          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                        >
                          <div className="field">
                            <label htmlFor={commitRationaleId} className="field-label">
                              Checkpoint Rationale
                            </label>
                            <input
                              id={commitRationaleId}
                              className="input"
                              type="text"
                              placeholder="Summarize this Memory Checkpoint..."
                              value={commitRationale}
                              onChange={(e) => setCommitRationale(e.target.value)}
                              required
                            />
                          </div>
                          <button
                            type="submit"
                            className="btn btn-success btn-block"
                            disabled={
                              committing ||
                              selectedCommitTopics.size === 0 ||
                              !commitRationale.trim()
                            }
                          >
                            <span>
                              {committing
                                ? 'Committing...'
                                : selectedCommitTopics.size === workingChanges.length
                                  ? `Commit Checkpoint (${workingChanges.length})`
                                  : `Commit Selected (${selectedCommitTopics.size}/${workingChanges.length})`}
                            </span>
                          </button>
                        </form>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>

            {selectedBranch && !selectedBranch.is_main && (
              <div className="inspector-footer">
                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  onClick={() => onOpenDiff(selectedBranch.id)}
                >
                  <GitMerge size={15} aria-hidden="true" />
                  <span>Open Brain Diff &amp; Merge</span>
                </button>
              </div>
            )}
          </div>
        )}
      </aside>

      <ConfirmDialog
        open={Boolean(forceReleaseTarget)}
        title="Force Release Memory Lock?"
        description={
          forceReleaseTarget
            ? `Release the active edit lock on '${forceReleaseTarget.topic_key}' currently held by ${branchNameById.get(forceReleaseTarget.locked_by_branch_id) ?? forceReleaseTarget.locked_by_actor}. This action is recorded in the Audit Trail.`
            : ''
        }
        confirmLabel="Force Release Lock"
        danger
        onClose={() => setForceReleaseTarget(null)}
        onConfirm={async () => {
          if (!forceReleaseTarget) return;
          await handleReleaseLock(forceReleaseTarget, true);
        }}
      />
    </div>
  );
};
