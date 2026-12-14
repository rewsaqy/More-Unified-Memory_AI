import React, { useEffect, useRef, useState } from 'react';
import {
  BrainCircuit,
  Check,
  ChevronDown,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { MainBrain } from '../types';

export interface TopBarProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSearchSubmit: (q: string) => void;
  repositories: MainBrain[];
  activeRepository: MainBrain;
  onSelectRepository: (repoId: string) => void;
  onOpenNewRepo: () => void;
  onOpenNewBranch: () => void;
  onRefresh: () => void;
  refreshing: boolean;
  authError: boolean;
  hasToken: boolean;
  onOpenSettings: () => void;
  actorIdentity: string;
}

export const TopBar: React.FC<TopBarProps> = ({
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  repositories,
  activeRepository,
  onSelectRepository,
  onOpenNewRepo,
  onOpenNewBranch,
  onRefresh,
  refreshing,
  authError,
  hasToken,
  onOpenSettings,
  actorIdentity,
}) => {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const repoMenuRef = useRef<HTMLDivElement>(null);
  const [repoMenuOpen, setRepoMenuOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (!repoMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (repoMenuRef.current && !repoMenuRef.current.contains(e.target as Node)) {
        setRepoMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRepoMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [repoMenuOpen]);

  const avatarInitial = (actorIdentity.trim().charAt(0) || 'U').toUpperCase();

  return (
    <header className="topbar">
      <form
        role="search"
        className="search-box"
        onSubmit={(e) => {
          e.preventDefault();
          onSearchSubmit(searchQuery);
        }}
      >
        <Search size={16} strokeWidth={1.75} aria-hidden="true" />
        <label htmlFor="global-search-input" className="visually-hidden">
          Search memory, topic, or context
        </label>
        <input
          ref={searchInputRef}
          id="global-search-input"
          type="search"
          placeholder="Search memory, topic, or context..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
        />
        <kbd className="kbd">Ctrl K</kbd>
      </form>

      <div className="topbar-right">
        <div className="topbar-repo-wrap" ref={repoMenuRef}>
          <button
            type="button"
            className="topbar-repo-pill"
            aria-expanded={repoMenuOpen}
            aria-haspopup="menu"
            onClick={() => setRepoMenuOpen((v) => !v)}
          >
            <BrainCircuit
              size={16}
              strokeWidth={1.75}
              style={{ color: 'var(--primary-glow)' }}
              aria-hidden="true"
            />
            <span className="topbar-repo-label truncate" style={{ maxWidth: 160 }}>
              {activeRepository.name}
            </span>
            <ChevronDown size={15} strokeWidth={1.75} className="text-secondary" aria-hidden="true" />
          </button>

          {repoMenuOpen && (
            <div className="popover-menu popover-menu--down" role="menu" aria-label="Select Main Brain">
              {repositories.map((repo) => {
                const isSelected = repo.id === activeRepository.id;
                return (
                  <button
                    key={repo.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    className={`popover-item ${isSelected ? 'popover-item--active' : ''}`}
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
                      {isSelected && <Check size={13} strokeWidth={2} aria-hidden="true" />}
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

        <button
          type="button"
          className="btn btn-secondary btn-icon"
          aria-label="Refresh workspace"
          title="Refresh workspace"
          disabled={refreshing}
          onClick={onRefresh}
        >
          <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>

        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenNewBranch}>
          <Plus size={15} strokeWidth={2} aria-hidden="true" />
          <span>New AI Variant</span>
        </button>

        <button
          type="button"
          className={`badge ${authError ? 'badge-danger' : hasToken ? 'badge-success' : 'badge-muted'}`}
          style={{ cursor: 'pointer', height: 30, padding: '0 10px' }}
          title={
            authError
              ? 'Authentication required — click to configure token'
              : hasToken
                ? 'API token configured — open Settings'
                : 'No API token set (local mode) — open Settings'
          }
          onClick={onOpenSettings}
        >
          {authError ? (
            <ShieldAlert size={13} strokeWidth={1.75} aria-hidden="true" />
          ) : hasToken ? (
            <ShieldCheck size={13} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <KeyRound size={13} strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>{authError ? 'Auth Required' : hasToken ? 'Token Set' : 'Local'}</span>
        </button>

        <button
          type="button"
          className="topbar-avatar"
          aria-label={`Workspace settings for ${actorIdentity}`}
          title={`Actor: ${actorIdentity}`}
          onClick={onOpenSettings}
        >
          {avatarInitial}
        </button>
      </div>
    </header>
  );
};
