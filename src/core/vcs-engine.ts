import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  AIVariant,
  AIWorkingContextChange,
  AtomicMemoryUnit,
  MemoryCheckpoint,
  MemoryEditLock,
  SyncMode,
  WorkingOperation,
} from '../types/index.ts';
import {
  getBranch,
  getCheckpoint,
  getMainBrain,
  getMainBranch,
  resolveMainSnapshot,
  resolveMemoriesAtCheckpoint,
  resolveMemory,
} from './memory-engine.ts';
import { guardFreeText, guardMemoryContent } from './security/content-guard.ts';
import {
  appendAuditLog,
  deserializeContent,
  getCheckpointLineage,
  mapBranchRow,
  memoryStateEquals,
  newId,
  nowIso,
  parseJsonSafe,
  serializeContent,
} from './utils.ts';

export interface CreateAIVariantInput {
  repositoryId: string;
  name: string;
  roleDescription?: string;
  syncMode?: SyncMode;
  pinnedCheckpointId?: string;
  actorIdentity: string;
}

/**
 * Phase 2: Create an isolated AI Variant (Branch) using Reference-Based Inheritance.
 * Zero memory duplication: stores only a pointer to Main Brain's snapshot (base_checkpoint_id).
 */
export function createAIVariant(db: DatabaseSync, input: CreateAIVariantInput): AIVariant {
  const repo = getMainBrain(db, input.repositoryId);
  if (!repo) throw new Error(`Main Brain repository not found: ${input.repositoryId}`);

  const syncMode: SyncMode = input.syncMode ?? 'Follow Main';
  const baseCheckpointId = input.pinnedCheckpointId ?? repo.head_checkpoint_id;
  const baseCp = getCheckpoint(db, baseCheckpointId);
  if (!baseCp || baseCp.repository_id !== repo.id) {
    throw new Error(`Invalid base checkpoint: ${baseCheckpointId}`);
  }
  // Invariant 2: a new AI Variant may only inherit from a Main Brain checkpoint,
  // never from another AI Variant's private delta.
  const mainBranch = getMainBranch(db, repo.id);
  if (!mainBranch || baseCp.branch_id !== mainBranch.id) {
    throw new Error(
      `Invalid pinned checkpoint ${baseCheckpointId}: AI Variants can only reference Main Brain checkpoints.`
    );
  }
  const roleDescription = guardFreeText(input.roleDescription ?? '', 'role description').value;

  const branchId = newId('br');
  const createdAt = nowIso();

  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO branches (id, repository_id, name, role_description, is_main, base_checkpoint_id, head_checkpoint_id, sync_mode, status, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?, 'Active', ?)`
    ).run(
      branchId,
      repo.id,
      input.name,
      roleDescription,
      baseCheckpointId,
      baseCheckpointId,
      syncMode,
      createdAt
    );

    appendAuditLog(db, {
      repositoryId: repo.id,
      branchId,
      checkpointId: baseCheckpointId,
      actionType: 'CREATE_AI_VARIANT',
      actorIdentity: input.actorIdentity,
      sourceOrigin: input.name,
      rationale: `Created AI Variant '${input.name}' (${syncMode}) referencing ${baseCp.version_label}`,
      diffPayload: {
        base_checkpoint_id: baseCheckpointId,
        sync_mode: syncMode,
      },
    });

    db.exec('COMMIT');
    return getBranch(db, branchId)!;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** Default Memory Edit Lock lifetime: 30 minutes from acquisition or renewal. */
export const DEFAULT_LOCK_TTL_SECONDS = 30 * 60;
/** Upper bound for a custom TTL, so a crashed client can never hold a topic for days. */
export const MAX_LOCK_TTL_SECONDS = 24 * 60 * 60;

function resolveLockTtlSeconds(ttlSeconds: number | undefined): number {
  if (ttlSeconds === undefined) return DEFAULT_LOCK_TTL_SECONDS;
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > MAX_LOCK_TTL_SECONDS) {
    throw new Error(
      `Invalid lock ttlSeconds: must be an integer between 1 and ${MAX_LOCK_TTL_SECONDS}.`
    );
  }
  return ttlSeconds;
}

function expiryFrom(now: Date, ttlSeconds: number): string {
  return new Date(now.getTime() + ttlSeconds * 1000).toISOString();
}

function mapLockRow(r: Record<string, unknown>): MemoryEditLock {
  return {
    id: String(r.id),
    repository_id: String(r.repository_id),
    topic_key: String(r.topic_key),
    locked_by_branch_id: String(r.locked_by_branch_id),
    locked_by_actor: String(r.locked_by_actor),
    reason: String(r.reason ?? ''),
    acquired_at: String(r.acquired_at),
    expires_at: String(r.expires_at ?? ''),
  };
}

/**
 * Phase 4 lazy expiration: removes locks whose `expires_at` has passed and
 * records a `LOCK_EXPIRED` audit event for each. Called before every lock
 * check (stage, commit, acquire, renew, release, list), so an expired lock
 * never blocks another branch.
 */
export function expireStaleLocks(
  db: DatabaseSync,
  repositoryId: string,
  now: Date = new Date()
): MemoryEditLock[] {
  const nowIsoValue = now.toISOString();
  const expired = (
    db
      .prepare(
        `SELECT * FROM memory_edit_locks WHERE repository_id = ? AND expires_at IS NOT NULL AND expires_at <= ?`
      )
      .all(repositoryId, nowIsoValue) as Record<string, unknown>[]
  ).map(mapLockRow);

  for (const lock of expired) {
    db.prepare(`DELETE FROM memory_edit_locks WHERE id = ?`).run(lock.id);
    appendAuditLog(db, {
      repositoryId,
      branchId: lock.locked_by_branch_id,
      actionType: 'LOCK_EXPIRED',
      actorIdentity: 'System (Lock TTL)',
      sourceOrigin: lock.locked_by_actor,
      rationale: `Memory Edit Lock on '${lock.topic_key}' held by ${lock.locked_by_actor} expired at ${lock.expires_at}`,
      diffPayload: {
        topic_key: lock.topic_key,
        locked_by_branch_id: lock.locked_by_branch_id,
        locked_by_actor: lock.locked_by_actor,
        acquired_at: lock.acquired_at,
        expires_at: lock.expires_at,
      },
    });
  }
  return expired;
}

export function listMemoryLocks(db: DatabaseSync, repositoryId: string): MemoryEditLock[] {
  expireStaleLocks(db, repositoryId);
  const rows = db
    .prepare(`SELECT * FROM memory_edit_locks WHERE repository_id = ? ORDER BY acquired_at DESC`)
    .all(repositoryId) as Record<string, unknown>[];
  return rows.map(mapLockRow);
}

export function getTopicLock(
  db: DatabaseSync,
  repositoryId: string,
  topicKey: string
): MemoryEditLock | null {
  expireStaleLocks(db, repositoryId);
  const row = db
    .prepare(`SELECT * FROM memory_edit_locks WHERE repository_id = ? AND topic_key = ?`)
    .get(repositoryId, topicKey) as Record<string, unknown> | undefined;
  return row ? mapLockRow(row) : null;
}

/**
 * Acquires a Memory Edit Lock on a critical topic_key for a specific AI Variant branch.
 * Other branches retain read-only access but cannot stage or commit mutations to this topic.
 * The lock auto-expires after `ttlSeconds` (default 30 minutes) unless renewed.
 */
export function acquireMemoryLock(
  db: DatabaseSync,
  input: {
    repositoryId: string;
    branchId: string;
    topicKey: string;
    actorIdentity: string;
    reason?: string;
    ttlSeconds?: number;
  }
): MemoryEditLock {
  const branch = getBranch(db, input.branchId);
  if (!branch || branch.repository_id !== input.repositoryId) {
    throw new Error(`Invalid branch ${input.branchId} for repository ${input.repositoryId}`);
  }
  if (branch.is_main) {
    throw new Error('Main Brain cannot acquire branch edit locks directly.');
  }
  const ttlSeconds = resolveLockTtlSeconds(input.ttlSeconds);

  const existing = getTopicLock(db, input.repositoryId, input.topicKey);
  if (existing) {
    if (existing.locked_by_branch_id === input.branchId) {
      return existing;
    }
    throw new Error(
      `Memory Edit Lock conflict: topic '${input.topicKey}' is locked by branch ${existing.locked_by_branch_id} (${existing.locked_by_actor}) until ${existing.expires_at}`
    );
  }

  const id = newId('lock');
  const now = new Date();
  const acquiredAt = now.toISOString();
  const expiresAt = expiryFrom(now, ttlSeconds);
  const reason = guardFreeText(input.reason ?? '', 'lock reason').value;
  db.prepare(
    `INSERT INTO memory_edit_locks (id, repository_id, topic_key, locked_by_branch_id, locked_by_actor, reason, acquired_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.repositoryId,
    input.topicKey,
    input.branchId,
    input.actorIdentity,
    reason,
    acquiredAt,
    expiresAt
  );

  appendAuditLog(db, {
    repositoryId: input.repositoryId,
    branchId: input.branchId,
    actionType: 'ACQUIRE_EDIT_LOCK',
    actorIdentity: input.actorIdentity,
    sourceOrigin: branch.name,
    rationale: reason || `Locked topic '${input.topicKey}'`,
    diffPayload: { topic_key: input.topicKey, ttl_seconds: ttlSeconds, expires_at: expiresAt },
  });

  return getTopicLock(db, input.repositoryId, input.topicKey)!;
}

