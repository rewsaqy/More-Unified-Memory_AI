import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  Cpu,
  Database,
  GitBranch,
  GitMerge,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type {
  AIVariant,
  AIWorkingContextChange,
  AuditLogEntry,
  EffectiveMemory,
  MainBrain,
  MemoryEditLock,
  NavSection,
  ProviderKey,
  SyncMode,
  WorkingOperation,
} from '../types';
import {
  formatContentPreview,
  formatLockRemaining,
  formatRelativeTime,
  inferProvider,
  parsePendingConflicts,
} from '../utils/format';

export interface ContextInspectorProps {
  repository: MainBrain;
  branches: AIVariant[];
  selectedBranch: AIVariant | null;
  memories: EffectiveMemory[];
  workingChanges: AIWorkingContextChange[];
  locks: MemoryEditLock[];
  auditLogs: AuditLogEntry[];
  onSelectBranch: (branchId: string) => void;
  onOpenNewBranch: () => void;
  onOpenDiff: (branchId: string) => void;
  onSyncBranch: (branchId: string, forceAdvanceOnConflict?: boolean) => Promise<void>;
  onChangeSyncMode: (branchId: string, mode: SyncMode) => Promise<void>;
  onStageQuickMemory: (
    branchId: string,
    payload: {
      topicKey: string;
      operation: WorkingOperation;
      proposedContent?: unknown;
      rationale: string;
    }
  ) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

type InspectorTab = 'overview' | 'memories' | 'policies';
const INSPECTOR_TABS: Array<{ id: InspectorTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'memories', label: 'Memories' },
  { id: 'policies', label: 'Policies' },
];

