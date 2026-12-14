import type {
  AIWorkingContextChange,
  AIVariant,
  AtomicMemoryUnit,
  AuditLogEntry,
  BranchDiffReport,
  DataTrustMarker,
  EffectiveMemory,
  HealthResponse,
  MainBrain,
  MemoryCheckpoint,
  MemoryContent,
  MemoryEditLock,
  MergeResult,
  RepoOverview,
  SearchMemoriesResponse,
  SelectiveMergeSelection,
  SyncMode,
  WorkingOperation,
} from './types';

export const TOKEN_STORAGE_KEY = 'mum.apiToken';
export const ACTOR_STORAGE_KEY = 'mum.actorIdentity';

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: Array<{ path: string; message: string }>;

  constructor(
    message: string,
    status: number,
    code?: string,
    details?: Array<{ path: string; message: string }>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * The `mum` CLI opens the UI with `#token=<api token>`. The fragment never
 * reaches the server or its logs; persist it to localStorage and strip it from
 * the URL bar immediately.
 */
function absorbHashToken(): void {
  try {
    const match = /(?:^#|&)token=([^&]+)/.exec(window.location.hash);
    if (match) {
      const decoded = decodeURIComponent(match[1]).trim();
      if (decoded) {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, decoded);
      }
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  } catch {
    // Ignore storage/history restrictions
  }
}

absorbHashToken();

// A sign-in link pasted into an already open tab only changes the fragment,
// which does not reload the page.
window.addEventListener('hashchange', () => {
  if (/(?:^#|&)token=/.test(window.location.hash)) {
    absorbHashToken();
    window.location.reload();
  }
});

export function getApiToken(): string | null {
  try {
    const raw = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    return raw && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function setApiToken(token: string): void {
  try {
    const trimmed = token.trim();
    if (trimmed) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, trimmed);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures
  }
}

export function clearApiToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const token = getApiToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  if (options?.headers) {
    const extra = options.headers as Record<string, string>;
    Object.assign(headers, extra);
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      headers,
    });
  } catch (err) {
    throw new ApiError(
      err instanceof Error ? `Network error: ${err.message}` : 'Unable to reach local MUM server.',
      0,
      'NETWORK_ERROR'
    );
  }

  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
    details?: Array<{ path: string; message: string }>;
  };

  if (res.status === 401) {
    throw new ApiError(
      'Unauthorized: paste your API token from `mum token` or open the sign-in link.',
      401,
      data.code ?? 'UNAUTHORIZED',
      data.details
    );
  }

  if (!res.ok) {
    const detailSuffix =
      Array.isArray(data.details) && data.details.length > 0
        ? ` (${data.details.map((d) => `${d.path}: ${d.message}`).join('; ')})`
        : '';
    throw new ApiError(
      (data.error || `Request failed (${res.status})`) + detailSuffix,
      res.status,
      data.code,
      data.details
    );
  }

  return data as T;
}