/**
 * Extends an active lock owned by `branchId`: new expiry = now + ttlSeconds
 * (default 30 minutes). Expired or foreign locks cannot be renewed.
 */
export function renewMemoryLock(
  db: DatabaseSync,
  input: {
    repositoryId: string;
    branchId: string;
    topicKey: string;
    actorIdentity: string;
    ttlSeconds?: number;
  }
): MemoryEditLock {
  const ttlSeconds = resolveLockTtlSeconds(input.ttlSeconds);
  const existing = getTopicLock(db, input.repositoryId, input.topicKey);
  if (!existing) {
    throw new Error(`No active Memory Edit Lock on '${input.topicKey}' to renew (it may have expired).`);
  }
  if (existing.locked_by_branch_id !== input.branchId) {
    throw new Error(
      `Cannot renew lock: topic '${input.topicKey}' is locked by another branch (${existing.locked_by_branch_id})`
    );
  }

  const expiresAt = expiryFrom(new Date(), ttlSeconds);
  db.prepare(`UPDATE memory_edit_locks SET expires_at = ? WHERE id = ?`).run(expiresAt, existing.id);
  appendAuditLog(db, {
    repositoryId: input.repositoryId,
    branchId: input.branchId,
    actionType: 'RENEW_EDIT_LOCK',
    actorIdentity: input.actorIdentity,
    sourceOrigin: input.branchId,
    rationale: `Renewed lock on '${input.topicKey}' until ${expiresAt}`,
    diffPayload: {
      topic_key: input.topicKey,
      previous_expires_at: existing.expires_at,
      expires_at: expiresAt,
      ttl_seconds: ttlSeconds,
    },
  });
  return getTopicLock(db, input.repositoryId, input.topicKey)!;
}

