export type SyncMode = 'Follow Main' | 'Pinned Snapshot' | 'Manual Sync';
export type DiffCategory = 'Add' | 'Update' | 'Delete' | 'Conflict';
export type ConflictResolutionOption =
  | 'Keep Main'
  | 'Accept Branch'
  | 'Combine / Edit Manual'
  | 'Keep Isolated';

export interface MainBrain {
  id: string;
  name: string;
  description: string;
  current_version: string;
  head_checkpoint_id: string;
  created_at: string;
}

export interface AIVariant {
  id: string;
  repository_id: string;
  name: string;
  role_description: string;
  is_main: boolean;
  base_checkpoint_id: string;
  head_checkpoint_id: string;
  sync_mode: SyncMode;
  status: 'Active' | 'Archived';
  pending_sync_conflicts: string | null;
  created_at: string;
  effective_memory_count: number;
  delta_memory_count: number;
  uncommitted_count: number;
}

export interface MemoryCheckpoint {
  id: string;
  repository_id: string;
  branch_id: string;
  parent_checkpoint_id: string | null;
  version_label: string;
  actor_identity: string;
  commit_rationale: string;
  source_origin: string;
  diff_payload: Array<Record<string, unknown>>;
  created_at: string;
}

export interface EffectiveMemory {
  version_id: string;
  memory_id: string;
  topic_key: string;
  content: Record<string, unknown> | string;
  status: 'Active' | 'Modified' | 'Archived';
  actor_identity: string;
  created_at: string;
  source_layer: 'working_context' | 'delta' | 'base';
  uncommitted?: boolean;
  working_operation?: 'Add' | 'Update' | 'Delete';
}

export interface AIWorkingContextChange {
  id: string;
  branch_id: string;
  topic_key: string;
  proposed_content: Record<string, unknown> | string | null;
  operation: 'Add' | 'Update' | 'Delete';
  actor_identity: string;
  rationale: string;
  created_at: string;
}

export interface MemoryEditLock {
  id: string;
  repository_id: string;
  topic_key: string;
  locked_by_branch_id: string;
  locked_by_actor: string;
  reason: string;
  acquired_at: string;
}

export interface AuditLogEntry {
  id: string;
  branch_id: string;
  action_type: string;
  actor_identity: string;
  source_origin: string;
  rationale: string;
  created_at: string;
}

export interface SemanticDiffItem {
  topic_key: string;
  category: DiffCategory;
  memory_id: string;
  base_memory: { content: unknown; status: string } | null;
  main_memory: { content: unknown; status: string } | null;
  branch_memory: { content: unknown; status: string } | null;
  reason: string;
}

export interface BranchDiffReport {
  target_branch_id: string;
  target_branch_name: string;
  summary: {
    total: number;
    add: number;
    update: number;
    delete: number;
    conflict: number;
  };
  items: SemanticDiffItem[];
}

export interface RepoOverview {
  repository: MainBrain;
  branches: AIVariant[];
  checkpoints: MemoryCheckpoint[];
  locks: MemoryEditLock[];
  audit_logs: AuditLogEntry[];
}
