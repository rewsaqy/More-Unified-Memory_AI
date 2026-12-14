import { ACTOR_STORAGE_KEY } from '../api';
import type { AIVariant, MemoryCheckpoint, ProviderKey } from '../types';

const DEFAULT_ACTOR = 'local-user';

export function formatRelativeTime(iso: string, nowMs: number = Date.now()): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso || '—';
  const diffSec = Math.round((nowMs - ts) / 1000);
  if (diffSec < 0) {
    const futureSec = Math.abs(diffSec);
    if (futureSec < 60) return `in ${futureSec}s`;
    const futureMin = Math.floor(futureSec / 60);
    if (futureMin < 60) return `in ${futureMin}m`;
    const futureHr = Math.floor(futureMin / 60);
    return `in ${futureHr}h`;
  }
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  const diffMo = Math.floor(diffDay / 30);
  if (diffMo < 12) return `${diffMo}mo ago`;
  return `${Math.floor(diffMo / 12)}y ago`;
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso || '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatLockRemaining(
  expiresAt: string,
  nowMs: number = Date.now()
): {
  label: string;
  expired: boolean;
  urgent: boolean;
  remainingMs: number;
} {
  const expMs = Date.parse(expiresAt);
  if (!Number.isFinite(expMs)) {
    return { label: 'Unknown', expired: false, urgent: false, remainingMs: 0 };
  }
  const remainingMs = expMs - nowMs;
  if (remainingMs <= 0) {
    return { label: 'Expired', expired: true, urgent: true, remainingMs: 0 };
  }
  const totalSec = Math.ceil(remainingMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  let label: string;
  if (hours > 0) {
    label = `${hours}h ${minutes}m`;
  } else if (minutes > 0) {
    label = `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  } else {
    label = `${seconds}s`;
  }

  return {
    label,
    expired: false,
    urgent: remainingMs < 5 * 60 * 1000,
    remainingMs,
  };
}

export function formatContent(content: unknown): string {
  if (content === null || content === undefined) return '';
  if (typeof content === 'string') return content;
  try {
    return JSON.stringify(content, null, 2);
  } catch {
    return String(content);
  }
}

export function formatContentPreview(content: unknown, maxLen = 110): string {
  const raw =
    typeof content === 'string'
      ? content
      : content === null || content === undefined
        ? ''
        : (() => {
            try {
              return JSON.stringify(content);
            } catch {
              return String(content);
            }
          })();
  const compact = raw.replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

export function estimateBytes(content: unknown): number {
  const serialized = typeof content === 'string' ? content : formatContent(content);
  try {
    return new TextEncoder().encode(serialized).length;
  } catch {
    return serialized.length;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function inferProvider(
  name: string,
  roleDescription = ''
): {
  key: ProviderKey;
  label: string;
  color: string;
  hex: string;
} {
  const haystack = `${name} ${roleDescription}`.toLowerCase();
  if (/\b(chatgpt|openai|gpt[-\s]?[345o]?)\b/.test(haystack) || haystack.includes('chatgpt') || haystack.includes('openai')) {
    return { key: 'chatgpt', label: 'ChatGPT', color: 'var(--provider-chatgpt)', hex: '#10B981' };
  }
  if (/\b(claude|anthropic|sonnet|opus|haiku)\b/.test(haystack) || haystack.includes('claude')) {
    return { key: 'claude', label: 'Claude', color: 'var(--provider-claude)', hex: '#F97316' };
  }
  if (/\b(gemini|google|deepmind)\b/.test(haystack) || haystack.includes('gemini')) {
    return { key: 'gemini', label: 'Gemini', color: 'var(--provider-gemini)', hex: '#3B82F6' };
  }
  if (/\b(ollama|llama|local|qwen|mistral|deepseek)\b/.test(haystack) || haystack.includes('ollama')) {
    return { key: 'ollama', label: 'Ollama', color: 'var(--provider-ollama)', hex: '#8B5CF6' };
  }
  return { key: 'default', label: 'AI Variant', color: 'var(--provider-default)', hex: '#60A5FA' };
}

export function parsePendingConflicts(raw: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => String(item).trim()).filter(Boolean);
    }
  } catch {
    // Fall back to comma-separated parsing
  }
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function getSavedActorIdentity(): string {
  try {
    const saved = window.localStorage.getItem(ACTOR_STORAGE_KEY);
    return saved && saved.trim().length > 0 ? saved.trim() : DEFAULT_ACTOR;
  } catch {
    return DEFAULT_ACTOR;
  }
}

export function setSavedActorIdentity(actor: string): void {
  try {
    const trimmed = actor.trim();
    if (trimmed) {
      window.localStorage.setItem(ACTOR_STORAGE_KEY, trimmed);
    } else {
      window.localStorage.removeItem(ACTOR_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures
  }
}

/**
 * Turns form input into memory content. The API accepts a string or a JSON
 * object, so only objects are parsed; "3", "true" or "[1,2]" stay text.
 */
export function parseMemoryContent(raw: string): string | Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    // Plain text
  }
  return raw;
}

/** Checkpoints a branch can be rolled back to (mirrors `rollbackBranch` in the engine). */
export function rollbackTargets(branch: AIVariant, checkpoints: MemoryCheckpoint[]): Set<string> {
  const byId = new Map(checkpoints.map((cp) => [cp.id, cp]));
  const ids = new Set<string>();
  let cp = byId.get(branch.head_checkpoint_id);
  while (cp && (branch.is_main || cp.branch_id === branch.id) && !ids.has(cp.id)) {
    ids.add(cp.id);
    cp = cp.parent_checkpoint_id ? byId.get(cp.parent_checkpoint_id) : undefined;
  }
  if (!branch.is_main) ids.add(branch.base_checkpoint_id);
  ids.delete(branch.head_checkpoint_id);
  return ids;
}

/** Confirmation text for a rollback, including the drafts it will discard. */
export function rollbackDescription(branch: AIVariant, versionLabel: string, actor: string): string {
  const drafts = branch.uncommitted_count;
  const warning =
    drafts > 0
      ? ` WARNING: ${drafts} uncommitted ${drafts === 1 ? 'draft' : 'drafts'} in Working Context will be permanently discarded.`
      : '';
  return `Move the HEAD pointer of ${branch.name} back to ${versionLabel}. Committed checkpoints and audit logs are preserved (actor: ${actor}).${warning}`;
}