/**
 * Releases a lock. Non-owners are rejected unless `force: true` (operator /
 * human path only — not exposed over MCP); forced releases record the reason.
 */
export function releaseMemoryLock(
  db: DatabaseSync,
  input: {
    repositoryId: string;
    branchId: string;
    topicKey: string;
    actorIdentity: string;
    force?: boolean;
    reason?: string;
  }
): boolean {
  const existing = getTopicLock(db, input.repositoryId, input.topicKey);
  if (!existing) return false;
  const isOwner = existing.locked_by_branch_id === input.branchId;
  if (!isOwner && !input.force) {
    throw new Error(
      `Cannot release lock: topic '${input.topicKey}' is locked by another branch (${existing.locked_by_branch_id})`
    );
  }

  db.prepare(`DELETE FROM memory_edit_locks WHERE id = ?`).run(existing.id);

  const forced = Boolean(input.force);
  const reason = input.reason ? guardFreeText(input.reason, 'release reason').value : '';
  appendAuditLog(db, {
    repositoryId: input.repositoryId,
    branchId: input.branchId || existing.locked_by_branch_id,
    actionType: 'RELEASE_EDIT_LOCK',
    actorIdentity: input.actorIdentity,
    sourceOrigin: input.branchId || existing.locked_by_branch_id,
    rationale:
      reason ||
      (forced && !isOwner
        ? `Force released lock on '${input.topicKey}' held by ${existing.locked_by_actor}`
        : `Released lock on '${input.topicKey}'`),
    diffPayload: {
      topic_key: input.topicKey,
      forced,
      previous_owner_branch_id: existing.locked_by_branch_id,
      previous_owner_actor: existing.locked_by_actor,
      ...(reason ? { reason } : {}),
    },
  });

  return true;
}

