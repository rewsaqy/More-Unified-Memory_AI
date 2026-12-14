import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { canonicalJsonStringify } from './canonical-json.ts';
import { redactSecrets } from './security/secret-redactor.ts';
import type {
  AIVariant,
  AtomicMemoryUnit,
  AuditLogEntry,
  MainBrain,
  MemoryCheckpoint,
} from '../types/index.ts';

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function serializeContent(content: Record<string, unknown> | string): string {
  return canonicalJsonStringify(content);
}

/**
 * Fase 5: two memory states are equal when both are archived-or-live in the
 * same way and their content is identical in Canonical JSON. The lifecycle
 * label (`Active` vs `Modified`) is history metadata, not knowledge, so it is
 * deliberately ignored; key order in objects never matters.
 */
export function memoryStateEquals(
  a: { status: string; content: Record<string, unknown> | string },
  b: { status: string; content: Record<string, unknown> | string }
): boolean {
  const aArchived = a.status === 'Archived';
  const bArchived = b.status === 'Archived';
  if (aArchived !== bArchived) return false;
  return serializeContent(a.content) === serializeContent(b.content);
}

export function deserializeContent(raw: string): Record<string, unknown> | string {
  try {
    return JSON.parse(raw) as Record<string, unknown> | string;
  } catch {
    return raw;
  }
}

export function mapBranchRow(row: Record<string, unknown>): AIVariant {
  return {
    id: String(row.id),
    repository_id: String(row.repository_id),
    name: String(row.name),
    role_description: String(row.role_description ?? ''),
    is_main: Number(row.is_main) === 1,
    base_checkpoint_id: String(row.base_checkpoint_id),
    head_checkpoint_id: String(row.head_checkpoint_id),
    sync_mode: row.sync_mode as AIVariant['sync_mode'],
    status: row.status as AIVariant['status'],
    pending_sync_conflicts: row.pending_sync_conflicts ? String(row.pending_sync_conflicts) : null,
    created_at: String(row.created_at),
  };
}

export function mapMainBrainRow(row: Record<string, unknown>): MainBrain {
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description ?? ''),
    current_version: String(row.current_version),
    head_checkpoint_id: String(row.head_checkpoint_id),
    created_at: String(row.created_at),
  };
}

export function mapCheckpointRow(row: Record<string, unknown>): MemoryCheckpoint {
  return {
    id: String(row.id),
    repository_id: String(row.repository_id),
    branch_id: String(row.branch_id),
    parent_checkpoint_id: row.parent_checkpoint_id ? String(row.parent_checkpoint_id) : null,
    version_label: String(row.version_label),
    actor_identity: String(row.actor_identity),
    commit_rationale: String(row.commit_rationale),
    source_origin: String(row.source_origin),
    diff_payload: parseJsonSafe<Record<string, unknown>[]>(String(row.diff_payload ?? '[]'), []),
    created_at: String(row.created_at),
  };
}

export function mapMemoryRow(row: Record<string, unknown>): AtomicMemoryUnit {
  const branchId = String(row.branch_id);
  const checkpointId = String(row.checkpoint_id);
  const parentVersionId = row.parent_version_id ? String(row.parent_version_id) : null;
  const createdAt = String(row.created_at);
  const actor = String(row.actor_identity);

  return {
    version_id: String(row.version_id),
    memory_id: String(row.memory_id),
    repository_id: String(row.repository_id),
    branch_id: branchId,
    checkpoint_id: checkpointId,
    parent_version_id: parentVersionId,
    topic_key: String(row.topic_key),
    content: deserializeContent(String(row.content)),
    status: row.status as AtomicMemoryUnit['status'],
    actor_identity: actor,
    created_at: createdAt,
    origin_metadata: {
      branch_id: branchId,
      checkpoint_id: checkpointId,
      parent_version_id: parentVersionId,
      timestamp: createdAt,
      actor,
    },
  };
}

export function mapAuditRow(row: Record<string, unknown>): AuditLogEntry {
  return {
    id: String(row.id),
    repository_id: String(row.repository_id),
    branch_id: String(row.branch_id),
    checkpoint_id: row.checkpoint_id ? String(row.checkpoint_id) : null,
    action_type: String(row.action_type),
    actor_identity: String(row.actor_identity),
    source_origin: String(row.source_origin),
    rationale: String(row.rationale),
    diff_payload: parseJsonSafe<Record<string, unknown>>(String(row.diff_payload ?? '{}'), {}),
    created_at: String(row.created_at),
  };
}

export function appendAuditLog(
  db: DatabaseSync,
  entry: {
    repositoryId: string;
    branchId: string;
    checkpointId?: string | null;
    actionType: string;
    actorIdentity: string;
    sourceOrigin: string;
    rationale: string;
    diffPayload?: Record<string, unknown>;
  }
): AuditLogEntry {
  const id = newId('aud');
  const createdAt = nowIso();
  // Invariansi 4: the audit trail must never persist a secret, whatever the caller passes.
  const rationale = redactSecrets(entry.rationale, { strict: false }).value;
  const diffPayload = redactSecrets(entry.diffPayload ?? {}, { strict: false }).value;
  const payload = JSON.stringify(diffPayload);
  db.prepare(
    `INSERT INTO audit_logs (id, repository_id, branch_id, checkpoint_id, action_type, actor_identity, source_origin, rationale, diff_payload, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    entry.repositoryId,
    entry.branchId,
    entry.checkpointId ?? null,
    entry.actionType,
    entry.actorIdentity,
    entry.sourceOrigin,
    rationale,
    payload,
    createdAt
  );

  return {
    id,
    repository_id: entry.repositoryId,
    branch_id: entry.branchId,
    checkpoint_id: entry.checkpointId ?? null,
    action_type: entry.actionType,
    actor_identity: entry.actorIdentity,
    source_origin: entry.sourceOrigin,
    rationale,
    diff_payload: diffPayload,
    created_at: createdAt,
  };
}

/**
 * Walks checkpoint lineage newest-first starting from `headCheckpointId`.
 * If `restrictToBranchId` is provided, stops as soon as a checkpoint from another branch is reached.
 */
export function getCheckpointLineage(
  db: DatabaseSync,
  headCheckpointId: string,
  restrictToBranchId?: string
): MemoryCheckpoint[] {
  const lineage: MemoryCheckpoint[] = [];
  const visited = new Set<string>();
  let currentId: string | null = headCheckpointId;

  const stmt = db.prepare(`SELECT * FROM checkpoints WHERE id = ?`);

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const row = stmt.get(currentId) as Record<string, unknown> | undefined;
    if (!row) break;
    const cp = mapCheckpointRow(row);
    if (restrictToBranchId && cp.branch_id !== restrictToBranchId) {
      break;
    }
    lineage.push(cp);
    currentId = cp.parent_checkpoint_id;
  }

  return lineage;
}

export function incrementSemverMinor(version: string): string {
  const match = /^v?(\d+)\.(\d+)$/.exec(version.trim());
  if (!match) return `${version}.1`;
  const major = Number(match[1]);
  const minor = Number(match[2]) + 1;
  return `v${major}.${minor}`;
}