export const api = {
  health: () => request<HealthResponse>('/api/health'),

  listRepositories: () => request<{ repositories: MainBrain[] }>('/api/repositories'),

  createRepository: (body: {
    name: string;
    description?: string;
    actorIdentity?: string;
    initialMemories?: Array<{ topic_key: string; content: MemoryContent }>;
  }) =>
    request<{
      repository: MainBrain;
      mainBranch: AIVariant;
      initialCheckpoint: MemoryCheckpoint;
      memories: AtomicMemoryUnit[];
      warnings?: string[];
    }>('/api/repositories', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getOverview: (repoId: string) =>
    request<RepoOverview>(`/api/repositories/${encodeURIComponent(repoId)}/overview`),

  createBranch: (
    repoId: string,
    body: {
      name: string;
      roleDescription?: string;
      syncMode?: SyncMode;
      pinnedCheckpointId?: string;
      actorIdentity?: string;
    }
  ) =>
    request<{ branch: AIVariant }>(`/api/repositories/${encodeURIComponent(repoId)}/branches`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getMemories: (
    branchId: string,
    opts?: { includeUncommitted?: boolean; includeArchived?: boolean }
  ) => {
    const params = new URLSearchParams();
    if (opts?.includeUncommitted !== undefined) {
      params.set('includeUncommitted', String(opts.includeUncommitted));
    }
    if (opts?.includeArchived !== undefined) {
      params.set('includeArchived', String(opts.includeArchived));
    }
    const qs = params.toString();
    return request<{ memories: EffectiveMemory[]; data_trust?: DataTrustMarker }>(
      `/api/branches/${encodeURIComponent(branchId)}/memories${qs ? `?${qs}` : ''}`
    );
  },

  searchMemories: (
    branchId: string,
    q: string,
    opts?: { limit?: number; includeUncommitted?: boolean; includeArchived?: boolean }
  ) => {
    const params = new URLSearchParams();
    params.set('q', q);
    if (opts?.limit !== undefined) {
      params.set('limit', String(opts.limit));
    }
    if (opts?.includeUncommitted !== undefined) {
      params.set('includeUncommitted', String(opts.includeUncommitted));
    }
    if (opts?.includeArchived !== undefined) {
      params.set('includeArchived', String(opts.includeArchived));
    }
    return request<SearchMemoriesResponse>(
      `/api/branches/${encodeURIComponent(branchId)}/memories/search?${params.toString()}`
    );
  },

  getWorkingContext: (branchId: string) =>
    request<{ changes: AIWorkingContextChange[] }>(
      `/api/branches/${encodeURIComponent(branchId)}/working-context`
    ),

  stageChange: (
    branchId: string,
    body: {
      topicKey: string;
      operation: WorkingOperation;
      proposedContent?: unknown;
      actorIdentity?: string;
      rationale?: string;
    }
  ) =>
    request<{ change: AIWorkingContextChange }>(
      `/api/branches/${encodeURIComponent(branchId)}/working-context`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  unstageChange: (
    branchId: string,
    topicKey: string,
    body?: { actorIdentity?: string; rationale?: string }
  ) =>
    request<{ removed: boolean }>(
      `/api/branches/${encodeURIComponent(branchId)}/working-context/${encodeURIComponent(topicKey)}`,
      {
        method: 'DELETE',
        body: JSON.stringify(body ?? {}),
      }
    ),

  commitCheckpoint: (
    branchId: string,
    body: {
      actorIdentity?: string;
      commitRationale?: string;
      sourceOrigin?: string;
      topicKeys?: string[];
    }
  ) =>
    request<{
      checkpoint: MemoryCheckpoint;
      committedUnits: AtomicMemoryUnit[];
      warnings?: string[];
    }>(`/api/branches/${encodeURIComponent(branchId)}/checkpoints`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  rollbackBranch: (
    branchId: string,
    body: {
      targetCheckpointId: string;
      actorIdentity?: string;
      rationale?: string;
      clearWorkingContext?: boolean;
    }
  ) =>
    request<{ branch: AIVariant }>(`/api/branches/${encodeURIComponent(branchId)}/rollback`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  setSyncMode: (branchId: string, syncMode: SyncMode, actorIdentity?: string) =>
    request<{ branch: AIVariant }>(`/api/branches/${encodeURIComponent(branchId)}/sync-mode`, {
      method: 'PATCH',
      body: JSON.stringify({ syncMode, actorIdentity }),
    }),

  syncBranch: (branchId: string, actorIdentity?: string, forceAdvanceOnConflict = false) =>
    request<{
      synced: boolean;
      branch: AIVariant;
      heldConflicts: string[];
      reason: string;
    }>(`/api/branches/${encodeURIComponent(branchId)}/sync`, {
      method: 'POST',
      body: JSON.stringify({
        actorIdentity,
        manualTrigger: true,
        forceAdvanceOnConflict,
      }),
    }),

  getDiff: (branchId: string) =>
    request<{ diff: BranchDiffReport; data_trust?: DataTrustMarker }>(
      `/api/branches/${encodeURIComponent(branchId)}/diff`
    ),

  selectiveMerge: (
    branchId: string,
    body: {
      actorIdentity?: string;
      commitRationale?: string;
      selections: SelectiveMergeSelection[];
    }
  ) =>
    request<MergeResult>(`/api/branches/${encodeURIComponent(branchId)}/merge`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  acquireLock: (
    repoId: string,
    body: {
      branchId: string;
      topicKey: string;
      actorIdentity?: string;
      reason?: string;
      ttlSeconds?: number;
    }
  ) =>
    request<{ lock: MemoryEditLock }>(
      `/api/repositories/${encodeURIComponent(repoId)}/locks`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  renewLock: (
    repoId: string,
    topicKey: string,
    body: {
      branchId: string;
      actorIdentity?: string;
      ttlSeconds?: number;
    }
  ) =>
    request<{ lock: MemoryEditLock }>(
      `/api/repositories/${encodeURIComponent(repoId)}/locks/${encodeURIComponent(topicKey)}/renew`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  releaseLock: (
    repoId: string,
    topicKey: string,
    body: {
      branchId?: string;
      actorIdentity?: string;
      force?: boolean;
      reason?: string;
    }
  ) =>
    request<{ released: boolean }>(
      `/api/repositories/${encodeURIComponent(repoId)}/locks/${encodeURIComponent(topicKey)}`,
      {
        method: 'DELETE',
        body: JSON.stringify(body),
      }
    ),

  getAudit: (repoId: string, branchId?: string) => {
    const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
    return request<{ audit_logs: AuditLogEntry[] }>(
      `/api/repositories/${encodeURIComponent(repoId)}/audit${qs}`
    );
  },
};
