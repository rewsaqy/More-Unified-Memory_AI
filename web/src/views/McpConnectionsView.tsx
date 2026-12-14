import React, { useMemo, useRef, useState } from 'react';
import {
  Cable,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  Lock,
  Shield,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import type { RepoOverview } from '../types';

export interface McpConnectionsViewProps {
  overview: RepoOverview;
  serverEndpoint: string;
  serverHealthy: boolean | null;
  onTestConnection: () => Promise<void>;
}

interface McpClientPreset {
  id: 'claude' | 'cursor' | 'gemini' | 'source';
  name: string;
  subtitle: string;
  configPath: string;
  mode: 'cli' | 'source';
  description: string;
  accentHex: string;
}

const CLIENT_PRESETS: McpClientPreset[] = [
  {
    id: 'claude',
    name: 'Claude Desktop & Code',
    subtitle: 'stdio • Installed CLI',
    configPath: 'claude_desktop_config.json / .mcp.json',
    mode: 'cli',
    description:
      'Connect Claude to Main Brain read-only context and its isolated AI Variant branch over local stdio.',
    accentHex: '#F97316',
  },
  {
    id: 'cursor',
    name: 'Cursor / Windsurf',
    subtitle: 'stdio • Installed CLI',
    configPath: '.cursor/mcp.json',
    mode: 'cli',
    description:
      'Expose the 14 least-privilege memory tools inside IDE agent sessions with automatic secret scrubbing.',
    accentHex: '#10B981',
  },
  {
    id: 'gemini',
    name: 'Gemini CLI',
    subtitle: 'stdio • Installed CLI',
    configPath: '~/.gemini/settings.json',
    mode: 'cli',
    description:
      'Share versioned architecture constraints and stage variant memories directly from terminal workflows.',
    accentHex: '#3B82F6',
  },
  {
    id: 'source',
    name: 'Source Checkout (Dev)',
    subtitle: 'stdio • Node.js 22.16+',
    configPath: 'Direct TypeScript execution (no global install)',
    mode: 'source',
    description:
      'Run the MCP server directly from a cloned repository using Node native TypeScript stripping.',
    accentHex: '#8B5CF6',
  },
];

interface McpToolSpec {
  name: string;
  badge: string;
  variant: 'success' | 'connection' | 'warning' | 'muted';
  summary: string;
}

const MCP_ALLOWLIST_TOOLS: McpToolSpec[] = [
  {
    name: 'list_main_brains',
    badge: 'Read',
    variant: 'success',
    summary: 'List all Main Brain repositories and their active version tags.',
  },
  {
    name: 'list_ai_variants',
    badge: 'Read',
    variant: 'success',
    summary: 'Inspect AI Variants, sync modes, and effective/delta counts for a repository.',
  },
  {
    name: 'create_ai_variant',
    badge: 'Branch',
    variant: 'connection',
    summary: 'Create a new isolated AI Variant branched from Main Brain.',
  },
  {
    name: 'read_memory',
    badge: 'Read',
    variant: 'success',
    summary: 'Read a single memory by topic_key wrapped in <untrusted_memory_data>.',
  },
  {
    name: 'list_memories',
    badge: 'Read',
    variant: 'success',
    summary: 'Resolve effective memories (Working Context -> Delta -> Base) for a branch.',
  },
  {
    name: 'search_memories',
    badge: 'Read',
    variant: 'success',
    summary: 'Run ranked SQLite FTS5 full-text search across an AI Variant context.',
  },
  {
    name: 'stage_memory',
    badge: 'Draft',
    variant: 'connection',
    summary: 'Stage an Add, Update, or Archive mutation in AI Working Context (non-Main only).',
  },
  {
    name: 'unstage_memory',
    badge: 'Draft',
    variant: 'connection',
    summary: 'Discard an uncommitted staged mutation from AI Working Context.',
  },
  {
    name: 'commit_checkpoint',
    badge: 'Commit',
    variant: 'warning',
    summary: 'Commit staged Working Context entries into an immutable Memory Checkpoint.',
  },
  {
    name: 'acquire_memory_lock',
    badge: '30m TTL',
    variant: 'warning',
    summary: 'Claim a 30-minute cooperative edit lock on a topic_key for a variant branch.',
  },
  {
    name: 'release_memory_lock',
    badge: 'Unlock',
    variant: 'muted',
    summary: 'Release an active Memory Edit Lock held by the calling branch.',
  },
  {
    name: 'diff_branch',
    badge: 'Diff',
    variant: 'success',
    summary: 'Compute a read-only 3-way semantic diff against Main Brain.',
  },
  {
    name: 'rollback_branch',
    badge: 'Rollback',
    variant: 'warning',
    summary: 'Move an AI Variant head pointer back to a previous Memory Checkpoint.',
  },
  {
    name: 'sync_branch',
    badge: 'Sync',
    variant: 'connection',
    summary: 'Advance an AI Variant base pointer to inherit newer Main Brain checkpoints.',
  },
];

const SECURITY_INVARIANTS = [
  {
    title: '1. Zero Direct Write to Main',
    body: 'AI clients can never mutate Main Brain directly. Only human Selective Merge updates Main.',
  },
  {
    title: '2. Strict Branch Isolation',
    body: 'Each variant reads strictly Working Context -> Delta -> Base without cross-branch leaks.',
  },
  {
    title: '3. Prompt Injection Guard',
    body: 'All MCP read responses wrap payloads in <untrusted_memory_data> with a 64 KB unit cap.',
  },
  {
    title: '4. Secret Redaction',
    body: 'API keys, bearer tokens, and private keys are automatically scrubbed to [REDACTED].',
  },
  {
    title: '5. Immutable Audit & Soft-Delete',
    body: 'Deletes archive records rather than erasing them; every action writes to Audit Trail.',
  },
  {
    title: '6. Least-Privilege MCP',
    body: 'Selective Merge and Main Brain creation are Web UI / REST human-only and never exposed to MCP.',
  },
];

const CLI_SNIPPET = JSON.stringify(
  {
    mcpServers: {
      mum: {
        command: 'mum',
        args: ['mcp'],
      },
    },
  },
  null,
  2
);

const SOURCE_SNIPPET = JSON.stringify(
  {
    mcpServers: {
      mum: {
        command: 'node',
        args: ['--experimental-strip-types', '<absolute-path-to-repo>/src/mcp/mcp-server.ts'],
        env: { BRAIN_DB_PATH: '<absolute-path-to-brain.db>' },
      },
    },
  },
  null,
  2
);

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const McpConnectionsView: React.FC<McpConnectionsViewProps> = ({
  overview,
  serverEndpoint,
  serverHealthy,
  onTestConnection,
}) => {
  const snippetTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<McpClientPreset['id']>('claude');
  const [snippetMode, setSnippetMode] = useState<'cli' | 'source'>('cli');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expandedTool, setExpandedTool] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  const selectedPreset = useMemo(
    () => CLIENT_PRESETS.find((p) => p.id === selectedPresetId) ?? CLIENT_PRESETS[0],
    [selectedPresetId]
  );

  const activeSnippet = snippetMode === 'cli' ? CLI_SNIPPET : SOURCE_SNIPPET;
  const variantCount = overview.branches.filter((b) => !b.is_main).length;

  const triggerCopy = async (key: string, text: string) => {
    const ok = await copyText(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1600);
    }
  };

  const handleTest = async () => {
    if (testing) return;
    setTesting(true);
    try {
      await onTestConnection();
    } finally {
      setTesting(false);
    }
  };

  const handleSnippetTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let next = idx;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') next = idx === 0 ? 1 : 0;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = 1;
    else return;
    e.preventDefault();
    setSnippetMode(next === 0 ? 'cli' : 'source');
    snippetTabRefs.current[next]?.focus();
  };

  const renderPresetIcon = (id: McpClientPreset['id']) => {
    switch (id) {
      case 'claude':
        return <Sparkles size={18} aria-hidden="true" />;
      case 'cursor':
        return <Cpu size={18} aria-hidden="true" />;
      case 'gemini':
        return <Zap size={18} aria-hidden="true" />;
      case 'source':
        return <Terminal size={18} aria-hidden="true" />;
    }
  };

  return (
    <div className="view-shell">
      <div className="view-main">
        <div className="view-header">
          <div className="view-header-title">
            <div className="view-header-icon">
              <Cable size={20} aria-hidden="true" />
            </div>
            <div>
              <h1 className="headline-lg">MCP Connections</h1>
              <p className="body-sm text-secondary">
                Connect local MUM memory tools to AI clients over Model Context Protocol
              </p>
            </div>
          </div>

          <div className="view-header-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={testing}
              onClick={handleTest}
            >
              <Zap size={15} aria-hidden="true" />
              <span>{testing ? 'Checking...' : 'Test Connection'}</span>
            </button>
          </div>
        </div>

        <div className="view-body">
          {/* Local Endpoint Status Banner */}
          <section
            aria-label="Local MCP Server status"
            className="card-surface"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span
                  className={`status-dot ${
                    serverHealthy === true
                      ? 'status-dot--success'
                      : serverHealthy === false
                        ? 'status-dot--danger'
                        : 'status-dot--muted'
                  }`}
                  role="status"
                  aria-label={
                    serverHealthy === true
                      ? 'Server online'
                      : serverHealthy === false
                        ? 'Server offline'
                        : 'Checking server status'
                  }
                />
                <span className="title-sm">Local MCP Server &amp; REST API</span>
                <span className="badge badge-connection mono">mum mcp (stdio)</span>
                <span className="badge badge-muted mono tabular-nums">
                  {variantCount} AI {variantCount === 1 ? 'Variant' : 'Variants'}
                </span>
              </div>
              <span className="mono-sm text-secondary tabular-nums">
                REST: http://{serverEndpoint} (Bearer token) • MCP: stdio • Repo:{' '}
                {overview.repository.name} ({overview.repository.current_version})
              </span>
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void triggerCopy('endpoint', `http://${serverEndpoint}`)}
            >
              {copiedKey === 'endpoint' ? (
                <Check size={14} aria-hidden="true" />
              ) : (
                <Copy size={14} aria-hidden="true" />
              )}
              <span>{copiedKey === 'endpoint' ? 'Copied' : 'Copy Endpoint'}</span>
            </button>
          </section>

          {/* AI Client Setup Presets (2x2 Grid) */}
          <section aria-label="AI client configurations" className="diff-grid">
            {CLIENT_PRESETS.map((preset) => {
              const selected = preset.id === selectedPreset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className="card-interactive"
                  style={{
                    textAlign: 'left',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                    padding: 16,
                    background: selected ? 'var(--surface-card)' : 'var(--surface)',
                    borderColor: selected ? preset.accentHex : 'var(--border-subtle)',
                  }}
                  onClick={() => {
                    setSelectedPresetId(preset.id);
                    setSnippetMode(preset.mode);
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                      <div
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 'var(--radius-default)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          background: `${preset.accentHex}22`,
                          border: `1px solid ${preset.accentHex}55`,
                          color: preset.accentHex,
                        }}
                      >
                        {renderPresetIcon(preset.id)}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                        <span className="title-sm truncate">{preset.name}</span>
                        <span className="mono-xs text-secondary">{preset.subtitle}</span>
                      </div>
                    </div>
                    <span
                      className={`badge ${
                        preset.mode === 'cli' ? 'badge-success' : 'badge-connection'
                      }`}
                    >
                      {preset.mode === 'cli' ? 'CLI' : 'Source'}
                    </span>
                  </div>
                  <p className="body-sm text-secondary">{preset.description}</p>
                </button>
              );
            })}
          </section>

          {/* Copy-Ready MCP Config JSON */}
          <section
            aria-label="MCP client JSON configuration"
            className="card-surface"
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <h2 className="title-sm">Client Config (mcpServers)</h2>
                <span className="mono-xs text-secondary">
                  {selectedPreset.name} — {selectedPreset.configPath}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div className="tablist" role="tablist" aria-label="Config snippet format">
                  <button
                    ref={(el) => {
                      snippetTabRefs.current[0] = el;
                    }}
                    type="button"
                    role="tab"
                    id="mcp-tab-cli"
                    className="tab"
                    aria-selected={snippetMode === 'cli'}
                    tabIndex={snippetMode === 'cli' ? 0 : -1}
                    onClick={() => setSnippetMode('cli')}
                    onKeyDown={(e) => handleSnippetTabKeyDown(e, 0)}
                  >
                    Installed CLI
                  </button>
                  <button
                    ref={(el) => {
                      snippetTabRefs.current[1] = el;
                    }}
                    type="button"
                    role="tab"
                    id="mcp-tab-source"
                    className="tab"
                    aria-selected={snippetMode === 'source'}
                    tabIndex={snippetMode === 'source' ? 0 : -1}
                    onClick={() => setSnippetMode('source')}
                    onKeyDown={(e) => handleSnippetTabKeyDown(e, 1)}
                  >
                    Source Checkout
                  </button>
                </div>

                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void triggerCopy('json', activeSnippet)}
                >
                  {copiedKey === 'json' ? (
                    <Check size={14} aria-hidden="true" />
                  ) : (
                    <Copy size={14} aria-hidden="true" />
                  )}
                  <span>{copiedKey === 'json' ? 'Copied' : 'Copy JSON'}</span>
                </button>
              </div>
            </div>

            <div
              role="tabpanel"
              aria-labelledby={snippetMode === 'cli' ? 'mcp-tab-cli' : 'mcp-tab-source'}
            >
              <pre className="code-block">{activeSnippet}</pre>
            </div>
          </section>

          {/* 6 Non-Negotiable Security Invariants */}
          <section
            aria-label="Security invariants"
            className="card-surface"
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Shield size={16} style={{ color: 'var(--connection)' }} aria-hidden="true" />
                <h2 className="headline-md">Security Invariants (6 Rules)</h2>
              </div>
              <span className="badge badge-success">Enforced</span>
            </div>

            <div className="diff-grid">
              {SECURITY_INVARIANTS.map((inv) => (
                <div
                  key={inv.title}
                  className="card"
                  style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                >
                  <span className="title-sm">{inv.title}</span>
                  <span className="body-sm text-secondary">{inv.body}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Right Inspector: 14 Allowlisted MCP Tools */}
      <aside className="inspector-aside" aria-label="MCP allowlist inspector">
        <div className="inspector-header">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span className="label-sm" style={{ color: 'var(--connection)' }}>
              MCP Allowlist
            </span>
            <span className="badge badge-connection">Least Privilege</span>
          </div>
          <h2 className="headline-md">14 MCP Tools</h2>
          <p className="mono-xs text-secondary">
            Transport: {snippetMode === 'cli' ? 'mum mcp (stdio)' : 'node src/mcp/mcp-server.ts'}
          </p>
        </div>

        <div className="inspector-body">
          <div
            className="card"
            style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
          >
            {MCP_ALLOWLIST_TOOLS.map((tool, idx) => {
              const isOpen = expandedTool === tool.name;
              return (
                <div
                  key={tool.name}
                  style={{
                    borderTop: idx > 0 ? '1px solid var(--border-subtle)' : undefined,
                  }}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setExpandedTool(isOpen ? null : tool.name)}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '8px 12px',
                      border: 0,
                      background: isOpen ? 'var(--surface-elevated)' : 'transparent',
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
                      {isOpen ? (
                        <ChevronDown size={13} className="text-secondary" aria-hidden="true" />
                      ) : (
                        <ChevronRight size={13} className="text-secondary" aria-hidden="true" />
                      )}
                      <span className="mono-xs truncate">{tool.name}</span>
                    </span>
                    <span className={`badge badge-${tool.variant}`}>{tool.badge}</span>
                  </button>
                  {isOpen && (
                    <p
                      className="body-sm text-secondary"
                      style={{
                        padding: '0 12px 10px 31px',
                        background: 'var(--surface-elevated)',
                      }}
                    >
                      {tool.summary}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="banner banner-info">
            <Lock size={14} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
            <span>
              <strong>Human-only actions:</strong> Selective Merge to Main Brain and Main Brain
              creation are intentionally excluded from MCP.
            </span>
          </div>
        </div>

        <div className="inspector-footer">
          <button
            type="button"
            className="btn btn-primary btn-block"
            disabled={testing}
            onClick={handleTest}
          >
            <Zap size={15} aria-hidden="true" />
            <span>{testing ? 'Pinging Local Server...' : 'Test Local Server'}</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
