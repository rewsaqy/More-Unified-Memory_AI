import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Database,
  GitBranch,
  GitMerge,
  History,
  Lock,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  Unlock,
} from 'lucide-react';
import { api } from './api';
import { BranchGraph } from './components/BranchGraph';
import { DiffViewerModal } from './components/DiffViewerModal';
import type {
  AIWorkingContextChange,
  BranchDiffReport,
  ConflictResolutionOption,
  EffectiveMemory,
  RepoOverview,
  SyncMode,
} from './types';

function formatContent(content: unknown): string {
  if (typeof content === 'string') return content;
  return JSON.stringify(content, null, 2);
}

export const App: React.FC = () => {
  const [overview, setOverview] = useState<RepoOverview | null>(null);
  const [reposLoaded, setReposLoaded] = useState(false);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');
  const [memories, setMemories] = useState<EffectiveMemory[]>([]);
  const [workingChanges, setWorkingChanges] = useState<AIWorkingContextChange[]>([]);
  const [activeTab, setActiveTab] = useState<'memories' | 'audit'>('memories');
  const [searchQuery, setSearchQuery] = useState('');
  const [diffReport, setDiffReport] = useState<BranchDiffReport | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Stage form
  const [stageTopic, setStageTopic] = useState('');
  const [stageOp, setStageOp] = useState<'Add' | 'Update' | 'Delete'>('Add');
  const [stageContent, setStageContent] = useState('');
  const [stageRationale, setStageRationale] = useState('');
  const [commitRationale, setCommitRationale] = useState('');

  // New branch modal
  const [showNewBranch, setShowNewBranch] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchRole, setNewBranchRole] = useState('');
  const [newBranchSync, setNewBranchSync] = useState<SyncMode>('Follow Main');

  // First-run empty state
  const [newRepoName, setNewRepoName] = useState('');
  const [newRepoDescription, setNewRepoDescription] = useState('');
  const [creatingRepo, setCreatingRepo] = useState(false);

  const notify = (msg: string) => {
    setErrorMsg(null);
    setStatusMsg(msg);
  };

  const notifyError = (err: unknown) => {
    setStatusMsg(null);
    setErrorMsg((err as Error).message);
  };

  const loadOverview = useCallback(async (repoId?: string) => {
    const repos = await api.listRepositories();
    const targetRepoId = repoId ?? repos.repositories[0]?.id;
    if (!targetRepoId) {
      // Fresh install: no Main Brain yet. Show the first-run screen instead of
      // silently creating a repository.
      setOverview(null);
      setSelectedBranchId('');
      setMemories([]);
      setWorkingChanges([]);
      setReposLoaded(true);
      return;
    }
    const data = await api.getOverview(targetRepoId);
    setOverview(data);
    setSelectedBranchId((prev) =>
      prev && data.branches.some((b) => b.id === prev)
        ? prev
        : data.branches[1]?.id ?? data.branches[0]?.id ?? ''
    );
    setReposLoaded(true);
  }, []);

  const loadBranchDetails = useCallback(async (branchId: string) => {
    if (!branchId) return;
    const [memRes, wcRes] = await Promise.all([
      api.getMemories(branchId),
      api.getWorkingContext(branchId),
    ]);
    setMemories(memRes.memories);
    setWorkingChanges(wcRes.changes);
  }, []);

  useEffect(() => {
    loadOverview().catch((err) => {
      notifyError(err);
      setReposLoaded(true);
    });
  }, [loadOverview]);

  useEffect(() => {
    if (selectedBranchId) {
      loadBranchDetails(selectedBranchId).catch(notifyError);
    }
  }, [selectedBranchId, loadBranchDetails]);

  const refreshAll = async () => {
    if (!overview) return;
    await loadOverview(overview.repository.id);
    if (selectedBranchId) await loadBranchDetails(selectedBranchId);
  };

  const handleCreateRepository = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRepoName.trim() || creatingRepo) return;
    setCreatingRepo(true);
    try {
      const res = await api.createRepository({
        name: newRepoName.trim(),
        description: newRepoDescription.trim() || undefined,
        actorIdentity: 'local-user',
      });
      setNewRepoName('');
      setNewRepoDescription('');
      await loadOverview(res.repository.id);
      notify(`Created Main Brain '${res.repository.name}'.`);
    } catch (err) {
      notifyError(err);
    } finally {
      setCreatingRepo(false);
    }
  };

  const selectedBranch =
    overview?.branches.find((b) => b.id === selectedBranchId) ?? null;

  const handleStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranch || !stageTopic.trim()) return;
    try {
      let parsedContent: unknown = stageContent;
      if (stageOp !== 'Delete') {
        try {
          parsedContent = JSON.parse(stageContent);
        } catch {
          parsedContent = stageContent;
        }
      }
      await api.stageChange(selectedBranch.id, {
        topicKey: stageTopic.trim(),
        operation: stageOp,
        proposedContent: stageOp === 'Delete' ? undefined : parsedContent,
        actorIdentity: `${selectedBranch.name.toLowerCase().replace(/\s+/g, '-')}-agent`,
        rationale: stageRationale.trim() || `${stageOp} ${stageTopic.trim()}`,
      });
      setStageTopic('');
      setStageContent('');
      setStageRationale('');
      await refreshAll();
      notify(`Staged ${stageOp} for '${stageTopic.trim()}' in AI Working Context.`);
    } catch (err) {
      notifyError(err);
    }
  };

  const handleCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranch) return;
    try {
      await api.commitCheckpoint(selectedBranch.id, {
        actorIdentity: `${selectedBranch.name.toLowerCase().replace(/\s+/g, '-')}-agent`,
        commitRationale: commitRationale.trim() || 'Memory Checkpoint',
      });
      setCommitRationale('');
      await refreshAll();
      notify(`Committed Memory Checkpoint on ${selectedBranch.name}.`);
    } catch (err) {
      notifyError(err);
    }
  };

  const handleOpenDiff = async () => {
    if (!selectedBranch || selectedBranch.is_main) return;
    try {
      const { diff } = await api.getDiff(selectedBranch.id);
      setDiffReport(diff);
    } catch (err) {
      notifyError(err);
    }
  };

  const handleMerge = async (
    rationale: string,
    selections: Array<{
      topic_key: string;
      resolution?: ConflictResolutionOption;
      manual_content?: unknown;
    }>
  ) => {
    if (!selectedBranch) return;
    const res = await api.selectiveMerge(selectedBranch.id, {
      actorIdentity: 'ihsan@architect',
      commitRationale: rationale,
      selections,
    });
    setDiffReport(null);
    await refreshAll();
    notify(
      `Selective Merge complete: Main Brain updated to ${res.new_version} (${res.merged_topics.length} merged).`
    );
  };

  const handleRollback = async (branchId: string, checkpointId: string) => {
    try {
      await api.rollbackBranch(branchId, {
        targetCheckpointId: checkpointId,
        actorIdentity: 'ihsan@architect',
        rationale: '1-Click Rollback from Brain Branch Explorer',
      });
      await refreshAll();
      notify('Rolled back branch head to selected Memory Checkpoint.');
    } catch (err) {
      notifyError(err);
    }
  };

  const handleToggleLock = async (topicKey: string) => {
    if (!overview || !selectedBranch || selectedBranch.is_main) return;
    const existingLock = overview.locks.find((l) => l.topic_key === topicKey);
    try {
      if (existingLock) {
        await api.releaseLock(
          overview.repository.id,
          topicKey,
          selectedBranch.id,
          'ihsan@architect'
        );
        notify(`Released Memory Edit Lock on '${topicKey}'.`);
      } else {
        await api.acquireLock(overview.repository.id, {
          branchId: selectedBranch.id,
          topicKey,
          actorIdentity: selectedBranch.name,
          reason: `Locked by ${selectedBranch.name}`,
        });
        notify(`Acquired Memory Edit Lock on '${topicKey}'.`);
      }
      await refreshAll();
    } catch (err) {
      notifyError(err);
    }
  };

  const handleSyncModeChange = async (mode: SyncMode) => {
    if (!selectedBranch || selectedBranch.is_main) return;
    try {
      await api.setSyncMode(selectedBranch.id, mode, 'ihsan@architect');
      await refreshAll();
      notify(`Sync mode set to ${mode}.`);
    } catch (err) {
      notifyError(err);
    }
  };

  const handleManualSync = async () => {
    if (!selectedBranch || selectedBranch.is_main) return;
    try {
      const res = await api.syncBranch(selectedBranch.id, 'ihsan@architect');
      await refreshAll();
      if (res.synced) {
        notify(res.reason);
      } else {
        notifyError(new Error(res.reason));
      }
    } catch (err) {
      notifyError(err);
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview || !newBranchName.trim()) return;
    try {
      await api.createBranch(overview.repository.id, {
        name: newBranchName.trim(),
        roleDescription: newBranchRole.trim(),
        syncMode: newBranchSync,
        actorIdentity: 'ihsan@architect',
      });
      setShowNewBranch(false);
      setNewBranchName('');
      setNewBranchRole('');
      await refreshAll();
      notify(`Created AI Variant '${newBranchName.trim()}'.`);
    } catch (err) {
      notifyError(err);
    }
  };

  const filteredMemories = memories.filter((m) =>
    m.topic_key.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (!reposLoaded) {
    return (
      <div className="empty-shell">
        <div style={{ color: 'var(--text-secondary)' }}>
          Connecting to Brain Branch Explorer engine...
        </div>
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="empty-shell">
        <div className="empty-card">
          <div className="empty-icon">
            <Database size={22} color="#38bdf8" />
          </div>
          <h1>Start your first Main Brain</h1>
          <p>
            MUM starts empty — no demo data, no branches. Create a Main Brain to initialize a
            new repository.
          </p>

          {errorMsg && (
            <div className="empty-error">
              <AlertTriangle size={14} style={{ flexShrink: 0 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleCreateRepository} className="empty-form">
            <div className="empty-field">
              <label htmlFor="repo-name">Name</label>
              <input
                id="repo-name"
                autoFocus
                placeholder="e.g. Project Nebula"
                maxLength={200}
                value={newRepoName}
                onChange={(e) => setNewRepoName(e.target.value)}
                required
              />
            </div>
            <div className="empty-field">
              <label htmlFor="repo-description">Description (optional)</label>
              <textarea
                id="repo-description"
                rows={3}
                maxLength={4000}
                placeholder="What is this knowledge repository for?"
                value={newRepoDescription}
                onChange={(e) => setNewRepoDescription(e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="primary"
              disabled={!newRepoName.trim() || creatingRepo}
            >
              <Plus size={14} />
              {creatingRepo ? 'Creating...' : 'Create Main Brain'}
            </button>
          </form>

          <div className="empty-hint">
            <GitBranch size={13} style={{ flexShrink: 0 }} />
            <span>
              Creating a Main Brain also creates its protected <strong>Main Brain</strong> branch.
              AI Variants can be added later.
            </span>
          </div>
        </div>
      </div>
    );
  }

  const activeVariantsCount = overview.branches.filter((b) => !b.is_main).length;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Database size={18} color="#38bdf8" />
          <span style={{ fontWeight: 700, letterSpacing: '0.02em', fontSize: 14 }}>
            BRAIN BRANCH EXPLORER
          </span>
          <span style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
            ONE BRAIN. MANY AI BRAINS.
          </span>
          <span className="tag main mono">
            {overview.repository.name} · {overview.repository.current_version}
          </span>
          <span className="tag">{activeVariantsCount} AI Variants</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {statusMsg && (
            <span style={{ fontSize: 12, color: '#86efac' }}>{statusMsg}</span>
          )}
          {errorMsg && (
            <span style={{ fontSize: 12, color: '#fca5a5' }}>{errorMsg}</span>
          )}
          <button onClick={refreshAll}>
            <RefreshCw size={13} /> Refresh
          </button>
          <button className="primary" onClick={() => setShowNewBranch(true)}>
            <Plus size={14} /> New AI Variant
          </button>
        </div>
      </header>

      <div className="workspace-grid">
        {/* LEFT SIDEBAR: Branches & Locks */}
        <aside className="sidebar">
          <div>
            <div className="section-title">
              <span>Main Brain & AI Variants</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {overview.branches.map((branch) => {
                const isSelected = branch.id === selectedBranchId;
                return (
                  <button
                    key={branch.id}
                    className={`branch-item ${isSelected ? 'active' : ''}`}
                    onClick={() => setSelectedBranchId(branch.id)}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        width: '100%',
                      }}
                    >
                      <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                        {branch.name}
                      </span>
                      {branch.is_main ? (
                        <span className="tag main">Protected</span>
                      ) : (
                        <span className="tag">{branch.sync_mode}</span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: 'var(--text-muted)',
                        display: 'flex',
                        gap: 8,
                      }}
                    >
                      <span>{branch.effective_memory_count} memories</span>
                      {!branch.is_main && (
                        <span>· +{branch.delta_memory_count} delta</span>
                      )}
                      {branch.uncommitted_count > 0 && (
                        <span style={{ color: '#86efac' }}>
                          · {branch.uncommitted_count} staged
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="section-title">
              <span>Memory Edit Locks ({overview.locks.length})</span>
            </div>
            {overview.locks.length === 0 ? (
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                No active topic locks.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {overview.locks.map((lock) => {
                  const holder = overview.branches.find(
                    (b) => b.id === lock.locked_by_branch_id
                  );
                  return (
                    <div key={lock.id} className="panel-card" style={{ padding: 9 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}
                      >
                        <span className="mono" style={{ fontSize: 11.5, fontWeight: 600 }}>
                          {lock.topic_key}
                        </span>
                        <Lock size={12} color="#ef4444" />
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                        Locked by {holder?.name ?? lock.locked_by_actor}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* CENTER PANE: Branch Graph + Memories / Audit */}
        <main className="center-pane">
          <BranchGraph
            branches={overview.branches}
            checkpoints={overview.checkpoints}
            selectedBranchId={selectedBranchId}
            onSelectBranch={setSelectedBranchId}
            onRollback={handleRollback}
          />

          <div className="panel-card" style={{ flex: 1 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 12,
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className={activeTab === 'memories' ? 'primary' : ''}
                  onClick={() => setActiveTab('memories')}
                >
                  <GitBranch size={13} /> Effective Memory (Base + Delta)
                </button>
                <button
                  className={activeTab === 'audit' ? 'primary' : ''}
                  onClick={() => setActiveTab('audit')}
                >
                  <History size={13} /> Audit Trail ({overview.audit_logs.length})
                </button>
              </div>

              {activeTab === 'memories' && (
                <input
                  style={{ width: 230 }}
                  placeholder="Filter by topic_key..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              )}
            </div>

            {activeTab === 'memories' ? (
              <table className="memory-table">
                <thead>
                  <tr>
                    <th>Topic Key</th>
                    <th>Layer</th>
                    <th>Content</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMemories.map((mem) => {
                    const lock = overview.locks.find(
                      (l) => l.topic_key === mem.topic_key
                    );
                    const layerClass =
                      mem.source_layer === 'working_context'
                        ? 'working'
                        : mem.source_layer === 'delta'
                          ? 'delta'
                          : 'main';
                    return (
                      <tr key={mem.topic_key}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span className="mono" style={{ fontWeight: 600 }}>
                              {mem.topic_key}
                            </span>
                            {lock && (
                              <span title={lock.reason} style={{ display: 'inline-flex' }}>
                                <Lock size={12} color="#ef4444" />
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                            {mem.actor_identity}
                          </div>
                        </td>
                        <td>
                          <span className={`tag ${layerClass}`}>
                            {mem.source_layer === 'working_context'
                              ? `staged (${mem.working_operation})`
                              : mem.source_layer}
                          </span>
                        </td>
                        <td>
                          <pre className="json-view">{formatContent(mem.content)}</pre>
                        </td>
                        <td>
                          {selectedBranch && !selectedBranch.is_main && (
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                onClick={() => {
                                  setStageTopic(mem.topic_key);
                                  setStageOp('Update');
                                  setStageContent(formatContent(mem.content));
                                }}
                                title="Load into AI Working Context for editing"
                              >
                                Edit
                              </button>
                              <button
                                onClick={() => handleToggleLock(mem.topic_key)}
                                title={
                                  lock ? 'Release Memory Edit Lock' : 'Acquire Memory Edit Lock'
                                }
                              >
                                {lock ? <Unlock size={12} /> : <Lock size={12} />}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <table className="memory-table">
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Actor & Origin</th>
                    <th>Rationale</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.audit_logs.map((log) => (
                    <tr key={log.id}>
                      <td>
                        <span className="tag mono">{log.action_type}</span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{log.actor_identity}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {log.source_origin}
                        </div>
                      </td>
                      <td>{log.rationale}</td>
                      <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </main>

        {/* RIGHT PANE: AI Working Context & Sync / Merge Controls */}
        <aside className="right-pane">
          {selectedBranch && (
            <>
              <div className="panel-card">
                <div className="section-title">
                  <span>Selected Branch</span>
                </div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{selectedBranch.name}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {selectedBranch.role_description}
                </div>

                {selectedBranch.is_main ? (
                  <div
                    style={{
                      marginTop: 10,
                      padding: 9,
                      borderRadius: 6,
                      background: '#0c2233',
                      border: '1px solid #0369a1',
                      display: 'flex',
                      gap: 8,
                      fontSize: 11.5,
                      color: '#bae6fd',
                    }}
                  >
                    <Shield size={16} style={{ flexShrink: 0 }} />
                    <span>
                      Protected Main Brain: direct edits are forbidden. Switch to an AI
                      Variant to stage, checkpoint, diff, and selectively merge.
                    </span>
                  </div>
                ) : (
                  <div
                    style={{
                      marginTop: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <button className="primary" onClick={handleOpenDiff}>
                      <GitMerge size={14} /> Open Brain Diff Viewer & Merge
                    </button>

                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <select
                        style={{ flex: 1 }}
                        value={selectedBranch.sync_mode}
                        onChange={(e) => handleSyncModeChange(e.target.value as SyncMode)}
                      >
                        <option value="Follow Main">Follow Main</option>
                        <option value="Pinned Snapshot">Pinned Snapshot</option>
                        <option value="Manual Sync">Manual Sync</option>
                      </select>
                      <button onClick={handleManualSync}>Sync Main</button>
                    </div>

                    {selectedBranch.pending_sync_conflicts && (
                      <div
                        style={{
                          padding: 8,
                          borderRadius: 6,
                          background: '#2c0f12',
                          border: '1px solid #b91c1c',
                          fontSize: 11.5,
                          color: '#fca5a5',
                          display: 'flex',
                          gap: 6,
                        }}
                      >
                        <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                        <span>
                          Held sync conflicts: {selectedBranch.pending_sync_conflicts}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {!selectedBranch.is_main && (
                <>
                  <form className="panel-card" onSubmit={handleStage}>
                    <div className="section-title">
                      <span>AI Working Context — Stage Mutation</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          style={{ flex: 1 }}
                          className="mono"
                          placeholder="topic_key (e.g. physics_engine)"
                          value={stageTopic}
                          onChange={(e) => setStageTopic(e.target.value)}
                          required
                        />
                        <select
                          value={stageOp}
                          onChange={(e) =>
                            setStageOp(e.target.value as 'Add' | 'Update' | 'Delete')
                          }
                        >
                          <option value="Add">Add</option>
                          <option value="Update">Update</option>
                          <option value="Delete">Archive</option>
                        </select>
                      </div>

                      {stageOp !== 'Delete' && (
                        <textarea
                          rows={4}
                          className="mono"
                          placeholder='JSON or text fact (e.g. {"engine": "Jolt"})'
                          value={stageContent}
                          onChange={(e) => setStageContent(e.target.value)}
                          required
                        />
                      )}

                      <input
                        placeholder="Mutation rationale..."
                        value={stageRationale}
                        onChange={(e) => setStageRationale(e.target.value)}
                      />

                      <button type="submit">Stage in Working Context</button>
                    </div>
                  </form>

                  <div className="panel-card">
                    <div className="section-title">
                      <span>Uncommitted Changes ({workingChanges.length})</span>
                    </div>
                    {workingChanges.length === 0 ? (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Working context is clean.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {workingChanges.map((wc) => (
                          <div
                            key={wc.id}
                            style={{
                              background: 'var(--bg-canvas)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: 6,
                              padding: 8,
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                              }}
                            >
                              <span className="mono" style={{ fontWeight: 600 }}>
                                {wc.topic_key}
                              </span>
                              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                <span className="tag working">{wc.operation}</span>
                                <button
                                  onClick={async () => {
                                    await api.unstageChange(selectedBranch.id, wc.topic_key);
                                    await refreshAll();
                                  }}
                                  title="Unstage"
                                >
                                  <Trash2 size={11} />
                                </button>
                              </div>
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: 'var(--text-muted)',
                                marginTop: 4,
                              }}
                            >
                              {wc.rationale}
                            </div>
                          </div>
                        ))}

                        <form
                          onSubmit={handleCommit}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                            marginTop: 4,
                          }}
                        >
                          <input
                            placeholder="Checkpoint rationale..."
                            value={commitRationale}
                            onChange={(e) => setCommitRationale(e.target.value)}
                            required
                          />
                          <button type="submit" className="success">
                            Commit Memory Checkpoint
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </aside>
      </div>

      {diffReport && (
        <DiffViewerModal
          diff={diffReport}
          onClose={() => setDiffReport(null)}
          onMerge={handleMerge}
        />
      )}

      {showNewBranch && (
        <div className="modal-backdrop">
          <form
            className="modal-panel"
            style={{ width: 420 }}
            onSubmit={handleCreateBranch}
          >
            <div className="modal-header">
              <span style={{ fontWeight: 600 }}>Create AI Variant (Branch)</span>
              <button type="button" onClick={() => setShowNewBranch(false)}>
                Close
              </button>
            </div>
            <div className="modal-body">
              <input
                placeholder="Branch name (e.g. Security AI)"
                value={newBranchName}
                onChange={(e) => setNewBranchName(e.target.value)}
                required
              />
              <input
                placeholder="Specialist role description"
                value={newBranchRole}
                onChange={(e) => setNewBranchRole(e.target.value)}
              />
              <select
                value={newBranchSync}
                onChange={(e) => setNewBranchSync(e.target.value as SyncMode)}
              >
                <option value="Follow Main">Follow Main</option>
                <option value="Pinned Snapshot">Pinned Snapshot</option>
                <option value="Manual Sync">Manual Sync</option>
              </select>
              <button type="submit" className="primary">
                Create AI Variant
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
