export type SyncMode = 'Follow Main' | 'Pinned Snapshot' | 'Manual Sync';
export type MemoryStatus = 'Active' | 'Modified' | 'Archived';
export type WorkingOperation = 'Add' | 'Update' | 'Delete';
export type DiffCategory = 'Add' | 'Update' | 'Delete' | 'Conflict';
export type ConflictResolutionOption =
  | 'Keep Main'
  | 'Accept Branch'
  | 'Combine / Edit Manual'
  | 'Keep Isolated';

export type MemoryContent = Record<string, unknown> | string;

export type NavSection =
  | 'explorer'
  | 'memories'
  | 'checkpoints'
  | 'audit'
  | 'mcp'
  | 'settings';

export type ExplorerSubView = 'network' | 'lineage' | 'context';

export type ProviderKey = 'chatgpt' | 'claude' | 'gemini' | 'ollama' | 'default';

export interface DataTrustMarker {
  untrusted: true;
  notice: string;
}

export interface HealthResponse {
  status: string;
  service: string;
}

export interface OriginMetadata {
  branch_id: string;
  checkpoint_id: string;
  parent_version_id: string | null;
  timestamp: string;
  actor: string;
}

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

export interface AtomicMemoryUnit {
  version_id: string;
  memory_id: string;
  repository_id: string;
  branch_id: string;
  checkpoint_id: string;
  parent_version_id: string | null;
  topic_key: string;
  content: MemoryContent;
  status: MemoryStatus;
  actor_identity: string;
  created_at: string;
  origin_metadata?: OriginMetadata;
}

export interface EffectiveMemory {
  version_id: string;
  memory_id: string;
  repository_id?: string;
  branch_id?: string;
  checkpoint_id?: string;
  parent_version_id?: string | null;
  topic_key: string;
  content: MemoryContent;
  status: MemoryStatus;
  actor_identity: string;
  created_at: string;
  source_layer: 'working_context' | 'delta' | 'base';
  uncommitted?: boolean;
  working_operation?: WorkingOperation;
}

export interface MemorySearchHit {
  memory: EffectiveMemory;
  score: number;
  matched_terms: string[];
}

export interface SearchMemoriesResponse {
  query: string;
  results: MemorySearchHit[];
  data_trust?: DataTrustMarker;
}

export interface AIWorkingContextChange {
  id: string;
  branch_id: string;
  memory_id?: string | null;
  topic_key: string;
  proposed_content: MemoryContent | null;
  operation: WorkingOperation;
  actor_identity: string;
  rationale: string;
  created_at: string;
  warnings?: string[];
}

export interface MemoryEditLock {
  id: string;
  repository_id: string;
  topic_key: string;
  locked_by_branch_id: string;
  locked_by_actor: string;
  reason: string;
  acquired_at: string;
  expires_at: string;
}

export interface AuditLogEntry {
  id: string;
  repository_id?: string;
  branch_id: string;
  checkpoint_id?: string | null;
  action_type: string;
  actor_identity: string;
  source_origin: string;
  rationale: string;
  diff_payload?: Record<string, unknown>;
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
  repository_id?: string;
  main_branch_id?: string;
  target_branch_id: string;
  target_branch_name: string;
  base_checkpoint_id?: string;
  main_head_checkpoint_id?: string;
  branch_head_checkpoint_id?: string;
  summary: {
    total: number;
    add: number;
    update: number;
    delete: number;
    conflict: number;
  };
  items: SemanticDiffItem[];
}

export interface SelectiveMergeSelection {
  topic_key: string;
  resolution?: ConflictResolutionOption;
  manual_content?: unknown;
}

export interface MergeResult {
  new_main_checkpoint: MemoryCheckpoint;
  previous_version: string;
  new_version: string;
  merged_topics: string[];
  kept_main_topics: string[];
  isolated_topics: string[];
  warnings?: string[];
}

export interface RepoOverview {
  repository: MainBrain;
  branches: AIVariant[];
  checkpoints: MemoryCheckpoint[];
  locks: MemoryEditLock[];
  audit_logs: AuditLogEntry[];
}
