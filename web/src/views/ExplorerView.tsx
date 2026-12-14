import React, { useMemo, useRef, useState } from 'react';
import {
  Filter,
  GitBranch,
  GitMerge,
  Layers,
  ListTree,
  Maximize2,
  Network,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { BranchGraph } from '../components/BranchGraph';
import { ContextInspector } from '../components/ContextInspector';
import { ConfirmDialog } from '../components/Modals';
import { NetworkTimeline } from '../components/NetworkTimeline';
import type {
  AIWorkingContextChange,
  EffectiveMemory,
  ExplorerSubView,
  MemoryCheckpoint,
  NavSection,
  RepoOverview,
  SyncMode,
  WorkingOperation,
} from '../types';
import { rollbackDescription } from '../utils/format';

export interface ExplorerViewProps {
  overview: RepoOverview;
  selectedBranchId: string;
  onSelectBranch: (branchId: string) => void;
  memories: EffectiveMemory[];
  workingChanges: AIWorkingContextChange[];
  actorIdentity: string;
  onOpenNewBranch: () => void;
  onOpenDiff: (branchId: string) => void;
  onSyncBranch: (branchId: string, forceAdvanceOnConflict?: boolean) => Promise<void>;
  onChangeSyncMode: (branchId: string, mode: SyncMode) => Promise<void>;
  onRollback: (branchId: string, checkpointId: string, rationale?: string) => Promise<void>;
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

const VIEW_TABS: Array<{ id: ExplorerSubView; label: string }> = [
  { id: 'network', label: 'Network View' },
  { id: 'lineage', label: 'Lineage View' },
  { id: 'context', label: 'Context View' },
];

export const ExplorerView: React.FC<ExplorerViewProps> = ({
  overview,
  selectedBranchId,
  onSelectBranch,
  memories,
  workingChanges,
  actorIdentity,
  onOpenNewBranch,
  onOpenDiff,
  onSyncBranch,
  onChangeSyncMode,
  onRollback,
  onStageQuickMemory,
  onNavigate,
}) => {
  const [viewMode, setViewMode] = useState<ExplorerSubView>('network');
  const [showInactiveDimmed, setShowInactiveDimmed] = useState(false);
  const [showInheritanceLinks, setShowInheritanceLinks] = useState(true);
  const [fitSignal, setFitSignal] = useState(0);
  const [syncingHeader, setSyncingHeader] = useState(false);
  const [rollbackRequest, setRollbackRequest] = useState<{ branchId: string; checkpointId: string } | null>(null);
  const rollbackBranch = overview.branches.find((b) => b.id === rollbackRequest?.branchId);
  const rollbackCheckpoint = overview.checkpoints.find((c) => c.id === rollbackRequest?.checkpointId);

  const tabRefs = useRef<Record<ExplorerSubView, HTMLButtonElement | null>>({
    network: null,
    lineage: null,
    context: null,
  });

  const selectedBranch = useMemo(
    () =>
      overview.branches.find((b) => b.id === selectedBranchId) ??
      overview.branches.find((b) => b.is_main) ??
      overview.branches[0] ??
      null,
    [overview.branches, selectedBranchId]
  );

  const handleViewTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % VIEW_TABS.length;
    else if (e.key === 'ArrowLeft')
      nextIdx = (idx - 1 + VIEW_TABS.length) % VIEW_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = VIEW_TABS.length - 1;
    else return;

    e.preventDefault();
    const nextView = VIEW_TABS[nextIdx].id;
    setViewMode(nextView);
    tabRefs.current[nextView]?.focus();
  };

  const handleHeaderSync = async () => {
    if (!selectedBranch || selectedBranch.is_main || syncingHeader) return;
    setSyncingHeader(true);
    try {
      await onSyncBranch(selectedBranch.id, false);
    } finally {
      setSyncingHeader(false);
    }
  };

  const handleTimelineSelect = (cp: MemoryCheckpoint) => {
    onSelectBranch(cp.branch_id);
  };

  return (
    <div className="view-shell">
      {/* Center Workspace */}
      <main id="main-content" className="view-main">
        {/* Neuron Link View Header */}
        <div className="view-header">
          <div className="view-header-title">
            <div className="view-header-icon">
              <Network size={20} strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div>
              <h1 className="headline-lg">Neuron Link</h1>
              <p className="body-sm text-secondary">
                Explore the neural network of your AI contexts
              </p>
            </div>
          </div>

          <div className="view-header-actions">
            {/* Segmented View Switcher */}
            <div role="tablist" aria-label="Graph views" className="tablist">
              {VIEW_TABS.map((tab, idx) => {
                const active = viewMode === tab.id;
                const Icon =
                  tab.id === 'network'
                    ? Network
                    : tab.id === 'lineage'
                      ? GitBranch
                      : ListTree;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[tab.id] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`explorer-tab-${tab.id}`}
                    aria-selected={active}
                    tabIndex={active ? 0 : -1}
                    className="tab"
                    onClick={() => setViewMode(tab.id)}
                    onKeyDown={(e) => handleViewTabKeyDown(e, idx)}
                  >
                    <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {viewMode === 'network' && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setFitSignal((n) => n + 1)}
                >
                  <Maximize2 size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>Fit View</span>
                </button>

                <button
                  type="button"
                  className="btn btn-secondary btn-icon"
                  aria-label="Filter active contexts"
                  aria-pressed={showInactiveDimmed}
                  title={
                    showInactiveDimmed
                      ? 'Showing active contexts prominently'
                      : 'Dim contexts with no deltas or staged drafts'
                  }
                  onClick={() => setShowInactiveDimmed((v) => !v)}
                  style={{
                    borderColor: showInactiveDimmed
                      ? 'var(--primary-glow)'
                      : undefined,
                    color: showInactiveDimmed ? 'var(--on-surface)' : undefined,
                  }}
                >
                  <Filter size={15} strokeWidth={1.75} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  className="btn btn-secondary btn-icon"
                  aria-label="Toggle base snapshot links"
                  aria-pressed={showInheritanceLinks}
                  title={
                    showInheritanceLinks
                      ? 'Hide base snapshot links'
                      : 'Show base snapshot links'
                  }
                  onClick={() => setShowInheritanceLinks((v) => !v)}
                  style={{
                    borderColor: showInheritanceLinks
                      ? 'var(--primary-glow)'
                      : undefined,
                    color: showInheritanceLinks ? 'var(--on-surface)' : undefined,
                  }}
                >
                  <Layers size={15} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </>
            )}

            {selectedBranch && !selectedBranch.is_main ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={syncingHeader}
                  onClick={handleHeaderSync}
                >
                  <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>{syncingHeader ? 'Syncing...' : 'Sync'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onOpenDiff(selectedBranch.id)}
                >
                  <GitMerge size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>Brain Diff &amp; Merge</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onOpenNewBranch}
              >
                <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>AI Variant</span>
              </button>
            )}
          </div>
        </div>

        {/* Interactive Graph Canvas + Bottom Timeline Dock */}
        <div className="view-body">
          <div
            role="tabpanel"
            aria-labelledby={`explorer-tab-${viewMode}`}
            style={{
              display: 'flex',
              flexDirection: 'column',
              flex: 1,
              minHeight: 0,
            }}
          >
            <BranchGraph
              viewMode={viewMode}
              repository={overview.repository}
              branches={overview.branches}
              checkpoints={overview.checkpoints}
              memories={memories}
              selectedBranchId={selectedBranch?.id ?? selectedBranchId}
              onSelectBranch={onSelectBranch}
              onRollback={(branchId, checkpointId) => setRollbackRequest({ branchId, checkpointId })}
              onOpenNewBranch={onOpenNewBranch}
              onOpenDiff={onOpenDiff}
              showInactiveDimmed={showInactiveDimmed}
              showInheritanceLinks={showInheritanceLinks}
              fitSignal={fitSignal}
            />
          </div>

          <NetworkTimeline
            checkpoints={overview.checkpoints}
            branches={overview.branches}
            selectedBranchId={selectedBranch?.id ?? selectedBranchId}
            onSelectCheckpoint={handleTimelineSelect}
            onViewHistory={() => onNavigate('checkpoints')}
          />
        </div>
      </main>

      {/* Right Context Inspector (320px) */}
      <ContextInspector
        repository={overview.repository}
        branches={overview.branches}
        selectedBranch={selectedBranch}
        memories={memories}
        workingChanges={workingChanges}
        locks={overview.locks}
        auditLogs={overview.audit_logs}
        onSelectBranch={onSelectBranch}
        onOpenNewBranch={onOpenNewBranch}
        onOpenDiff={onOpenDiff}
        onSyncBranch={onSyncBranch}
        onChangeSyncMode={onChangeSyncMode}
        onStageQuickMemory={onStageQuickMemory}
        onNavigate={onNavigate}
      />

      <ConfirmDialog
        open={Boolean(rollbackRequest)}
        title={`Rollback ${rollbackBranch?.name ?? 'Branch'}?`}
        description={
          rollbackBranch && rollbackCheckpoint
            ? rollbackDescription(rollbackBranch, rollbackCheckpoint.version_label, actorIdentity)
            : ''
        }
        confirmLabel="Confirm Rollback"
        danger
        requireRationale
        defaultRationale={
          rollbackCheckpoint ? `Rollback to checkpoint ${rollbackCheckpoint.version_label}` : ''
        }
        rationalePlaceholder="Reason for rolling back branch HEAD..."
        onClose={() => setRollbackRequest(null)}
        onConfirm={async (rationale) => {
          if (!rollbackRequest) return;
          await onRollback(rollbackRequest.branchId, rollbackRequest.checkpointId, rationale);
        }}
      />
    </div>
  );
};
