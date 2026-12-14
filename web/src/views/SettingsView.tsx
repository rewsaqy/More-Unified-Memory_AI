import React, { useEffect, useId, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  Server,
  Settings as SettingsIcon,
  Shield,
  Trash2,
  User,
  Zap,
} from 'lucide-react';
import { api, clearApiToken, getApiToken, setApiToken } from '../api';
import type { MainBrain, RepoOverview } from '../types';
import { inferProvider, setSavedActorIdentity } from '../utils/format';

export interface SettingsViewProps {
  overview: RepoOverview;
  repositories: MainBrain[];
  serverEndpoint: string;
  serverHealthy: boolean | null;
  actorIdentity: string;
  onActorIdentityChange: (actor: string) => void;
  onTokenUpdated: () => Promise<void>;
  onOpenNewRepo: () => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown) => void;
}

const GUARDRAILS = [
  {
    title: '1. Zero Direct Write to Main',
    desc: 'Main Brain updates only via human-approved Selective Merge.',
  },
  {
    title: '2. Strict Branch Isolation',
    desc: 'AI Variants read Working Context -> Delta -> Base only.',
  },
  {
    title: '3. Prompt Injection Guard',
    desc: 'Memory reads wrapped in <untrusted_memory_data> with 64 KB cap.',
  },
  {
    title: '4. Secret Redaction',
    desc: 'API keys, bearer tokens, and passwords scrubbed to [REDACTED].',
  },
  {
    title: '5. Immutable Audit & Soft-Delete',
    desc: 'No hard deletes; archived memories remain auditable forever.',
  },
  {
    title: '6. 14-Tool MCP Least Privilege',
    desc: 'Selective Merge and Main Brain creation remain Web UI / REST human-only.',
  },
];

function maskToken(token: string | null): string {
  if (!token) return 'Not configured';
  if (token.length <= 8) return '••••••••';
  return `••••••••${token.slice(-6)}`;
}

const kvRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  overview,
  repositories,
  serverEndpoint,
  serverHealthy,
  actorIdentity,
  onActorIdentityChange,
  onTokenUpdated,
  onOpenNewRepo,
  onNotify,
  onError,
}) => {
  const tokenInputId = useId();
  const actorInputId = useId();

  const [currentToken, setCurrentToken] = useState<string | null>(() => getApiToken());
  const [tokenDraft, setTokenDraft] = useState('');
  const [showTokenInput, setShowTokenInput] = useState(false);
  const [savingToken, setSavingToken] = useState(false);

  const [testingConn, setTestingConn] = useState(false);
  const [testSummary, setTestSummary] = useState<string | null>(null);

  const [actorDraft, setActorDraft] = useState(actorIdentity);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  useEffect(() => {
    setActorDraft(actorIdentity);
  }, [actorIdentity]);

  const aiVariants = overview.branches.filter((b) => !b.is_main);

  const handleSaveToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tokenDraft.trim();
    if (!cleaned || savingToken) return;
    setSavingToken(true);
    try {
      setApiToken(cleaned);
      setCurrentToken(cleaned);
      setTokenDraft('');
      await onTokenUpdated();
      onNotify('Saved API bearer token and refreshed workspace.');
    } catch (err) {
      onError(err);
    } finally {
      setSavingToken(false);
    }
  };

  const handleClearToken = async () => {
    if (savingToken) return;
    setSavingToken(true);
    try {
      clearApiToken();
      setCurrentToken(null);
      setTokenDraft('');
      await onTokenUpdated();
      onNotify('Cleared local API bearer token.');
    } catch (err) {
      onError(err);
    } finally {
      setSavingToken(false);
    }
  };

  const handleTestConnection = async () => {
    if (testingConn) return;
    setTestingConn(true);
    setTestSummary(null);
    const start = performance.now();
    try {
      const health = await api.health();
      const repos = await api.listRepositories();
      const ms = Math.max(1, Math.round(performance.now() - start));
      const summary = `Healthy (${health.service}) • Auth OK • ${repos.repositories.length} repos • ${ms}ms`;
      setTestSummary(summary);
      onNotify(`Connection verified in ${ms}ms.`);
    } catch (err) {
      setTestSummary(null);
      onError(err);
    } finally {
      setTestingConn(false);
    }
  };

  const handleSaveActor = (e: React.FormEvent) => {
    e.preventDefault();
    const next = actorDraft.trim();
    if (!next) return;
    setSavedActorIdentity(next);
    onActorIdentityChange(next);
    onNotify(`Default actor identity set to '${next}'.`);
  };

  const handleCopyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      window.setTimeout(() => {
        setCopiedCmd((prev) => (prev === cmd ? null : prev));
      }, 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div className="view-shell">
      <div className="view-main">
        <div className="view-header">
          <div className="view-header-title">
            <div className="view-header-icon">
              <SettingsIcon size={20} aria-hidden="true" />
            </div>
            <div>
              <h1 className="headline-lg">Settings</h1>
              <p className="body-sm text-secondary">
                Configure API authentication, workspace identity, and local runtime guardrails
              </p>
            </div>
          </div>

          <div className="view-header-actions">
            <button type="button" className="btn btn-primary" onClick={onOpenNewRepo}>
              <Plus size={15} aria-hidden="true" />
              <span>New Main Brain</span>
            </button>
          </div>
        </div>

        <div className="view-body">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 860 }}>
            {/* API Token Authentication */}
            <section
              aria-label="API Token Authentication"
              className="card-surface"
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <KeyRound size={16} style={{ color: 'var(--connection)' }} aria-hidden="true" />
                  <h2 className="headline-md">API Token Authentication</h2>
                </div>
                <span
                  className={`badge mono ${currentToken ? 'badge-success' : 'badge-warning'}`}
                >
                  {currentToken ? `Configured (${maskToken(currentToken)})` : 'Not Set'}
                </span>
              </div>

              <p className="body-sm text-secondary">
                Stored locally in <code className="mono-xs">localStorage (mum.apiToken)</code> and
                sent as <code className="mono-xs">Authorization: Bearer</code> on local REST API
                requests.
              </p>

              <form
                onSubmit={handleSaveToken}
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <div className="field">
                  <label htmlFor={tokenInputId} className="field-label">
                    BRAIN_API_TOKEN
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      id={tokenInputId}
                      className="input mono"
                      style={{ flex: 1 }}
                      type={showTokenInput ? 'text' : 'password'}
                      autoComplete="off"
                      placeholder="Paste bearer token from `mum token`..."
                      value={tokenDraft}
                      onChange={(e) => setTokenDraft(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-icon btn-secondary"
                      aria-label={showTokenInput ? 'Hide token' : 'Show token'}
                      onClick={() => setShowTokenInput((v) => !v)}
                    >
                      {showTokenInput ? (
                        <EyeOff size={15} aria-hidden="true" />
                      ) : (
                        <Eye size={15} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={!tokenDraft.trim() || savingToken}
                  >
                    <KeyRound size={14} aria-hidden="true" />
                    <span>{savingToken ? 'Saving...' : 'Save Token'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={testingConn}
                    onClick={() => void handleTestConnection()}
                  >
                    <Zap size={14} aria-hidden="true" />
                    <span>{testingConn ? 'Testing...' : 'Test Connection'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={!currentToken || savingToken}
                    onClick={() => void handleClearToken()}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Clear Token</span>
                  </button>
                </div>
              </form>

              {testSummary && (
                <div className="banner banner-success mono-xs tabular-nums" role="status">
                  <Check size={14} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
                  <span>{testSummary}</span>
                </div>
              )}

              <div className="diff-grid">
                <div className="card" style={kvRowStyle}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span className="label-sm text-secondary">Print Active Token</span>
                    <code className="mono-sm">mum token</code>
                  </div>
                  <button
                    type="button"
                    className="btn btn-icon btn-secondary"
                    aria-label="Copy mum token command"
                    onClick={() => void handleCopyCommand('mum token')}
                  >
                    {copiedCmd === 'mum token' ? (
                      <Check size={14} aria-hidden="true" />
                    ) : (
                      <Copy size={14} aria-hidden="true" />
                    )}
                  </button>
                </div>

                <div className="card" style={kvRowStyle}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span className="label-sm text-secondary">Rotate Bearer Token</span>
                    <code className="mono-sm">mum token --rotate</code>
                  </div>
                  <button
                    type="button"
                    className="btn btn-icon btn-secondary"
                    aria-label="Copy mum token --rotate command"
                    onClick={() => void handleCopyCommand('mum token --rotate')}
                  >
                    {copiedCmd === 'mum token --rotate' ? (
                      <Check size={14} aria-hidden="true" />
                    ) : (
                      <Copy size={14} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            </section>

            {/* Workspace Preferences */}
            <section
              aria-label="Workspace Preferences"
              className="card-surface"
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <User size={16} style={{ color: 'var(--connection)' }} aria-hidden="true" />
                <h2 className="headline-md">Workspace Preferences</h2>
              </div>

              <form onSubmit={handleSaveActor}>
                <div className="field">
                  <label htmlFor={actorInputId} className="field-label">
                    Default Actor Identity (recorded in Checkpoints, Merges &amp; Audit Trail)
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      id={actorInputId}
                      className="input mono"
                      style={{ flex: 1 }}
                      type="text"
                      maxLength={120}
                      placeholder="e.g. local-user or alice@architect"
                      value={actorDraft}
                      onChange={(e) => setActorDraft(e.target.value)}
                      required
                    />
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={!actorDraft.trim() || actorDraft.trim() === actorIdentity}
                    >
                      Save Identity
                    </button>
                  </div>
                </div>
              </form>
            </section>

            {/* Server & Runtime Info */}
            <section
              aria-label="Local-First Runtime"
              className="card-surface"
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Server size={16} style={{ color: 'var(--connection)' }} aria-hidden="true" />
                  <h2 className="headline-md">Local-First Runtime</h2>
                </div>
                <span className="badge badge-connection mono">
                  Node.js 22.16+ • node:sqlite • Express 5
                </span>
              </div>

              <div className="diff-grid">
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="label-sm text-secondary">REST Server Endpoint</span>
                  <span className="mono-sm tabular-nums">{serverEndpoint}</span>
                </div>
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="label-sm text-secondary">Local Storage</span>
                  <span className="mono-sm">~/.mum (mum CLI default; MUM_HOME overrides)</span>
                </div>
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="label-sm text-secondary">Active Main Brain</span>
                  <span className="mono-sm truncate">
                    {overview.repository.name} ({overview.repository.current_version})
                  </span>
                </div>
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="label-sm text-secondary">Repository ID</span>
                  <span className="mono-xs text-secondary truncate">
                    {overview.repository.id}
                  </span>
                </div>
              </div>
            </section>

            {/* Security Guardrails (6 Rules) */}
            <section
              aria-label="Security Guardrails"
              className="card-surface"
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div style={kvRowStyle}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Shield size={16} style={{ color: 'var(--connection)' }} aria-hidden="true" />
                  <h2 className="headline-md">Security Guardrails (6 Rules)</h2>
                </div>
                <span className="badge badge-success">Enforced</span>
              </div>
              <div className="diff-grid">
                {GUARDRAILS.map((rule) => (
                  <div
                    key={rule.title}
                    className="card"
                    style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                  >
                    <span className="title-sm">{rule.title}</span>
                    <span className="body-sm text-secondary">{rule.desc}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* Right Sidebar — Environment Summary */}
      <aside className="inspector-aside" aria-label="Environment summary">
        <div className="inspector-header">
          <div style={kvRowStyle}>
            <span className="label-sm" style={{ color: 'var(--connection)' }}>
              Environment
            </span>
            <span
              className={`badge ${
                serverHealthy === true
                  ? 'badge-success'
                  : serverHealthy === false
                    ? 'badge-danger'
                    : 'badge-muted'
              }`}
            >
              {serverHealthy === true
                ? 'Online'
                : serverHealthy === false
                  ? 'Offline'
                  : 'Checking'}
            </span>
          </div>
          <h2 className="headline-md">MUM Local Daemon</h2>
          <p className="mono-xs text-secondary tabular-nums">
            {serverEndpoint} • Local-First
          </p>
        </div>

        <div className="inspector-body">
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="title-sm">Workspace Summary</span>
            <div style={kvRowStyle}>
              <span className="body-sm text-secondary">Main Brains</span>
              <span className="mono-xs tabular-nums">{repositories.length}</span>
            </div>
            <div style={kvRowStyle}>
              <span className="body-sm text-secondary">AI Variants</span>
              <span className="mono-xs tabular-nums">{aiVariants.length}</span>
            </div>
            <div style={kvRowStyle}>
              <span className="body-sm text-secondary">Checkpoints</span>
              <span className="mono-xs tabular-nums">{overview.checkpoints.length}</span>
            </div>
            <div style={kvRowStyle}>
              <span className="body-sm text-secondary">Active Locks</span>
              <span className="mono-xs tabular-nums">{overview.locks.length}</span>
            </div>
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="title-sm">Connected AI Variants</span>
            {aiVariants.length === 0 ? (
              <p className="body-sm text-secondary">
                No AI Variants yet. Create one from Neuron Link or the top bar.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {aiVariants.map((branch) => {
                  const provider = inferProvider(branch.name, branch.role_description);
                  return (
                    <div key={branch.id} style={kvRowStyle}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          minWidth: 0,
                        }}
                      >
                        <span
                          className="status-dot"
                          style={{ backgroundColor: provider.hex }}
                          aria-hidden="true"
                        />
                        <span className="body-sm truncate">{branch.name}</span>
                      </span>
                      <span className="badge badge-muted">{branch.sync_mode}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="inspector-footer">
          <button type="button" className="btn btn-secondary btn-block" onClick={onOpenNewRepo}>
            <Database size={15} aria-hidden="true" />
            <span>Create Main Brain</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
