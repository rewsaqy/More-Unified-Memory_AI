import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BrainCircuit,
  Cable,
  Check,
  ChevronDown,
  Database,
  Folder,
  Network,
  Plus,
  ScrollText,
  Settings,
} from 'lucide-react';
import type { MainBrain, NavSection } from '../types';
import { formatBytes } from '../utils/format';

export interface SidebarProps {
  activeNav: NavSection;
  onSelectNav: (section: NavSection) => void;
  repositories: MainBrain[];
  activeRepository: MainBrain;
  onSelectRepository: (repoId: string) => void;
  onOpenNewRepo: () => void;
  totalMemories: number;
  estimatedBytes: number;
  serverHealthy: boolean | null;
  serverEndpoint: string;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  Icon: React.ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean }>;
}> = [
  { id: 'explorer', label: 'Neuron Link', Icon: Network },
  { id: 'memories', label: 'Memories', Icon: Database },
  { id: 'checkpoints', label: 'Checkpoints', Icon: BookmarkCheck },
  { id: 'audit', label: 'Audit Trail', Icon: ScrollText },
  { id: 'mcp', label: 'MCP Connections', Icon: Cable },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

const MEMORY_BUDGET_BYTES = 512 * 1024; // 512 KB visual reference budget

export const Sidebar: React.FC<SidebarProps> = ({
  activeNav,
  onSelectNav,
  repositories,
  activeRepository,
  onSelectRepository,
  onOpenNewRepo,
  totalMemories,
  estimatedBytes,
  serverHealthy,
  serverEndpoint,
}) => {
  const [repoMenuOpen, setRepoMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!repoMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setRepoMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRepoMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [repoMenuOpen]);

  const usagePct = Math.min(
    100,
    Math.max(estimatedBytes > 0 ? 4 : 0, (estimatedBytes / MEMORY_BUDGET_BYTES) * 100)
  );
  const healthDotClass =
    serverHealthy === true
      ? 'status-dot--success'
      : serverHealthy === false
        ? 'status-dot--danger'
        : 'status-dot--warning';
  const healthLabel =
    serverHealthy === true
      ? 'Server online'
      : serverHealthy === false
        ? 'Server offline'
        : 'Checking server status';

  return (
    <aside className="sidebar" aria-label="Workspace">
      <div className="sidebar-top">
        <div className="sidebar-brand">
          <div className="sidebar-brand-icon" aria-hidden="true">
            <BrainCircuit size={20} strokeWidth={1.75} />
          </div>
          <div className="sidebar-brand-meta">
            <div className="sidebar-brand-title-row">
              <span className="headline-md">MUM</span>
              <span className="sidebar-version-pill tabular-nums">
                {activeRepository.current_version}
              </span>
            </div>
            <span className="label-sm text-secondary truncate">More Unified Memory AI</span>
          </div>
        </div>

        <nav aria-label="Primary" className="sidebar-nav">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const isActive = activeNav === id;
            return (
              <button
                key={id}
                type="button"
                className="sidebar-nav-item"
                aria-current={isActive ? 'page' : undefined}
                title={label}
                onClick={() => onSelectNav(id)}
              >
                <Icon size={18} strokeWidth={1.75} aria-hidden={true} />
                <span className="sidebar-nav-label truncate">{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="sidebar-footer">
        <div className="card sidebar-project-card" ref={menuWrapRef}>
          <span className="label-sm text-secondary">Project</span>
          <button
            type="button"
            className="sidebar-project-trigger"
            aria-expanded={repoMenuOpen}
            aria-haspopup="menu"
            onClick={() => setRepoMenuOpen((v) => !v)}
          >
            <div className="sidebar-project-info">
              <Folder size={17} strokeWidth={1.75} className="text-secondary" aria-hidden="true" />
              <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <span className="title-sm truncate">{activeRepository.name}</span>
                <span className="mono-xs text-secondary tabular-nums">
                  {activeRepository.current_version}
                </span>
              </div>
            </div>
            <ChevronDown
              size={16}
              strokeWidth={1.75}
              className="text-secondary sidebar-project-chevron"
              aria-hidden="true"
            />
          </button>

          {repoMenuOpen && (
            <div className="popover-menu popover-menu--up" role="menu" aria-label="Switch Main Brain">
              {repositories.map((repo) => {
                const selected = repo.id === activeRepository.id;
                return (
                  <button
                    key={repo.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    className={`popover-item ${selected ? 'popover-item--active' : ''}`}
                    onClick={() => {
                      setRepoMenuOpen(false);
                      onSelectRepository(repo.id);
                    }}
                  >
                    <span className="truncate">{repo.name}</span>
                    <span
                      className="mono-xs tabular-nums"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      {repo.current_version}
                      {selected && <Check size={13} strokeWidth={2} aria-hidden="true" />}
                    </span>
                  </button>
                );
              })}
              <div className="popover-divider" />
              <button
                type="button"
                role="menuitem"
                className="popover-item"
                style={{ color: 'var(--primary-glow)' }}
                onClick={() => {
                  setRepoMenuOpen(false);
                  onOpenNewRepo();
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Plus size={14} strokeWidth={2} aria-hidden="true" />
                  New Main Brain
                </span>
              </button>
            </div>
          )}
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="label-sm text-secondary">Memory Usage</span>
            <span className="mono-xs text-muted tabular-nums">{totalMemories} items</span>
          </div>
          <div className="mono-sm tabular-nums">
            {formatBytes(estimatedBytes)}{' '}
            <span className="text-secondary">/ 512 KB</span>
          </div>
          <div
            className="sidebar-usage-bar"
            role="progressbar"
            aria-label="Estimated memory footprint"
            aria-valuenow={Math.round(usagePct)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="sidebar-usage-fill" style={{ width: `${usagePct}%` }} />
          </div>
        </div>

        <div className="sidebar-server-status">
          <span
            className={`status-dot ${healthDotClass}`}
            role="status"
            aria-label={healthLabel}
          />
          <span className="mono-xs text-secondary tabular-nums truncate">
            Server: {serverEndpoint}
          </span>
        </div>
      </div>
    </aside>
  );
};