function assertNotLockedByOther(
  db: DatabaseSync,
  repositoryId: string,
  branchId: string,
  topicKey: string
): void {
  const lock = getTopicLock(db, repositoryId, topicKey);
  if (lock && lock.locked_by_branch_id !== branchId) {
    throw new Error(
      `Memory Edit Lock active on '${topicKey}' by branch ${lock.locked_by_branch_id} (${lock.locked_by_actor}). Read-only access only.`
    );
  }
}

const STAGE_ACTION: Record<WorkingOperation, string> = {
  Add: 'STAGE_ADD',
  Update: 'STAGE_UPDATE',
  Delete: 'STAGE_DELETE',
};

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex');
}

export interface StageChangeInput {
  branchId: string;
  topicKey: string;
  operation: WorkingOperation;
  proposedContent?: Record<string, unknown> | string;
  actorIdentity: string;
  rationale: string;
}

/**
 * Stages an uncommitted memory mutation in the branch's AI Working Context.
 * Enforces Protected Main Brain and Memory Edit Lock invariants.
 */
export function stageMemoryChange(
  db: DatabaseSync,
  input: StageChangeInput
): AIWorkingContextChange & { warnings?: string[] } {
  const branch = getBranch(db, input.branchId);
  if (!branch) throw new Error(`Branch not found: ${input.branchId}`);

  // INVARIANT 1: Protected Main Brain — always the first validation on the resolved branch.
  if (branch.is_main) {
    throw new Error(
      'Protected Main Brain: direct mutations are forbidden. Stage and commit on an AI Variant branch, then use Selective Merge.'
    );
  }

  // INVARIANT: Memory Edit Lock
  assertNotLockedByOther(db, branch.repository_id, branch.id, input.topicKey);

  if (input.operation !== 'Delete' && input.proposedContent === undefined) {
    throw new Error(`proposedContent is required for ${input.operation} operation`);
  }

  // INVARIANT 4: Secret Redaction (+ size guard) at the engine boundary, before insert.
  const warnings: string[] = [];
  let proposedContent = input.proposedContent;
  if (input.operation !== 'Delete' && proposedContent !== undefined) {
    const guarded = guardMemoryContent(proposedContent, input.topicKey);
    proposedContent = guarded.value;
    warnings.push(...guarded.warnings);
  }
  const rationale = guardFreeText(input.rationale, 'rationale');
  warnings.push(...rationale.warnings);

  const existingEffective = resolveMemory(db, branch.id, input.topicKey, {
    includeUncommitted: false,
    includeArchived: true,
  });

  const previous = db
    .prepare(`SELECT operation FROM working_context_changes WHERE branch_id = ? AND topic_key = ?`)
    .get(branch.id, input.topicKey) as { operation: string } | undefined;

  const id = newId('wc');
  const createdAt = nowIso();
  const serialized =
    input.operation === 'Delete'
      ? existingEffective
        ? serializeContent(existingEffective.content)
        : null
      : serializeContent(proposedContent!);

  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO working_context_changes (id, branch_id, memory_id, topic_key, proposed_content, operation, actor_identity, rationale, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(branch_id, topic_key) DO UPDATE SET
         memory_id = excluded.memory_id,
         proposed_content = excluded.proposed_content,
         operation = excluded.operation,
         actor_identity = excluded.actor_identity,
         rationale = excluded.rationale,
         created_at = excluded.created_at`
    ).run(
      id,
      branch.id,
      existingEffective?.memory_id ?? null,
      input.topicKey,
      serialized,
      input.operation,
      input.actorIdentity,
      rationale.value,
      createdAt
    );

    // Phase 3: every stage — including overwriting an existing draft — is audited by the engine.
    appendAuditLog(db, {
      repositoryId: branch.repository_id,
      branchId: branch.id,
      actionType: STAGE_ACTION[input.operation],
      actorIdentity: input.actorIdentity,
      sourceOrigin: branch.name,
      rationale: rationale.value,
      diffPayload: {
        topic_key: input.topicKey,
        operation: input.operation,
        replaced_previous_operation: previous?.operation ?? null,
        content_sha256: serialized === null ? null : sha256(serialized),
        proposed_content: serialized === null ? null : JSON.parse(serialized),
      },
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const row = db
    .prepare(`SELECT * FROM working_context_changes WHERE branch_id = ? AND topic_key = ?`)
    .get(branch.id, input.topicKey) as Record<string, unknown>;

  return {
    ...(warnings.length > 0 ? { warnings } : {}),
    id: String(row.id),
    branch_id: String(row.branch_id),
    memory_id: row.memory_id ? String(row.memory_id) : null,
    topic_key: String(row.topic_key),
    proposed_content: row.proposed_content ? deserializeContent(String(row.proposed_content)) : null,
    operation: String(row.operation) as WorkingOperation,
    actor_identity: String(row.actor_identity),
    rationale: String(row.rationale),
    created_at: String(row.created_at),
  };
}

export function listWorkingContext(db: DatabaseSync, branchId: string): AIWorkingContextChange[] {
  const rows = db
    .prepare(`SELECT * FROM working_context_changes WHERE branch_id = ? ORDER BY created_at ASC`)
    .all(branchId) as Record<string, unknown>[];

  return rows.map((row) => ({
    id: String(row.id),
    branch_id: String(row.branch_id),
    memory_id: row.memory_id ? String(row.memory_id) : null,
    topic_key: String(row.topic_key),
    proposed_content: row.proposed_content ? deserializeContent(String(row.proposed_content)) : null,
    operation: String(row.operation) as WorkingOperation,
    actor_identity: String(row.actor_identity),
    rationale: String(row.rationale),
    created_at: String(row.created_at),
  }));
}

/**
 * Discards an uncommitted draft from the AI Working Context and records an
 * `UNSTAGE` audit event. Working context rows are drafts, not memory, so this
 * is the one legitimate row deletion (Invariant 5).
 */
export function unstageMemoryChange(
  db: DatabaseSync,
  branchId: string,
  topicKey: string,
  options: { actorIdentity?: string; rationale?: string } = {}
): boolean {
  const branch = getBranch(db, branchId);
  if (!branch) return false;
  const existing = db
    .prepare(`SELECT * FROM working_context_changes WHERE branch_id = ? AND topic_key = ?`)
    .get(branchId, topicKey) as Record<string, unknown> | undefined;
  if (!existing) return false;

  const actorIdentity = options.actorIdentity || 'unknown-actor';
  db.exec('BEGIN');
  try {
    db.prepare(`DELETE FROM working_context_changes WHERE id = ?`).run(String(existing.id));
    appendAuditLog(db, {
      repositoryId: branch.repository_id,
      branchId: branch.id,
      actionType: 'UNSTAGE',
      actorIdentity,
      sourceOrigin: branch.name,
      rationale: guardFreeText(
        options.rationale || `Unstaged draft '${topicKey}' from AI Working Context`,
        'rationale'
      ).value,
      diffPayload: {
        topic_key: topicKey,
        operation: String(existing.operation),
        content_sha256: existing.proposed_content ? sha256(String(existing.proposed_content)) : null,
      },
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return true;
}

/**
 * Commits staged AI Working Context changes into an immutable Memory Checkpoint.
 */
export function commitCheckpoint(
  db: DatabaseSync,
  input: {
    branchId: string;
    actorIdentity: string;
    commitRationale: string;
    sourceOrigin?: string;
    topicKeys?: string[];
  }
): { checkpoint: MemoryCheckpoint; committedUnits: AtomicMemoryUnit[]; warnings?: string[] } {
  const branch = getBranch(db, input.branchId);
  if (!branch) throw new Error(`Branch not found: ${input.branchId}`);
  if (branch.is_main) {
    throw new Error('Protected Main Brain: cannot commit directly to Main Brain.');
  }

  let staged = listWorkingContext(db, branch.id);
  if (input.topicKeys && input.topicKeys.length > 0) {
    const filter = new Set(input.topicKeys);
    staged = staged.filter((s) => filter.has(s.topic_key));
  }
  if (staged.length === 0) {
    throw new Error('No staged changes in AI Working Context to commit.');
  }

  for (const item of staged) {
    assertNotLockedByOther(db, branch.repository_id, branch.id, item.topic_key);
  }

  const existingLineage = getCheckpointLineage(db, branch.head_checkpoint_id, branch.id);
  const nextSeq = existingLineage.length + 1;
  const versionLabel = `${branch.name.toLowerCase().replace(/\s+/g, '-')}-cp.${nextSeq}`;
  const checkpointId = newId('cp');
  const createdAt = nowIso();
  const sourceOrigin = input.sourceOrigin ?? branch.name;
  const warnings: string[] = [];
  const commitRationale = guardFreeText(input.commitRationale, 'commit rationale');
  warnings.push(...commitRationale.warnings);

  const diffSummary = staged.map((s) => ({
    operation: s.operation,
    topic_key: s.topic_key,
    rationale: s.rationale,
  }));

  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO checkpoints (id, repository_id, branch_id, parent_checkpoint_id, version_label, actor_identity, commit_rationale, source_origin, diff_payload, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      checkpointId,
      branch.repository_id,
      branch.id,
      branch.head_checkpoint_id,
      versionLabel,
      input.actorIdentity,
      commitRationale.value,
      sourceOrigin,
      JSON.stringify(diffSummary),
      createdAt
    );

    const committedUnits: AtomicMemoryUnit[] = [];
    const insertUnit = db.prepare(
      `INSERT INTO memory_units (version_id, memory_id, repository_id, branch_id, checkpoint_id, parent_version_id, topic_key, content, status, actor_identity, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const item of staged) {
      const prior = resolveMemory(db, branch.id, item.topic_key, {
        includeUncommitted: false,
        includeArchived: true,
      });

      const versionId = newId('ver');
      const memoryId = prior?.memory_id ?? item.memory_id ?? newId('mem');
      const parentVersionId = prior?.version_id ?? null;
      const status =
        item.operation === 'Delete'
          ? 'Archived'
          : item.operation === 'Add' && !prior
            ? 'Active'
            : 'Modified';
      // Defense in depth: re-guard staged drafts (rows may predate the redactor).
      let stagedContent = item.proposed_content ?? '';
      if (item.operation !== 'Delete') {
        const guarded = guardMemoryContent(stagedContent, item.topic_key);
        stagedContent = guarded.value;
        warnings.push(...guarded.warnings);
      }
      const contentToStore =
        item.operation === 'Delete'
          ? prior
            ? serializeContent(prior.content)
            : serializeContent('')
          : serializeContent(stagedContent);

      insertUnit.run(
        versionId,
        memoryId,
        branch.repository_id,
        branch.id,
        checkpointId,
        parentVersionId,
        item.topic_key,
        contentToStore,
        status,
        input.actorIdentity,
        createdAt
      );

      committedUnits.push({
        version_id: versionId,
        memory_id: memoryId,
        repository_id: branch.repository_id,
        branch_id: branch.id,
        checkpoint_id: checkpointId,
        parent_version_id: parentVersionId,
        topic_key: item.topic_key,
        content: deserializeContent(contentToStore),
        status,
        actor_identity: input.actorIdentity,
        created_at: createdAt,
        origin_metadata: {
          branch_id: branch.id,
          checkpoint_id: checkpointId,
          parent_version_id: parentVersionId,
          timestamp: createdAt,
          actor: input.actorIdentity,
        },
      });

      db.prepare(`DELETE FROM working_context_changes WHERE id = ?`).run(item.id);
    }

    db.prepare(`UPDATE branches SET head_checkpoint_id = ? WHERE id = ?`).run(
      checkpointId,
      branch.id
    );

    appendAuditLog(db, {
      repositoryId: branch.repository_id,
      branchId: branch.id,
      checkpointId,
      actionType: 'MEMORY_CHECKPOINT',
      actorIdentity: input.actorIdentity,
      sourceOrigin,
      rationale: commitRationale.value,
      diffPayload: { changes: diffSummary },
    });

    db.exec('COMMIT');
    return {
      checkpoint: getCheckpoint(db, checkpointId)!,
      committedUnits,
      ...(warnings.length > 0 ? { warnings } : {}),
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function setSyncMode(
  db: DatabaseSync,
  branchId: string,
  syncMode: SyncMode,
  actorIdentity: string
): AIVariant {
  const branch = getBranch(db, branchId);
  if (!branch) throw new Error(`Branch not found: ${branchId}`);
  if (branch.is_main) throw new Error('Main Brain does not use branch sync modes.');

  db.prepare(`UPDATE branches SET sync_mode = ? WHERE id = ?`).run(syncMode, branchId);
  appendAuditLog(db, {
    repositoryId: branch.repository_id,
    branchId,
    actionType: 'CHANGE_SYNC_MODE',
    actorIdentity,
    sourceOrigin: branch.name,
    rationale: `Changed sync mode from ${branch.sync_mode} to ${syncMode}`,
    diffPayload: { previous: branch.sync_mode, next: syncMode },
  });
  return getBranch(db, branchId)!;
}

/**
 * Synchronizes an AI Variant's base_checkpoint_id with Main Brain's latest checkpoint.
 * Respects Follow Main, Pinned Snapshot, and Manual Sync modes, and holds incoming conflicts.
 */
export function syncBranchWithMain(
  db: DatabaseSync,
  branchId: string,
  options: { actorIdentity: string; manualTrigger?: boolean; forceAdvanceOnConflict?: boolean }
): {
  synced: boolean;
  branch: AIVariant;
  heldConflicts: string[];
  reason: string;
} {
  const branch = getBranch(db, branchId);
  if (!branch) throw new Error(`Branch not found: ${branchId}`);
  if (branch.is_main) {
    return { synced: false, branch, heldConflicts: [], reason: 'Branch is Main Brain' };
  }

  if (branch.sync_mode === 'Pinned Snapshot') {
    return {
      synced: false,
      branch,
      heldConflicts: [],
      reason: 'Branch is in Pinned Snapshot mode and locked to its base checkpoint.',
    };
  }

  if (branch.sync_mode === 'Manual Sync' && !options.manualTrigger) {
    return {
      synced: false,
      branch,
      heldConflicts: [],
      reason: 'Branch is in Manual Sync mode; requires explicit manual trigger.',
    };
  }

  const repo = getMainBrain(db, branch.repository_id)!;
  if (branch.base_checkpoint_id === repo.head_checkpoint_id) {
    return {
      synced: true,
      branch,
      heldConflicts: [],
      reason: 'Already up to date with Main Brain.',
    };
  }

  const baseMap = resolveMainSnapshot(db, branch.repository_id, branch.base_checkpoint_id);
  const mainHeadMap = resolveMainSnapshot(db, branch.repository_id, repo.head_checkpoint_id);
  const branchDeltaMap = resolveMemoriesAtCheckpoint(db, branch.head_checkpoint_id, branch.id);
  const workingMap = new Map(listWorkingContext(db, branch.id).map((w) => [w.topic_key, w]));

  // Find topics that changed on Main Brain since branch.base_checkpoint_id
  const mainChangedTopics: string[] = [];
  const allMainKeys = new Set([...baseMap.keys(), ...mainHeadMap.keys()]);
  for (const key of allMainKeys) {
    const bUnit = baseMap.get(key);
    const mUnit = mainHeadMap.get(key);
    const changed =
      !bUnit ||
      !mUnit ||
      bUnit.version_id !== mUnit.version_id;
    if (changed) {
      mainChangedTopics.push(key);
    }
  }

  // Phase 5: a topic Main changed is only a conflict when this branch's own
  // draft/delta disagrees with Main's new state (Canonical JSON). A branch whose
  // change was just merged into Main is therefore not held back by itself.
  const heldConflicts = mainChangedTopics.filter((topic) => {
    const mainUnit = mainHeadMap.get(topic);
    const draft = workingMap.get(topic);
    if (draft) {
      if (!mainUnit) return true;
      return !memoryStateEquals(
        {
          status: draft.operation === 'Delete' ? 'Archived' : 'Active',
          content: draft.operation === 'Delete' ? mainUnit.content : (draft.proposed_content ?? ''),
        },
        mainUnit
      );
    }
    const deltaUnit = branchDeltaMap.get(topic);
    if (!deltaUnit) return false;
    return !mainUnit || !memoryStateEquals(deltaUnit, mainUnit);
  });

  if (heldConflicts.length > 0 && !options.forceAdvanceOnConflict) {
    db.prepare(`UPDATE branches SET pending_sync_conflicts = ? WHERE id = ?`).run(
      JSON.stringify(heldConflicts),
      branch.id
    );
    appendAuditLog(db, {
      repositoryId: branch.repository_id,
      branchId: branch.id,
      actionType: 'SYNC_HELD_FOR_CONFLICT',
      actorIdentity: options.actorIdentity,
      sourceOrigin: 'Main Brain',
      rationale: `Held Main Brain sync (${repo.current_version}) due to local conflict on: ${heldConflicts.join(', ')}`,
      diffPayload: { held_conflicts: heldConflicts, target_checkpoint: repo.head_checkpoint_id },
    });
    return {
      synced: false,
      branch: getBranch(db, branch.id)!,
      heldConflicts,
      reason: `Sync held for manual user validation due to conflicts on: ${heldConflicts.join(', ')}`,
    };
  }

  // Safe to advance base_checkpoint_id
  const shouldAdvanceHead = branch.head_checkpoint_id === branch.base_checkpoint_id;
  db.prepare(
    `UPDATE branches SET base_checkpoint_id = ?, head_checkpoint_id = ?, pending_sync_conflicts = NULL WHERE id = ?`
  ).run(
    repo.head_checkpoint_id,
    shouldAdvanceHead ? repo.head_checkpoint_id : branch.head_checkpoint_id,
    branch.id
  );

  appendAuditLog(db, {
    repositoryId: branch.repository_id,
    branchId: branch.id,
    checkpointId: repo.head_checkpoint_id,
    actionType: 'SYNC_FROM_MAIN',
    actorIdentity: options.actorIdentity,
    sourceOrigin: 'Main Brain',
    rationale: `Synced base snapshot to Main Brain ${repo.current_version}`,
    diffPayload: {
      previous_base: branch.base_checkpoint_id,
      new_base: repo.head_checkpoint_id,
    },
  });

  return {
    synced: true,
    branch: getBranch(db, branch.id)!,
    heldConflicts: [],
    reason: `Synced to Main Brain ${repo.current_version}.`,
  };
}

/**
 * 1-Click Instant Rollback to an earlier Memory Checkpoint without deleting immutable history.
 */
export function rollbackBranch(
  db: DatabaseSync,
  input: {
    branchId: string;
    targetCheckpointId: string;
    actorIdentity: string;
    rationale?: string;
    clearWorkingContext?: boolean;
  }
): AIVariant {
  const branch = getBranch(db, input.branchId);
  if (!branch) throw new Error(`Branch not found: ${input.branchId}`);

  const targetCp = getCheckpoint(db, input.targetCheckpointId);
  if (!targetCp || targetCp.repository_id !== branch.repository_id) {
    throw new Error(`Invalid target checkpoint: ${input.targetCheckpointId}`);
  }

  // Verify targetCheckpointId is in the branch's lineage (or is its base_checkpoint_id)
  const lineage = getCheckpointLineage(
    db,
    branch.head_checkpoint_id,
    branch.is_main ? undefined : branch.id
  );
  const validIds = new Set(lineage.map((c) => c.id));
  if (!branch.is_main) validIds.add(branch.base_checkpoint_id);

  if (!validIds.has(input.targetCheckpointId)) {
    throw new Error(
      `Checkpoint ${input.targetCheckpointId} is not in the active lineage of branch ${branch.name}`
    );
  }

  db.exec('BEGIN');
  try {
    db.prepare(`UPDATE branches SET head_checkpoint_id = ? WHERE id = ?`).run(
      input.targetCheckpointId,
      branch.id
    );

    if (branch.is_main) {
      db.prepare(
        `UPDATE repositories SET head_checkpoint_id = ?, current_version = ? WHERE id = ?`
      ).run(input.targetCheckpointId, targetCp.version_label, branch.repository_id);
    }

    const clearedDrafts: string[] = [];
    if (input.clearWorkingContext ?? true) {
      const drafts = db
        .prepare(`SELECT topic_key FROM working_context_changes WHERE branch_id = ? ORDER BY topic_key`)
        .all(branch.id) as Array<{ topic_key: string }>;
      clearedDrafts.push(...drafts.map((d) => d.topic_key));
      db.prepare(`DELETE FROM working_context_changes WHERE branch_id = ?`).run(branch.id);
    }

    appendAuditLog(db, {
      repositoryId: branch.repository_id,
      branchId: branch.id,
      checkpointId: input.targetCheckpointId,
      actionType: 'ROLLBACK_CHECKPOINT',
      actorIdentity: input.actorIdentity,
      sourceOrigin: branch.name,
      rationale: input.rationale ?? `Rolled back ${branch.name} to ${targetCp.version_label}`,
      diffPayload: {
        from_checkpoint_id: branch.head_checkpoint_id,
        to_checkpoint_id: input.targetCheckpointId,
        cleared_working_context: clearedDrafts,
      },
    });

    db.exec('COMMIT');
    return mapBranchRow(
      db.prepare(`SELECT * FROM branches WHERE id = ?`).get(branch.id) as Record<string, unknown>
    );
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