function ProviderNodeIcon({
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

export const ContextInspector: React.FC<ContextInspectorProps> = ({
  repository,
  branches,
  selectedBranch,
  memories,
  workingChanges,
  locks,
  auditLogs,
  onSelectBranch,
  onOpenNewBranch,
  onOpenDiff,
  onSyncBranch,
  onChangeSyncMode,
  onStageQuickMemory,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<InspectorTab>('overview');
  const [memoryFilter, setMemoryFilter] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [updatingSyncMode, setUpdatingSyncMode] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Quick Stage form state (non-main branches only)
  const [stageOpen, setStageOpen] = useState(false);
  const [stageTopic, setStageTopic] = useState('');
  const [stageOp, setStageOp] = useState<WorkingOperation>('Add');
  const [stageContent, setStageContent] = useState('');
  const [stageRationale, setStageRationale] = useState('');
  const [staging, setStaging] = useState(false);

  const tabRefs = useRef<Record<InspectorTab, HTMLButtonElement | null>>({
    overview: null,
    memories: null,
    policies: null,
  });

  // Live lock TTL ticker when Policies tab is visible and locks exist
  useEffect(() => {
    if (activeTab !== 'policies' || locks.length === 0) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeTab, locks.length]);

  const activeNode = selectedBranch ?? branches.find((b) => b.is_main) ?? branches[0] ?? null;
  const isMain = activeNode?.is_main ?? true;
  const provider = activeNode && !isMain
    ? inferProvider(activeNode.name, activeNode.role_description)
    : null;

  const variants = useMemo(() => branches.filter((b) => !b.is_main), [branches]);
  const conflicts = useMemo(
    () => (activeNode ? parsePendingConflicts(activeNode.pending_sync_conflicts) : []),
    [activeNode]
  );

  const filteredMemories = useMemo(() => {
    const q = memoryFilter.trim().toLowerCase();
    if (!q) return memories;
    return memories.filter(
      (m) =>
        m.topic_key.toLowerCase().includes(q) ||
        formatContentPreview(m.content, 200).toLowerCase().includes(q)
    );
  }, [memories, memoryFilter]);

  const recentActivity = useMemo(() => {
    if (!activeNode) return auditLogs.slice(0, 4);
    if (!isMain) {
      const branchLogs = auditLogs.filter((l) => l.branch_id === activeNode.id);
      if (branchLogs.length > 0) return branchLogs.slice(0, 4);
    }
    return auditLogs.slice(0, 4);
  }, [auditLogs, activeNode, isMain]);

  const visibleLocks = useMemo(() => {
    if (!activeNode || isMain) return locks;
    const owned = locks.filter((l) => l.locked_by_branch_id === activeNode.id);
    return owned.length > 0 ? owned : locks;
  }, [locks, activeNode, isMain]);

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % INSPECTOR_TABS.length;
    else if (e.key === 'ArrowLeft')
      nextIdx = (idx - 1 + INSPECTOR_TABS.length) % INSPECTOR_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = INSPECTOR_TABS.length - 1;
    else return;

    e.preventDefault();
    const nextTab = INSPECTOR_TABS[nextIdx].id;
    setActiveTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  };

  const handleSync = async (forceAdvance = false) => {
    if (!activeNode || activeNode.is_main || syncing) return;
    setSyncing(true);
    try {
      await onSyncBranch(activeNode.id, forceAdvance);
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncModeSelect = async (mode: SyncMode) => {
    if (!activeNode || activeNode.is_main || updatingSyncMode) return;
    setUpdatingSyncMode(true);
    try {
      await onChangeSyncMode(activeNode.id, mode);
    } finally {
      setUpdatingSyncMode(false);
    }
  };

  const handleQuickStageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeNode || activeNode.is_main || !stageTopic.trim() || staging) return;

    let parsedContent: unknown = stageContent;
    if (stageOp !== 'Delete') {
      try {
        parsedContent = JSON.parse(stageContent);
      } catch {
        parsedContent = stageContent;
      }
    }

    setStaging(true);
    try {
      await onStageQuickMemory(activeNode.id, {
        topicKey: stageTopic.trim(),
        operation: stageOp,
        proposedContent: stageOp === 'Delete' ? undefined : parsedContent,
        rationale: stageRationale.trim() || `${stageOp} ${stageTopic.trim()}`,
      });
      setStageTopic('');
      setStageContent('');
      setStageRationale('');
      setStageOpen(false);
    } finally {
      setStaging(false);
    }
  };

  const branchNameById = useMemo(() => {
    const map = new Map<string, string>();
    branches.forEach((b) => map.set(b.id, b.name));
    return map;
  }, [branches]);

  return (
    <aside className="inspector-aside" aria-label="Context Inspector">
      {/* Header */}
      <div className="inspector-header">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 'var(--radius-default)',
                background: isMain
                  ? 'rgba(124, 58, 237, 0.16)'
                  : `${provider?.hex ?? '#60A5FA'}1F`,
                border: `1px solid ${
                  isMain
                    ? 'rgba(139, 92, 246, 0.35)'
                    : `${provider?.hex ?? '#60A5FA'}4D`
                }`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {isMain ? (
                <BrainCircuit
                  size={18}
                  strokeWidth={1.75}
                  style={{ color: 'var(--primary-glow)' }}
                  aria-hidden="true"
                />
              ) : (
                <ProviderNodeIcon
                  providerKey={provider?.key ?? 'default'}
                  size={17}
                  color={provider?.hex ?? '#60A5FA'}
                />
              )}
            </div>
            <h2 className="headline-md truncate">
              {activeNode?.name ?? 'Main Brain'}
            </h2>
          </div>

          {isMain ? (
            <span className="badge badge-success" role="status">
              <ShieldCheck size={12} strokeWidth={1.75} aria-hidden="true" />
              <span>Protected</span>
            </span>
          ) : conflicts.length > 0 ? (
            <span className="badge badge-warning" role="status">
              <AlertTriangle size={12} strokeWidth={1.75} aria-hidden="true" />
              <span>{conflicts.length} Conflict</span>
            </span>
          ) : (
            <span className="badge badge-connection" role="status">
              <span>{activeNode?.status ?? 'Active'}</span>
            </span>
          )}
        </div>

        <p className="mono-xs text-secondary tabular-nums">
          {isMain
            ? `${repository.current_version} · ${activeNode?.effective_memory_count ?? memories.length} memories · ${variants.length} ${variants.length === 1 ? 'variant' : 'variants'}`
            : `${activeNode?.sync_mode} · ${activeNode?.effective_memory_count ?? memories.length} mem · +${activeNode?.delta_memory_count ?? 0} delta${
                (activeNode?.uncommitted_count ?? 0) > 0
                  ? ` · ${activeNode?.uncommitted_count} staged`
                  : ''
              }`}
        </p>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="inspector-body">
        {/* ARIA Tablist */}
        <div
          role="tablist"
          aria-label="Inspector sections"
          className="tablist tablist--full"
        >
          {INSPECTOR_TABS.map((tab, idx) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                id={`insp-tab-${tab.id}`}
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                className="tab"
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* OVERVIEW PANEL */}
        {activeTab === 'overview' && (
          <div
            role="tabpanel"
            aria-labelledby="insp-tab-overview"
            className="tabpanel"
          >
            {/* Core / Variant Info Card */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span className="section-heading">
                {isMain ? 'Core Information' : 'Context Summary'}
              </span>
              <article
                className="card"
                style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                  {isMain ? (
                    <ShieldCheck
                      size={18}
                      strokeWidth={1.75}
                      style={{ color: 'var(--success)', flexShrink: 0, marginTop: 2 }}
                      aria-hidden="true"
                    />
                  ) : (
                    <GitBranch
                      size={18}
                      strokeWidth={1.75}
                      style={{ color: provider?.hex ?? 'var(--connection)', flexShrink: 0, marginTop: 2 }}
                      aria-hidden="true"
                    />
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                    <h3 className="title-sm">
                      {isMain ? repository.name : activeNode?.name}
                    </h3>
                    <p className="body-sm text-secondary">
                      {isMain
                        ? repository.description ||
                          'Protected root repository. Project identity, rules, and boundaries for all AI contexts.'
                        : activeNode?.role_description ||
                          'Isolated AI Variant inheriting base snapshots from Main Brain.'}
                    </p>
                  </div>
                </div>

                {isMain ? (
                  <div className="banner banner-info" style={{ padding: '8px 10px' }}>
                    <span>
                      Direct writes to Main Brain are blocked. Select or create an AI Variant to stage drafts, commit checkpoints, and selectively merge.
                    </span>
                  </div>
                ) : (
                  activeNode && (
                    <>
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(3, 1fr)',
                          gap: 6,
                        }}
                      >
                        <div
                          style={{
                            padding: '6px 8px',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--surface-canvas)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          <div className="label-sm text-muted">Effective</div>
                          <div className="mono-sm tabular-nums">
                            {activeNode.effective_memory_count}
                          </div>
                        </div>
                        <div
                          style={{
                            padding: '6px 8px',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--surface-canvas)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          <div className="label-sm text-muted">Delta</div>
                          <div className="mono-sm tabular-nums">
                            +{activeNode.delta_memory_count}
                          </div>
                        </div>
                        <div
                          style={{
                            padding: '6px 8px',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--surface-canvas)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          <div className="label-sm text-muted">Staged</div>
                          <div className="mono-sm tabular-nums">
                            {activeNode.uncommitted_count}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm btn-block"
                          onClick={() => onOpenDiff(activeNode.id)}
                        >
                          <GitMerge size={14} strokeWidth={1.75} aria-hidden="true" />
                          <span>Open Diff &amp; Merge</span>
                        </button>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={syncing}
                            onClick={() => handleSync(false)}
                          >
                            <RefreshCw size={13} strokeWidth={1.75} aria-hidden="true" />
                            <span>{syncing ? 'Syncing...' : 'Sync Main'}</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onNavigate('memories')}
                          >
                            <Database size={13} strokeWidth={1.75} aria-hidden="true" />
                            <span>Memories</span>
                          </button>
                        </div>
                      </div>
                    </>
                  )
                )}
              </article>
            </div>

            {/* Quick Stage Memory (STRICTLY NON-MAIN BRANCHES ONLY) */}
            {activeNode && !isMain && (
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setStageOpen((v) => !v)}
                  aria-expanded={stageOpen}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    border: 0,
                    padding: 0,
                    background: 'transparent',
                    color: 'var(--on-surface)',
                    cursor: 'pointer',
                  }}
                >
                  <span className="title-sm">Quick Stage to Working Context</span>
                  {stageOpen ? (
                    <ChevronUp size={15} strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={15} strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>

                {stageOpen && (
                  <form
                    onSubmit={handleQuickStageSubmit}
                    style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                  >
                    <div className="field">
                      <label htmlFor="insp-stage-topic" className="field-label">
                        Topic Key
                      </label>
                      <input
                        id="insp-stage-topic"
                        className="input mono-sm"
                        placeholder="e.g. api_conventions"
                        value={stageTopic}
                        onChange={(e) => setStageTopic(e.target.value)}
                        required
                      />
                    </div>

                    <div className="field">
                      <label htmlFor="insp-stage-op" className="field-label">
                        Operation
                      </label>
                      <select
                        id="insp-stage-op"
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
                        <label htmlFor="insp-stage-content" className="field-label">
                          Content (JSON or text)
                        </label>
                        <textarea
                          id="insp-stage-content"
                          className="textarea mono-sm"
                          rows={3}
                          placeholder='{"rule": "Use strict mode"}'
                          value={stageContent}
                          onChange={(e) => setStageContent(e.target.value)}
                          required
                        />
                      </div>
                    )}

                    <div className="field">
                      <label htmlFor="insp-stage-rationale" className="field-label">
                        Rationale
                      </label>
                      <input
                        id="insp-stage-rationale"
                        className="input"
                        placeholder="Why this draft is needed..."
                        value={stageRationale}
                        onChange={(e) => setStageRationale(e.target.value)}
                      />
                    </div>

                    <button
                      type="submit"
                      className="btn btn-primary btn-sm btn-block"
                      disabled={staging || !stageTopic.trim()}
                    >
                      <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
                      <span>{staging ? 'Staging...' : 'Stage Draft'}</span>
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Connected Contexts */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="section-heading">
                <span>Connected Contexts</span>
                <span className="mono-xs tabular-nums" style={{ color: 'var(--connection)' }}>
                  {variants.length} {variants.length === 1 ? 'variant' : 'variants'}
                </span>
              </div>

              <div
                className="card"
                style={{
                  padding: 0,
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {branches.map((branch, index) => {
                  const selected = branch.id === activeNode?.id;
                  const bProvider = inferProvider(branch.name, branch.role_description);
                  const dotColor = branch.is_main ? '#8B5CF6' : bProvider.hex;
                  const bConflicts = parsePendingConflicts(branch.pending_sync_conflicts);

                  return (
                    <button
                      key={branch.id}
                      type="button"
                      onClick={() => onSelectBranch(branch.id)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '9px 12px',
                        border: 0,
                        borderTop:
                          index === 0 ? 'none' : '1px solid var(--border-subtle)',
                        background: selected
                          ? 'rgba(124, 58, 237, 0.14)'
                          : 'transparent',
                        color: 'var(--on-surface)',
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          minWidth: 0,
                        }}
                      >
                        <span
                          className="status-dot"
                          style={{ background: dotColor }}
                        />
                        <span className="title-sm truncate">{branch.name}</span>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          flexShrink: 0,
                        }}
                      >
                        <span className="mono-xs text-secondary tabular-nums">
                          {branch.is_main
                            ? repository.current_version
                            : `+${branch.delta_memory_count}`}
                        </span>
                        <span
                          className="label-sm"
                          style={{
                            color: branch.is_main
                              ? 'var(--success)'
                              : bConflicts.length > 0
                                ? 'var(--warning)'
                                : 'var(--connection)',
                          }}
                        >
                          {branch.is_main
                            ? 'Protected'
                            : bConflicts.length > 0
                              ? 'Conflict'
                              : branch.status}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Recent Activity */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="section-heading">
                <span>Recent Activity</span>
                <button
                  type="button"
                  onClick={() => onNavigate('audit')}
                  style={{
                    border: 0,
                    padding: 0,
                    background: 'transparent',
                    color: 'var(--connection)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    cursor: 'pointer',
                    textTransform: 'none',
                    letterSpacing: 0,
                  }}
                >
                  <span className="label-sm">See all</span>
                  <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>

              {recentActivity.length === 0 ? (
                <p className="body-sm text-muted">No recent audit events recorded.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {recentActivity.map((log) => {
                    const dotClass = log.action_type.includes('MERGE')
                      ? 'status-dot--primary'
                      : log.action_type.includes('LOCK')
                        ? 'status-dot--warning'
                        : log.action_type.includes('ROLLBACK')
                          ? 'status-dot--danger'
                          : 'status-dot--connection';
                    return (
                      <div
                        key={log.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            minWidth: 0,
                          }}
                        >
                          <span className={`status-dot ${dotClass}`} />
                          <span
                            className="body-sm truncate"
                            title={`${log.action_type}: ${log.rationale}`}
                          >
                            {log.rationale || log.action_type}
                          </span>
                        </div>
                        <span className="mono-xs text-secondary tabular-nums" style={{ flexShrink: 0 }}>
                          {formatRelativeTime(log.created_at)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* MEMORIES PANEL */}
        {activeTab === 'memories' && (
          <div
            role="tabpanel"
            aria-labelledby="insp-tab-memories"
            className="tabpanel"
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span className="mono-xs text-secondary tabular-nums">
                  {filteredMemories.length} of {memories.length} effective
                  {workingChanges.length > 0 ? ` · ${workingChanges.length} staged` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('memories')}
                  style={{
                    border: 0,
                    padding: 0,
                    background: 'transparent',
                    color: 'var(--connection)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    cursor: 'pointer',
                  }}
                >
                  <span className="label-sm">Manage all</span>
                  <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>

              <div className="search-box" style={{ height: 34, maxWidth: 'none' }}>
                <Search size={14} strokeWidth={1.75} aria-hidden="true" />
                <label htmlFor="insp-memory-search" className="visually-hidden">
                  Filter selected node memories
                </label>
                <input
                  id="insp-memory-search"
                  type="search"
                  placeholder="Filter topic or content..."
                  value={memoryFilter}
                  onChange={(e) => setMemoryFilter(e.target.value)}
                />
              </div>
            </div>

            {filteredMemories.length === 0 ? (
              <div className="card">
                <p className="body-sm text-secondary">
                  {memories.length === 0
                    ? 'No memories in this context yet.'
                    : 'No memories match your filter.'}
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {filteredMemories.slice(0, 25).map((mem) => {
                  const layerBadge =
                    mem.source_layer === 'working_context'
                      ? { label: `Staged (${mem.working_operation ?? 'Draft'})`, cls: 'badge-success' }
                      : mem.source_layer === 'delta'
                        ? { label: 'Delta', cls: 'badge-warning' }
                        : { label: 'Base', cls: 'badge-primary' };

                  return (
                    <article
                      key={`${mem.topic_key}-${mem.version_id}`}
                      className="card"
                      style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                        }}
                      >
                        <span className="mono-sm truncate" title={mem.topic_key}>
                          {mem.topic_key}
                        </span>
                        <span className={`badge ${layerBadge.cls}`}>
                          {layerBadge.label}
                        </span>
                      </div>
                      <p className="body-sm text-secondary">
                        {formatContentPreview(mem.content, 92)}
                      </p>
                    </article>
                  );
                })}
                {filteredMemories.length > 25 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm btn-block"
                    onClick={() => onNavigate('memories')}
                  >
                    View all {filteredMemories.length} memories
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* POLICIES PANEL */}
        {activeTab === 'policies' && (
          <div
            role="tabpanel"
            aria-labelledby="insp-tab-policies"
            className="tabpanel"
          >
            {isMain ? (
              <>
                <article className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ShieldCheck
                      size={15}
                      strokeWidth={1.75}
                      style={{ color: 'var(--success)' }}
                      aria-hidden="true"
                    />
                    <span className="title-sm">Write Protection</span>
                  </div>
                  <p className="body-sm text-secondary">
                    Main Brain forbids direct agent writes. All knowledge promotions require a committed checkpoint and human Selective Merge review.
                  </p>
                </article>

                <article className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span className="title-sm">Inheritance Modes</span>
                  <p className="body-sm text-secondary">
                    AI Variants inherit from Main Brain using Follow Main, Pinned Snapshot, or Manual Sync policies.
                  </p>
                </article>
              </>
            ) : (
              activeNode && (
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="field">
                    <label htmlFor="insp-sync-mode-select" className="field-label">
                      Sync Policy
                    </label>
                    <select
                      id="insp-sync-mode-select"
                      className="select"
                      value={activeNode.sync_mode}
                      disabled={updatingSyncMode}
                      onChange={(e) => handleSyncModeSelect(e.target.value as SyncMode)}
                    >
                      <option value="Follow Main">Follow Main</option>
                      <option value="Pinned Snapshot">Pinned Snapshot</option>
                      <option value="Manual Sync">Manual Sync</option>
                    </select>
                  </div>

                  <p className="body-sm text-secondary">
                    {activeNode.sync_mode === 'Follow Main'
                      ? 'Automatically advances base snapshot when Main Brain updates without conflicting with local deltas.'
                      : activeNode.sync_mode === 'Pinned Snapshot'
                        ? 'Remains pinned to its exact Main Brain base checkpoint until you switch mode or manually sync.'
                        : 'Updates base snapshot only when you trigger Manual Sync.'}
                  </p>

                  <button
                    type="button"
                    className="btn btn-secondary btn-sm btn-block"
                    disabled={syncing}
                    onClick={() => handleSync(false)}
                  >
                    <RefreshCw size={13} strokeWidth={1.75} aria-hidden="true" />
                    <span>{syncing ? 'Syncing...' : 'Trigger Manual Sync'}</span>
                  </button>

                  {conflicts.length > 0 && (
                    <div
                      className="banner banner-warning"
                      style={{ flexDirection: 'column', gap: 8 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                        <AlertTriangle
                          size={14}
                          strokeWidth={1.75}
                          style={{ flexShrink: 0, marginTop: 2 }}
                          aria-hidden="true"
                        />
                        <span>
                          Held sync conflicts on:{' '}
                          <span className="mono-xs">{conflicts.join(', ')}</span>
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 6, width: '100%' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ flex: 1 }}
                          onClick={() => onOpenDiff(activeNode.id)}
                        >
                          Review Diff
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          style={{ flex: 1 }}
                          disabled={syncing}
                          onClick={() => handleSync(true)}
                        >
                          Force Advance
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            )}

            {/* Active Memory Edit Locks with Live TTL */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="section-heading">
                <span>Active Edit Locks</span>
                <span className="mono-xs tabular-nums">
                  {visibleLocks.length}
                </span>
              </div>

              {visibleLocks.length === 0 ? (
                <div className="card">
                  <p className="body-sm text-secondary">
                    No active topic edit locks on this repository.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {visibleLocks.map((lock) => {
                    const ttl = formatLockRemaining(lock.expires_at, nowMs);
                    const holderName =
                      branchNameById.get(lock.locked_by_branch_id) ?? lock.locked_by_actor;

                    return (
                      <article
                        key={lock.id}
                        className="card"
                        style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                            <Lock
                              size={13}
                              strokeWidth={1.75}
                              style={{ color: 'var(--warning)', flexShrink: 0 }}
                              aria-hidden="true"
                            />
                            <span className="mono-sm truncate">{lock.topic_key}</span>
                          </div>
                          <span
                            className={`badge tabular-nums ${
                              ttl.expired
                                ? 'badge-danger'
                                : ttl.urgent
                                  ? 'badge-warning'
                                  : 'badge-connection'
                            }`}
                          >
                            {ttl.label}
                          </span>
                        </div>
                        <div className="body-sm text-secondary">
                          Held by <strong>{holderName}</strong>
                          {lock.reason ? ` · ${lock.reason}` : ''}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Pinned Primary CTA */}
      <div className="inspector-footer">
        <button
          type="button"
          className="btn btn-primary btn-block"
          onClick={onOpenNewBranch}
        >
          <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>Create AI Context</span>
        </button>
      </div>
    </aside>
  );
};
