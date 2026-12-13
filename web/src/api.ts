import type {
  AIWorkingContextChange,
  BranchDiffReport,
  ConflictResolutionOption,
  EffectiveMemory,
  MainBrain,
  RepoOverview,
  SyncMode,
} from './types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  listRepositories: () => request<{ repositories: MainBrain[] }>('/api/repositories'),
  getOverview: (repoId: string) => request<RepoOverview>(`/api/repositories/${repoId}/overview`),
  createBranch: (
    repoId: string,
    body: { name: string; roleDescription: string; syncMode: SyncMode; actorIdentity: string }
  ) => request(`/api/repositories/${repoId}/branches`, { method: 'POST', body: JSON.stringify(body) }),
  getMemories: (branchId: string) =>
    request<{ memories: EffectiveMemory[] }>(`/api/branches/${branchId}/memories`),
  getWorkingContext: (branchId: string) =>
    request<{ changes: AIWorkingContextChange[] }>(`/api/branches/${branchId}/working-context`),
  stageChange: (
    branchId: string,
    body: {
      topicKey: string;
      operation: 'Add' | 'Update' | 'Delete';
      proposedContent?: unknown;
      actorIdentity: string;
      rationale: string;
    }
  ) =>
    request(`/api/branches/${branchId}/working-context`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  unstageChange: (branchId: string, topicKey: string) =>
    request(`/api/branches/${branchId}/working-context/${encodeURIComponent(topicKey)}`, {
      method: 'DELETE',
    }),
  commitCheckpoint: (
    branchId: string,
    body: { actorIdentity: string; commitRationale: string }
  ) =>
    request(`/api/branches/${branchId}/checkpoints`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  rollbackBranch: (
    branchId: string,
    body: { targetCheckpointId: string; actorIdentity: string; rationale?: string }
  ) =>
    request(`/api/branches/${branchId}/rollback`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  setSyncMode: (branchId: string, syncMode: SyncMode, actorIdentity: string) =>
    request(`/api/branches/${branchId}/sync-mode`, {
      method: 'PATCH',
      body: JSON.stringify({ syncMode, actorIdentity }),
    }),
  syncBranch: (branchId: string, actorIdentity: string, forceAdvanceOnConflict = false) =>
    request<{ synced: boolean; heldConflicts: string[]; reason: string }>(
      `/api/branches/${branchId}/sync`,
      {
        method: 'POST',
        body: JSON.stringify({ actorIdentity, manualTrigger: true, forceAdvanceOnConflict }),
      }
    ),
  getDiff: (branchId: string) =>
    request<{ diff: BranchDiffReport }>(`/api/branches/${branchId}/diff`),
  selectiveMerge: (
    branchId: string,
    body: {
      actorIdentity: string;
      commitRationale: string;
      selections: Array<{
        topic_key: string;
        resolution?: ConflictResolutionOption;
        manual_content?: unknown;
      }>;
    }
  ) =>
    request<{ new_version: string; merged_topics: string[] }>(`/api/branches/${branchId}/merge`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  acquireLock: (
    repoId: string,
    body: { branchId: string; topicKey: string; actorIdentity: string; reason: string }
  ) =>
    request(`/api/repositories/${repoId}/locks`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  releaseLock: (repoId: string, topicKey: string, branchId: string, actorIdentity: string) =>
    request(`/api/repositories/${repoId}/locks/${encodeURIComponent(topicKey)}`, {
      method: 'DELETE',
      body: JSON.stringify({ branchId, actorIdentity, force: true }),
    }),
};
