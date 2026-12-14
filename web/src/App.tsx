import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  GitBranch,
  Info,
  KeyRound,
  Plus,
  ShieldAlert,
  X,
} from 'lucide-react';
import { ApiError, api, getApiToken, setApiToken } from './api';
import { DiffViewerModal } from './components/DiffViewerModal';
import { CreateBranchModal, CreateMainBrainModal } from './components/Modals';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { AuditTrailView } from './views/AuditTrailView';
import { CheckpointsView } from './views/CheckpointsView';
import { ExplorerView } from './views/ExplorerView';
import { McpConnectionsView } from './views/McpConnectionsView';
import { MemoriesView } from './views/MemoriesView';
import { SettingsView } from './views/SettingsView';
import type {
  AIWorkingContextChange,
  BranchDiffReport,
  EffectiveMemory,
  MainBrain,
  NavSection,
  RepoOverview,
  SelectiveMergeSelection,
  SyncMode,
  WorkingOperation,
} from './types';
import {
  estimateBytes,
  getSavedActorIdentity,
  setSavedActorIdentity,
} from './utils/format';

interface ToastItem {
  id: number;
  tone: 'success' | 'warning' | 'danger' | 'info';
  message: string;
}

export const App: React.FC = () => {
  const [repositories, setRepositories] = useState<MainBrain[]>([]);
  const [overview, setOverview] = useState<RepoOverview | null>(null);
  const [reposLoaded, setReposLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [serverHealthy, setServerHealthy] = useState<boolean | null>(null);

  const [activeNav, setActiveNav] = useState<NavSection>('explorer');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');
  const [memories, setMemories] = useState<EffectiveMemory[]>([]);
  const [workingChanges, setWorkingChanges] = useState<AIWorkingContextChange[]>([]);
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');

  const [actorIdentity, setActorIdentity] = useState<string>(() => getSavedActorIdentity());
  const [hasToken, setHasToken] = useState<boolean>(() => Boolean(getApiToken()));
  const [authError, setAuthError] = useState(false);
  const [inlineToken, setInlineToken] = useState('');
  const [savingToken, setSavingToken] = useState(false);

  // Modals
  const [diffReport, setDiffReport] = useState<BranchDiffReport | null>(null);
  const [showNewRepoModal, setShowNewRepoModal] = useState(false);
  const [showNewBranchModal, setShowNewBranchModal] = useState(false);

  // First-run onboarding form
  const [newRepoName, setNewRepoName] = useState('');
  const [newRepoDescription, setNewRepoDescription] = useState('');
  const [creatingRepo, setCreatingRepo] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextToastId = useRef(1);
  const activeRepoIdRef = useRef<string | null>(null);
  // Sequence numbers so a slow, older response never overwrites a newer one.
  const overviewSeq = useRef(0);
  const detailSeq = useRef(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [signInError, setSignInError] = useState<string | null>(null);

  const pushToast = useCallback((tone: ToastItem['tone'], message: string) => {
    const id = nextToastId.current++;
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (msg: string) => {
      pushToast('success', msg);
    },
    [pushToast]
  );

  const notifyWarnings = useCallback(
    (warnings?: string[]) => {
      if (!warnings || warnings.length === 0) return;
      for (const w of warnings) {
        pushToast('warning', w);
      }
    },
    [pushToast]
  );

  const notifyError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        setAuthError(true);
      }
      const message = err instanceof Error ? err.message : String(err);
      pushToast('danger', message);
    },
    [pushToast]
  );

  const checkHealth = useCallback(async () => {
    try {
      const res = await api.health();
      setServerHealthy(res.status === 'ok');
    } catch {
      setServerHealthy(false);
    }
  }, []);

  const loadOverview = useCallback(async (requestedRepoId?: string) => {
    const seq = ++overviewSeq.current;
    const { repositories: repoList } = await api.listRepositories();
    if (seq !== overviewSeq.current) return;
    setAuthError(false);
    setLoadError(null);
    setRepositories(repoList);

    const preferredId = requestedRepoId ?? activeRepoIdRef.current ?? undefined;
    const targetRepoId =
      (preferredId && repoList.some((r) => r.id === preferredId) ? preferredId : undefined) ??
      repoList[0]?.id;

    if (!targetRepoId) {
      activeRepoIdRef.current = null;
      setOverview(null);
      setSelectedBranchId('');
      setMemories([]);
      setWorkingChanges([]);
      setReposLoaded(true);
      return;
    }

    const data = await api.getOverview(targetRepoId);
    if (seq !== overviewSeq.current) return;
    activeRepoIdRef.current = data.repository.id;
    setOverview(data);
    setSelectedBranchId((prev) => {
      if (prev && data.branches.some((b) => b.id === prev)) return prev;
      const mainBranch = data.branches.find((b) => b.is_main);
      return mainBranch?.id ?? data.branches[0]?.id ?? '';
    });
    setReposLoaded(true);
  }, []);

  const loadBranchDetails = useCallback(async (branchId: string) => {
    const seq = ++detailSeq.current;
    if (!branchId) {
      setMemories([]);
      setWorkingChanges([]);
      return;
    }
    const [memRes, wcRes] = await Promise.all([
      api.getMemories(branchId),
      api.getWorkingContext(branchId),
    ]);
    if (seq !== detailSeq.current) return;
    setMemories(memRes.memories);
    setWorkingChanges(wcRes.changes);
  }, []);

  const loadInitial = useCallback(async () => {
    setLoadError(null);
    void checkHealth();
    try {
      await loadOverview();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthError(true);
      } else {
        setLoadError(err instanceof Error ? err.message : String(err));
      }
      setReposLoaded(true);
    }
  }, [checkHealth, loadOverview]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    if (!selectedBranchId) return;
    // Never show the previous branch's memories under the new branch's name.
    setMemories([]);
    setWorkingChanges([]);
    loadBranchDetails(selectedBranchId).catch(notifyError);
  }, [selectedBranchId, loadBranchDetails, notifyError]);

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    try {
      await checkHealth();
      await loadOverview(activeRepoIdRef.current ?? undefined);
      if (selectedBranchId) {
        await loadBranchDetails(selectedBranchId);
      }
    } catch (err) {
      notifyError(err);
    } finally {
      setRefreshing(false);
    }
  }, [checkHealth, loadOverview, loadBranchDetails, selectedBranchId, notifyError]);

  const handleSelectRepository = useCallback(
    async (repoId: string) => {
      try {
        setSelectedBranchId('');
        await loadOverview(repoId);
      } catch (err) {
        notifyError(err);
      }
    },
    [loadOverview, notifyError]
  );

  const handleCreateMainBrain = useCallback(
    async (input: { name: string; description?: string }) => {
      const res = await api.createRepository({
        name: input.name,
        description: input.description,
        actorIdentity,
      });
      notifyWarnings(res.warnings);
      await loadOverview(res.repository.id);
      notify(`Created Main Brain "${res.repository.name}".`);
    },
    [actorIdentity, loadOverview, notify, notifyWarnings]
  );

  const handleFirstRunCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRepoName.trim() || creatingRepo) return;
    setCreatingRepo(true);
    setOnboardingError(null);
    try {
      await handleCreateMainBrain({
        name: newRepoName.trim(),
        description: newRepoDescription.trim() || undefined,
      });
      setNewRepoName('');
      setNewRepoDescription('');
    } catch (err) {
      setOnboardingError(err instanceof Error ? err.message : String(err));
      notifyError(err);
    } finally {
      setCreatingRepo(false);
    }
  };

  const handleCreateBranch = useCallback(
    async (input: {
      name: string;
      roleDescription: string;
      syncMode: SyncMode;
      pinnedCheckpointId?: string;
    }) => {
      if (!overview) return;
      const { branch } = await api.createBranch(overview.repository.id, {
        name: input.name,
        roleDescription: input.roleDescription,
        syncMode: input.syncMode,
        pinnedCheckpointId: input.pinnedCheckpointId,
        actorIdentity,
      });
      await loadOverview(overview.repository.id);
      setSelectedBranchId(branch.id);
      notify(`Created AI Variant "${branch.name}".`);
    },
    [overview, actorIdentity, loadOverview, notify]
  );

  const handleStageQuickMemory = useCallback(
    async (
      branchId: string,
      payload: {
        topicKey: string;
        operation: WorkingOperation;
        proposedContent?: unknown;
        rationale: string;
      }
    ) => {
      try {
        const { change } = await api.stageChange(branchId, {
          topicKey: payload.topicKey,
          operation: payload.operation,
          proposedContent: payload.proposedContent,
          actorIdentity,
          rationale: payload.rationale,
        });
        notifyWarnings(change.warnings);
        await refreshAll();
        notify(`Staged ${payload.operation} for "${payload.topicKey}" in Working Context.`);
      } catch (err) {
        notifyError(err);
        throw err;
      }
    },
    [actorIdentity, refreshAll, notify, notifyWarnings, notifyError]
  );

  const handleSyncBranch = useCallback(
    async (branchId: string, forceAdvanceOnConflict = false) => {
      try {
        const res = await api.syncBranch(branchId, actorIdentity, forceAdvanceOnConflict);
        await refreshAll();
        if (res.synced) {
          notify(res.reason || 'Synchronized branch with Main Brain.');
        } else {
          pushToast('warning', res.reason || 'Sync paused due to conflicts.');
        }
      } catch (err) {
        notifyError(err);
      }
    },
    [actorIdentity, refreshAll, notify, pushToast, notifyError]
  );

  const handleChangeSyncMode = useCallback(
    async (branchId: string, mode: SyncMode) => {
      try {
        await api.setSyncMode(branchId, mode, actorIdentity);
        await refreshAll();
        notify(`Sync mode updated to "${mode}".`);
      } catch (err) {
        notifyError(err);
      }
    },
    [actorIdentity, refreshAll, notify, notifyError]
  );

  const handleRollback = useCallback(
    async (branchId: string, checkpointId: string, rationale?: string) => {
      try {
        await api.rollbackBranch(branchId, {
          targetCheckpointId: checkpointId,
          actorIdentity,
          rationale: rationale?.trim() || 'Rollback from Neuron Link Explorer',
        });
        await refreshAll();
        notify('Branch rolled back to selected checkpoint.');
      } catch (err) {
        notifyError(err);
        throw err;
      }
    },
    [actorIdentity, refreshAll, notify, notifyError]
  );

  const handleOpenDiff = useCallback(
    async (branchId: string) => {
      try {
        const { diff } = await api.getDiff(branchId);
        setDiffReport(diff);
      } catch (err) {
        notifyError(err);
      }
    },
    [notifyError]
  );

  const handleMerge = useCallback(
    async (rationale: string, selections: SelectiveMergeSelection[]) => {
      if (!diffReport) return;
      const res = await api.selectiveMerge(diffReport.target_branch_id, {
        actorIdentity,
        commitRationale: rationale,
        selections,
      });
      setDiffReport(null);
      notifyWarnings(res.warnings);
      await refreshAll();
      notify(
        `Selective Merge complete: Main Brain updated to ${res.new_version} (${res.merged_topics.length} merged).`
      );
    },
    [diffReport, actorIdentity, refreshAll, notify, notifyWarnings]
  );

  const handleActorIdentityChange = useCallback((next: string) => {
    const cleaned = next.trim() || 'local-user';
    setActorIdentity(cleaned);
    setSavedActorIdentity(cleaned);
  }, []);

  const handleTokenUpdated = useCallback(async () => {
    setHasToken(Boolean(getApiToken()));
    setAuthError(false);
    await checkHealth();
    await loadOverview(activeRepoIdRef.current ?? undefined);
  }, [checkHealth, loadOverview]);

  const handleInlineTokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineToken.trim() || savingToken) return;
    setSavingToken(true);
    try {
      setApiToken(inlineToken.trim());
      setInlineToken('');
      setHasToken(true);
      setSignInError(null);
      await checkHealth();
      await loadOverview();
      notify('API token saved and authenticated.');
    } catch (err) {
      setSignInError(
        err instanceof ApiError && err.status === 401
          ? 'That token was rejected. Run `mum token` and paste the current value.'
          : err instanceof Error
            ? err.message
            : String(err)
      );
      notifyError(err);
    } finally {
      setSavingToken(false);
    }
  };

  const handleTestConnection = useCallback(async () => {
    await checkHealth();
    try {
      await api.listRepositories();
      setAuthError(false);
      notify('Connected to local MUM server.');
    } catch (err) {
      notifyError(err);
    }
  }, [checkHealth, notify, notifyError]);

  const handleGlobalSearchSubmit = useCallback((q: string) => {
    setGlobalSearchQuery(q);
    setActiveNav('memories');
  }, []);

  const serverEndpoint = useMemo(() => {
    try {
      return window.location.host || '127.0.0.1:4321';
    } catch {
      return '127.0.0.1:4321';
    }
  }, []);

  const mainBranch = useMemo(
    () => overview?.branches.find((b) => b.is_main) ?? null,
    [overview]
  );

  const mainCheckpoints = useMemo(() => {
    if (!overview || !mainBranch) return [];
    return overview.checkpoints.filter((cp) => cp.branch_id === mainBranch.id);
  }, [overview, mainBranch]);

  const sidebarMetrics = useMemo(() => {
    const baseCount = mainBranch?.effective_memory_count ?? 0;
    const variantExtra =
      overview?.branches
        .filter((b) => !b.is_main)
        .reduce((sum, b) => sum + b.delta_memory_count + b.uncommitted_count, 0) ?? 0;
    const totalMemories = baseCount + variantExtra;
    const estimatedBytes = memories.reduce((sum, m) => sum + estimateBytes(m.content), 0);
    return { totalMemories, estimatedBytes };
  }, [overview, mainBranch, memories]);

  // Loading state
  if (!reposLoaded) {
    return (
      <div className="empty-shell">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <div className="empty-icon" aria-hidden="true">
            <BrainCircuit size={24} strokeWidth={1.75} />
          </div>
          <p className="body-sm text-secondary">Connecting to MUM Neuron Link engine...</p>
        </div>
      </div>
    );
  }

  // Unauthenticated cold-start screen
  if (!overview && authError) {
    return (
      <div className="empty-shell">
        <main id="main-content" className="empty-card">
          <div className="empty-icon" aria-hidden="true">
            <KeyRound size={24} strokeWidth={1.75} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <h1 className="headline-lg">Sign in to Local MUM Server</h1>
            <p className="body-sm text-secondary">
              This MUM instance requires a Bearer API token. Run <code className="mono-sm">mum token</code> in your
              terminal or open the printed sign-in link to authenticate.
            </p>
          </div>

          {signInError && (
            <div className="banner banner-danger" role="alert">
              <AlertTriangle size={15} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <span>{signInError}</span>
            </div>
          )}

          <form onSubmit={handleInlineTokenSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="field">
              <label htmlFor="cold-start-token" className="field-label">
                API Token (BRAIN_API_TOKEN)
              </label>
              <input
                id="cold-start-token"
                type="password"
                className="input mono-sm"
                autoFocus
                placeholder="Paste your local API token..."
                value={inlineToken}
                onChange={(e) => setInlineToken(e.target.value)}
                required
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={!inlineToken.trim() || savingToken}
            >
              <KeyRound size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>{savingToken ? 'Authenticating...' : 'Save Token & Connect'}</span>
            </button>
          </form>
        </main>
      </div>
    );
  }

  // Server unreachable: do not pretend this is an empty installation.
  if (!overview && loadError) {
    return (
      <div className="empty-shell">
        <main id="main-content" className="empty-card">
          <div className="empty-icon" aria-hidden="true">
            <ShieldAlert size={24} strokeWidth={1.75} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <h1 className="headline-lg">Cannot reach the MUM server</h1>
            <p className="body-sm text-secondary">
              Make sure <code className="mono-sm">mum</code> is still running in your terminal, then retry.
            </p>
          </div>
          <div className="banner banner-danger" role="alert">
            <AlertTriangle size={15} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <span>{loadError}</span>
          </div>
          <button type="button" className="btn btn-primary btn-block" onClick={() => void loadInitial()}>
            Retry
          </button>
        </main>
      </div>
    );
  }

  // First-run empty state (zero repositories — zero demo data!)
  if (!overview) {
    return (
      <div className="empty-shell">
        <main id="main-content" className="empty-card">
          <div className="empty-icon" aria-hidden="true">
            <BrainCircuit size={24} strokeWidth={1.75} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h1 className="headline-lg">Create Your First Main Brain</h1>
              <span className="badge badge-primary">MUM</span>
            </div>
            <p className="body-sm text-secondary">
              MUM starts clean — no demo data, no preset branches. Initialize a protected Main Brain
              repository to begin linking AI contexts.
            </p>
          </div>

          {onboardingError && (
            <div className="banner banner-danger" role="alert">
              <AlertTriangle size={15} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <span>{onboardingError}</span>
            </div>
          )}

          <form onSubmit={handleFirstRunCreate} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="field">
              <label htmlFor="first-repo-name" className="field-label">
                Main Brain Name
              </label>
              <input
                id="first-repo-name"
                className="input"
                autoFocus
                placeholder="e.g. Project Nebula"
                maxLength={200}
                value={newRepoName}
                onChange={(e) => setNewRepoName(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="first-repo-description" className="field-label">
                Description (optional)
              </label>
              <textarea
                id="first-repo-description"
                className="textarea"
                rows={3}
                maxLength={4000}
                placeholder="What shared project knowledge will this Main Brain govern?"
                value={newRepoDescription}
                onChange={(e) => setNewRepoDescription(e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={!newRepoName.trim() || creatingRepo}
            >
              <Plus size={15} strokeWidth={2} aria-hidden="true" />
              <span>{creatingRepo ? 'Initializing Main Brain...' : 'Create Main Brain'}</span>
            </button>
          </form>

          <div className="banner banner-info">
            <GitBranch size={15} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <span>
              Creating a Main Brain initializes its protected root branch (<code className="mono-xs">v1.0</code>).
              You can branch AI Variants for Claude, ChatGPT, Gemini, or Ollama next.
            </span>
          </div>
        </main>
      </div>
    );
  }

  const activeViewNode = (() => {
    switch (activeNav) {
      case 'explorer':
        return (
          <ExplorerView
            overview={overview}
            selectedBranchId={selectedBranchId}
            onSelectBranch={setSelectedBranchId}
            memories={memories}
            workingChanges={workingChanges}
            actorIdentity={actorIdentity}
            onOpenNewBranch={() => setShowNewBranchModal(true)}
            onOpenDiff={handleOpenDiff}
            onSyncBranch={handleSyncBranch}
            onChangeSyncMode={handleChangeSyncMode}
            onRollback={handleRollback}
            onStageQuickMemory={handleStageQuickMemory}
            onNavigate={setActiveNav}
          />
        );
      case 'memories':
        return (
          <MemoriesView
            overview={overview}
            selectedBranchId={selectedBranchId}
            onSelectBranch={setSelectedBranchId}
            memories={memories}
            workingChanges={workingChanges}
            globalSearchQuery={globalSearchQuery}
            onGlobalSearchChange={setGlobalSearchQuery}
            actorIdentity={actorIdentity}
            onRefresh={refreshAll}
            onOpenDiff={handleOpenDiff}
            onOpenNewBranch={() => setShowNewBranchModal(true)}
            onNotify={notify}
            onError={notifyError}
          />
        );
      case 'checkpoints':
        return (
          <CheckpointsView
            overview={overview}
            selectedBranchId={selectedBranchId}
            onSelectBranch={setSelectedBranchId}
            actorIdentity={actorIdentity}
            onRollback={handleRollback}
            onOpenDiff={handleOpenDiff}
            onNavigate={setActiveNav}
          />
        );
      case 'audit':
        return (
          <AuditTrailView
            overview={overview}
            selectedBranchId={selectedBranchId}
            onError={notifyError}
          />
        );
      case 'mcp':
        return (
          <McpConnectionsView
            overview={overview}
            serverEndpoint={serverEndpoint}
            serverHealthy={serverHealthy}
            onTestConnection={handleTestConnection}
          />
        );
      case 'settings':
        return (
          <SettingsView
            overview={overview}
            repositories={repositories}
            serverEndpoint={serverEndpoint}
            serverHealthy={serverHealthy}
            actorIdentity={actorIdentity}
            onActorIdentityChange={handleActorIdentityChange}
            onTokenUpdated={handleTokenUpdated}
            onOpenNewRepo={() => setShowNewRepoModal(true)}
            onNotify={notify}
            onError={notifyError}
          />
        );
    }
  })();

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <Sidebar
        activeNav={activeNav}
        onSelectNav={setActiveNav}
        repositories={repositories}
        activeRepository={overview.repository}
        onSelectRepository={handleSelectRepository}
        onOpenNewRepo={() => setShowNewRepoModal(true)}
        totalMemories={sidebarMetrics.totalMemories}
        estimatedBytes={sidebarMetrics.estimatedBytes}
        serverHealthy={serverHealthy}
        serverEndpoint={serverEndpoint}
      />

      <div className="app-main-col">
        <TopBar
          searchQuery={globalSearchQuery}
          onSearchChange={setGlobalSearchQuery}
          onSearchSubmit={handleGlobalSearchSubmit}
          repositories={repositories}
          activeRepository={overview.repository}
          onSelectRepository={handleSelectRepository}
          onOpenNewRepo={() => setShowNewRepoModal(true)}
          onOpenNewBranch={() => setShowNewBranchModal(true)}
          onRefresh={refreshAll}
          refreshing={refreshing}
          authError={authError}
          hasToken={hasToken}
          onOpenSettings={() => setActiveNav('settings')}
          actorIdentity={actorIdentity}
        />

        {authError && (
          <div className="auth-banner" role="alert">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldAlert size={16} strokeWidth={1.75} style={{ color: 'var(--danger)', flexShrink: 0 }} aria-hidden="true" />
              <span className="body-sm">
                Authentication required (401). Paste token from <code className="mono-xs">mum token</code>:
              </span>
            </div>
            <form className="auth-banner-form" onSubmit={handleInlineTokenSubmit}>
              <label htmlFor="inline-auth-token" className="visually-hidden">
                API Token
              </label>
              <input
                id="inline-auth-token"
                type="password"
                className="input mono-xs"
                style={{ width: 220, padding: '5px 10px' }}
                placeholder="Paste BRAIN_API_TOKEN..."
                value={inlineToken}
                onChange={(e) => setInlineToken(e.target.value)}
                required
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={!inlineToken.trim() || savingToken}
              >
                {savingToken ? 'Retrying...' : 'Save & Retry'}
              </button>
            </form>
          </div>
        )}

        {activeNav === 'explorer' ? (
          <div className="app-content">
            <React.Fragment key={overview.repository.id}>{activeViewNode}</React.Fragment>
          </div>
        ) : (
          <main id="main-content" className="app-content">
            <React.Fragment key={overview.repository.id}>{activeViewNode}</React.Fragment>
          </main>
        )}
      </div>

      <DiffViewerModal
        diff={diffReport}
        onClose={() => setDiffReport(null)}
        onMerge={handleMerge}
      />

      <CreateMainBrainModal
        open={showNewRepoModal}
        onClose={() => setShowNewRepoModal(false)}
        onCreate={handleCreateMainBrain}
      />

      <CreateBranchModal
        open={showNewBranchModal}
        mainCheckpoints={mainCheckpoints}
        onClose={() => setShowNewBranchModal(false)}
        onCreate={handleCreateBranch}
      />

      <div className="toast-region" aria-live="polite" aria-relevant="additions removals">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast toast--${toast.tone}`}
            role={toast.tone === 'danger' ? 'alert' : 'status'}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              {toast.tone === 'success' && (
                <CheckCircle2 size={16} strokeWidth={1.75} style={{ color: 'var(--success)', flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              )}
              {toast.tone === 'warning' && (
                <AlertTriangle size={16} strokeWidth={1.75} style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              )}
              {toast.tone === 'danger' && (
                <ShieldAlert size={16} strokeWidth={1.75} style={{ color: 'var(--danger)', flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              )}
              {toast.tone === 'info' && (
                <Info size={16} strokeWidth={1.75} style={{ color: 'var(--connection)', flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              )}
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              style={{ width: 24, height: 24 }}
              aria-label="Dismiss notification"
              onClick={() => dismissToast(toast.id)}
            >
              <X size={14} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
