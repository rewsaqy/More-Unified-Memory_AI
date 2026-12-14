import type { DatabaseSync } from 'node:sqlite';
import type {
  AIVariant,
  AtomicMemoryUnit,
  AuditLogEntry,
  EffectiveMemory,
  MainBrain,
  MemoryCheckpoint,
} from '../types/index.ts';
import {
  appendAuditLog,
  deserializeContent,
  getCheckpointLineage,
  mapAuditRow,
  mapBranchRow,
  mapCheckpointRow,
  mapMainBrainRow,
  mapMemoryRow,
  newId,
  nowIso,
  serializeContent,
} from './utils.ts';
import { guardFreeText, guardMemoryContent } from './security/content-guard.ts';

export interface CreateMainBrainInput {
  name: string;
  description?: string;
  actorIdentity: string;
  initialMemories?: Array<{
    topic_key: string;
    content: Record<string, unknown> | string;
  }>;
}

/**
 * Phase 1: Initialize a protected Main Brain repository with an initial v1.0 checkpoint
 * and optional verified seed memories.
 */
export function createMainBrain(
  db: DatabaseSync,
  input: CreateMainBrainInput
): {
  repository: MainBrain;
  mainBranch: AIVariant;
  initialCheckpoint: MemoryCheckpoint;
  memories: AtomicMemoryUnit[];
  warnings?: string[];
} {
  // Invariansi 4: seed/initial memories pass the same boundary as every other write.
  const warnings: string[] = [];
  const description = guardFreeText(input.description ?? '', 'repository description');
  warnings.push(...description.warnings);
  const initialMemories = (input.initialMemories ?? []).map((m) => {
    const guarded = guardMemoryContent(m.content, m.topic_key);
    warnings.push(...guarded.warnings);
    return { topic_key: m.topic_key, content: guarded.value };
  });

  const repoId = newId('repo');
  const mainBranchId = newId('br');
  const initialCpId = newId('cp');
  const timestamp = nowIso();

  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO repositories (id, name, description, current_version, head_checkpoint_id, created_at)
       VALUES (?, ?, ?, 'v1.0', ?, ?)`
    ).run(repoId, input.name, description.value, initialCpId, timestamp);

    db.prepare(
      `INSERT INTO branches (id, repository_id, name, role_description, is_main, base_checkpoint_id, head_checkpoint_id, sync_mode, status, created_at)
       VALUES (?, ?, 'Main Brain', 'Protected Single Source of Truth', 1, ?, ?, 'Manual Sync', 'Active', ?)`
    ).run(mainBranchId, repoId, initialCpId, initialCpId, timestamp);

    const diffPayload = initialMemories.map((m) => ({
      operation: 'Add',
      topic_key: m.topic_key,
    }));

    db.prepare(
      `INSERT INTO checkpoints (id, repository_id, branch_id, parent_checkpoint_id, version_label, actor_identity, commit_rationale, source_origin, diff_payload, created_at)
       VALUES (?, ?, ?, NULL, 'v1.0', ?, 'Initialize Main Brain v1.0', 'Main Brain', ?, ?)`
    ).run(
      initialCpId,
      repoId,
      mainBranchId,
      input.actorIdentity,
      JSON.stringify(diffPayload),
      timestamp
    );

    const createdMemories: AtomicMemoryUnit[] = [];
    const insertMem = db.prepare(
      `INSERT INTO memory_units (version_id, memory_id, repository_id, branch_id, checkpoint_id, parent_version_id, topic_key, content, status, actor_identity, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 'Active', ?, ?)`
    );

    for (const mem of initialMemories) {
      const versionId = newId('ver');
      const memoryId = newId('mem');
      insertMem.run(
        versionId,
        memoryId,
        repoId,
        mainBranchId,
        initialCpId,
        mem.topic_key,
        serializeContent(mem.content),
        input.actorIdentity,
        timestamp
      );
      createdMemories.push({
        version_id: versionId,
        memory_id: memoryId,
        repository_id: repoId,
        branch_id: mainBranchId,
        checkpoint_id: initialCpId,
        parent_version_id: null,
        topic_key: mem.topic_key,
        content: mem.content,
        status: 'Active',
        actor_identity: input.actorIdentity,
        created_at: timestamp,
        origin_metadata: {
          branch_id: mainBranchId,
          checkpoint_id: initialCpId,
          parent_version_id: null,
          timestamp,
          actor: input.actorIdentity,
        },
      });
    }

    appendAuditLog(db, {
      repositoryId: repoId,
      branchId: mainBranchId,
      checkpointId: initialCpId,
      actionType: 'INIT_MAIN_BRAIN',
      actorIdentity: input.actorIdentity,
      sourceOrigin: 'Main Brain',
      rationale: 'Initialize Main Brain v1.0',
      diffPayload: { initial_memory_count: createdMemories.length },
    });

    db.exec('COMMIT');

    return {
      repository: getMainBrain(db, repoId)!,
      mainBranch: getBranch(db, mainBranchId)!,
      initialCheckpoint: getCheckpoint(db, initialCpId)!,
      memories: createdMemories,
      ...(warnings.length > 0 ? { warnings } : {}),
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getMainBrain(db: DatabaseSync, repoId: string): MainBrain | null {
  const row = db.prepare(`SELECT * FROM repositories WHERE id = ?`).get(repoId) as
    | Record<string, unknown>
    | undefined;
  return row ? mapMainBrainRow(row) : null;
}

export function listMainBrains(db: DatabaseSync): MainBrain[] {
  const rows = db
    .prepare(`SELECT * FROM repositories ORDER BY created_at DESC`)
    .all() as Record<string, unknown>[];
  return rows.map(mapMainBrainRow);
}

export function getBranch(db: DatabaseSync, branchId: string): AIVariant | null {
  const row = db.prepare(`SELECT * FROM branches WHERE id = ?`).get(branchId) as
    | Record<string, unknown>
    | undefined;
  return row ? mapBranchRow(row) : null;
}

export function getMainBranch(db: DatabaseSync, repoId: string): AIVariant | null {
  const row = db
    .prepare(`SELECT * FROM branches WHERE repository_id = ? AND is_main = 1`)
    .get(repoId) as Record<string, unknown> | undefined;
  return row ? mapBranchRow(row) : null;
}

export function listBranches(db: DatabaseSync, repoId: string): AIVariant[] {
  const rows = db
    .prepare(`SELECT * FROM branches WHERE repository_id = ? ORDER BY is_main DESC, created_at ASC`)
    .all(repoId) as Record<string, unknown>[];
  return rows.map(mapBranchRow);
}

export function getCheckpoint(db: DatabaseSync, checkpointId: string): MemoryCheckpoint | null {
  const row = db.prepare(`SELECT * FROM checkpoints WHERE id = ?`).get(checkpointId) as
    | Record<string, unknown>
    | undefined;
  return row ? mapCheckpointRow(row) : null;
}

export function getCheckpointHistory(db: DatabaseSync, branchId: string): MemoryCheckpoint[] {
  const branch = getBranch(db, branchId);
  if (!branch) return [];
  return getCheckpointLineage(db, branch.head_checkpoint_id, branch.is_main ? undefined : branch.id);
}

export function listAllRepoCheckpoints(db: DatabaseSync, repoId: string): MemoryCheckpoint[] {
  const rows = db
    .prepare(`SELECT * FROM checkpoints WHERE repository_id = ? ORDER BY created_at ASC`)
    .all(repoId) as Record<string, unknown>[];
  return rows.map(mapCheckpointRow);
}

export function getAuditTrail(
  db: DatabaseSync,
  repoId: string,
  branchId?: string
): AuditLogEntry[] {
  if (branchId) {
    const rows = db
      .prepare(
        `SELECT * FROM audit_logs WHERE repository_id = ? AND branch_id = ? ORDER BY created_at DESC, rowid DESC`
      )
      .all(repoId, branchId) as Record<string, unknown>[];
    return rows.map(mapAuditRow);
  }
  const rows = db
    .prepare(`SELECT * FROM audit_logs WHERE repository_id = ? ORDER BY created_at DESC, rowid DESC`)
    .all(repoId) as Record<string, unknown>[];
  return rows.map(mapAuditRow);
}

/**
 * Resolves committed memories at a specific checkpoint by walking its lineage newest-first.
 * Used for both Base Layer resolution and 3-way diffing.
 */
export function resolveMemoriesAtCheckpoint(
  db: DatabaseSync,
  checkpointId: string,
  restrictToBranchId?: string
): Map<string, AtomicMemoryUnit> {
  const lineage = getCheckpointLineage(db, checkpointId, restrictToBranchId);
  const resolved = new Map<string, AtomicMemoryUnit>();
  const stmt = db.prepare(`SELECT * FROM memory_units WHERE checkpoint_id = ?`);

  for (const cp of lineage) {
    const rows = stmt.all(cp.id) as Record<string, unknown>[];
    for (const row of rows) {
      const unit = mapMemoryRow(row);
      if (!resolved.has(unit.topic_key)) {
        resolved.set(unit.topic_key, unit);
      }
    }
  }

  return resolved;
}

/**
 * Resolves a Main Brain snapshot. The lineage walk is restricted to the Main
 * Brain branch, so a Base Layer can never pull in another AI Variant's delta
 * (Invariansi 2 — Strict Branch Isolation).
 */
export function resolveMainSnapshot(
  db: DatabaseSync,
  repositoryId: string,
  checkpointId: string
): Map<string, AtomicMemoryUnit> {
  const mainBranch = getMainBranch(db, repositoryId);
  if (!mainBranch) return new Map();
  return resolveMemoriesAtCheckpoint(db, checkpointId, mainBranch.id);
}

/**
 * Phase 1: Reference-Based Inheritance Read Resolution (Base + Delta + optional AI Working Context).
 * 1. Check uncommitted AI Working Context (if includeUncommitted = true)
 * 2. Check Branch Delta Layer (committed checkpoints on this branch up to head_checkpoint_id)
 * 3. Fallback to Referenced Base Layer (Main Brain snapshot at branch.base_checkpoint_id)
 */
export function resolveMemory(
  db: DatabaseSync,
  branchId: string,
  topicKey: string,
  options: { includeUncommitted?: boolean; includeArchived?: boolean } = {}
): EffectiveMemory | null {
  const branch = getBranch(db, branchId);
  if (!branch) {
    throw new Error(`Branch not found: ${branchId}`);
  }

  const includeUncommitted = options.includeUncommitted ?? true;
  const includeArchived = options.includeArchived ?? false;

  // 1. Check AI Working Context (uncommitted staged changes)
  if (includeUncommitted && !branch.is_main) {
    const staged = db
      .prepare(`SELECT * FROM working_context_changes WHERE branch_id = ? AND topic_key = ?`)
      .get(branchId, topicKey) as Record<string, unknown> | undefined;

    if (staged) {
      const op = String(staged.operation) as EffectiveMemory['working_operation'];
      if (op === 'Delete' && !includeArchived) {
        return null;
      }
      const status = op === 'Delete' ? 'Archived' : op === 'Add' ? 'Active' : 'Modified';
      const createdAt = String(staged.created_at);
      const actor = String(staged.actor_identity);
      return {
        version_id: String(staged.id),
        memory_id: staged.memory_id ? String(staged.memory_id) : String(staged.id),
        repository_id: branch.repository_id,
        branch_id: branch.id,
        checkpoint_id: 'UNCOMMITTED',
        parent_version_id: null,
        topic_key: topicKey,
        content: staged.proposed_content ? deserializeContent(String(staged.proposed_content)) : '',
        status,
        actor_identity: actor,
        created_at: createdAt,
        origin_metadata: {
          branch_id: branch.id,
          checkpoint_id: 'UNCOMMITTED',
          parent_version_id: null,
          timestamp: createdAt,
          actor,
        },
        source_layer: 'working_context',
        uncommitted: true,
        working_operation: op,
      };
    }
  }

  // 2. Check Delta Layer (only for non-main branches)
  if (!branch.is_main) {
    const deltaMap = resolveMemoriesAtCheckpoint(db, branch.head_checkpoint_id, branch.id);
    const deltaUnit = deltaMap.get(topicKey);
    if (deltaUnit) {
      if (deltaUnit.status === 'Archived' && !includeArchived) {
        return null;
      }
      return { ...deltaUnit, source_layer: 'delta' };
    }
  }

  // 3. Fallback to Base Layer (or Main Brain's own head if branch.is_main)
  const targetBaseCp = branch.is_main ? branch.head_checkpoint_id : branch.base_checkpoint_id;
  const baseMap = resolveMainSnapshot(db, branch.repository_id, targetBaseCp);
  const baseUnit = baseMap.get(topicKey);
  if (!baseUnit) return null;
  if (baseUnit.status === 'Archived' && !includeArchived) {
    return null;
  }
  return { ...baseUnit, source_layer: 'base' };
}

/**
 * Lists all effective memories for a branch by composing Base Layer + Delta Layer (+ Working Context).
 */
export function listEffectiveMemories(
  db: DatabaseSync,
  branchId: string,
  options: { includeUncommitted?: boolean; includeArchived?: boolean } = {}
): EffectiveMemory[] {
  const branch = getBranch(db, branchId);
  if (!branch) {
    throw new Error(`Branch not found: ${branchId}`);
  }

  const includeUncommitted = options.includeUncommitted ?? true;
  const includeArchived = options.includeArchived ?? false;

  const composed = new Map<string, EffectiveMemory>();

  // Base Layer
  const baseCp = branch.is_main ? branch.head_checkpoint_id : branch.base_checkpoint_id;
  const baseMap = resolveMainSnapshot(db, branch.repository_id, baseCp);
  for (const [key, unit] of baseMap.entries()) {
    composed.set(key, { ...unit, source_layer: 'base' });
  }

  // Delta Layer
  if (!branch.is_main) {
    const deltaMap = resolveMemoriesAtCheckpoint(db, branch.head_checkpoint_id, branch.id);
    for (const [key, unit] of deltaMap.entries()) {
      composed.set(key, { ...unit, source_layer: 'delta' });
    }
  }

  // Working Context Layer
  if (includeUncommitted && !branch.is_main) {
    const stagedRows = db
      .prepare(`SELECT * FROM working_context_changes WHERE branch_id = ?`)
      .all(branchId) as Record<string, unknown>[];

    for (const staged of stagedRows) {
      const topicKey = String(staged.topic_key);
      const op = String(staged.operation) as EffectiveMemory['working_operation'];
      const status = op === 'Delete' ? 'Archived' : op === 'Add' ? 'Active' : 'Modified';
      const createdAt = String(staged.created_at);
      const actor = String(staged.actor_identity);
      composed.set(topicKey, {
        version_id: String(staged.id),
        memory_id: staged.memory_id ? String(staged.memory_id) : String(staged.id),
        repository_id: branch.repository_id,
        branch_id: branch.id,
        checkpoint_id: 'UNCOMMITTED',
        parent_version_id: null,
        topic_key: topicKey,
        content: staged.proposed_content ? deserializeContent(String(staged.proposed_content)) : '',
        status,
        actor_identity: actor,
        created_at: createdAt,
        origin_metadata: {
          branch_id: branch.id,
          checkpoint_id: 'UNCOMMITTED',
          parent_version_id: null,
          timestamp: createdAt,
          actor,
        },
        source_layer: 'working_context',
        uncommitted: true,
        working_operation: op,
      });
    }
  }

  const results = Array.from(composed.values());
  if (!includeArchived) {
    return results.filter((m) => m.status !== 'Archived');
  }
  return results;
}
