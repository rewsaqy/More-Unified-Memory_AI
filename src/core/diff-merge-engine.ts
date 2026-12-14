import type { DatabaseSync } from 'node:sqlite';
import type {
  AtomicMemoryUnit,
  BranchDiffReport,
  ConflictResolutionOption,
  MemoryCheckpoint,
  MemoryStatus,
  MergeResult,
  SelectiveMergeItemInput,
  SemanticDiffItem,
} from '../types/index.ts';
import {
  getBranch,
  getCheckpoint,
  getMainBrain,
  getMainBranch,
  listBranches,
  resolveMainSnapshot,
  resolveMemoriesAtCheckpoint,
} from './memory-engine.ts';
import { guardFreeText, guardMemoryContent } from './security/content-guard.ts';
import { syncBranchWithMain } from './vcs-engine.ts';
import {
  appendAuditLog,
  incrementSemverMinor,
  memoryStateEquals,
  newId,
  nowIso,
  serializeContent,
} from './utils.ts';

/** Canonical-JSON comparison (Phase 5): key order and lifecycle label never create a diff. */
function contentEquals(a: AtomicMemoryUnit, b: AtomicMemoryUnit): boolean {
  return memoryStateEquals(a, b);
}

/**
 * The four explicit conflict resolutions. The Combine option keeps the
 * baseline literal 'Combine / Edit Manual' everywhere (types, engine, REST,
 * web UI, tests) — one spelling, no alias.
 */
export const CONFLICT_RESOLUTION_OPTIONS: readonly ConflictResolutionOption[] = [
  'Keep Main',
  'Accept Branch',
  'Combine / Edit Manual',
  'Keep Isolated',
] as const;

const RESOLUTION_LIST = CONFLICT_RESOLUTION_OPTIONS.join(' | ');

function isNonEmptyManualContent(value: unknown): value is Record<string, unknown> | string {
  if (typeof value === 'string') return value.trim().length > 0;
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return Object.keys(value).length > 0;
  }
  return false;
}

/**
 * Next Main Brain version: one minor step above the highest label ever used on
 * Main Brain, so a merge after a rollback never reuses an existing label.
 */
function nextMainVersion(db: DatabaseSync, mainBranchId: string, currentVersion: string): string {
  const labels = (
    db.prepare(`SELECT version_label FROM checkpoints WHERE branch_id = ?`).all(mainBranchId) as Array<{
      version_label: string;
    }>
  ).map((r) => r.version_label);
  const parse = (v: string) => /^v?(\d+)\.(\d+)$/.exec(v.trim());
  let best = currentVersion;
  let bestParsed = parse(currentVersion);
  for (const label of labels) {
    const m = parse(label);
    if (!m) continue;
    if (
      !bestParsed ||
      Number(m[1]) > Number(bestParsed[1]) ||
      (Number(m[1]) === Number(bestParsed[1]) && Number(m[2]) > Number(bestParsed[2]))
    ) {
      best = label;
      bestParsed = m;
    }
  }
  return incrementSemverMinor(best);
}

/**
 * Phase 3: 3-Way Semantic Diff comparing Target Branch against Main Brain
 * using their common ancestor (branch.base_checkpoint_id).
 */
export function computeBranchDiff(db: DatabaseSync, targetBranchId: string): BranchDiffReport {
  const targetBranch = getBranch(db, targetBranchId);
  if (!targetBranch) throw new Error(`Target branch not found: ${targetBranchId}`);
  if (targetBranch.is_main) {
    throw new Error('Cannot diff Main Brain against itself.');
  }

  const repo = getMainBrain(db, targetBranch.repository_id)!;
  const mainBranch = getMainBranch(db, repo.id)!;

  const baseMap = resolveMainSnapshot(db, repo.id, targetBranch.base_checkpoint_id);
  const mainMap = resolveMainSnapshot(db, repo.id, mainBranch.head_checkpoint_id);
  const branchDeltaMap = resolveMemoriesAtCheckpoint(
    db,
    targetBranch.head_checkpoint_id,
    targetBranch.id
  );

  const items: SemanticDiffItem[] = [];

  for (const [topicKey, branchUnit] of branchDeltaMap.entries()) {
    const baseUnit = baseMap.get(topicKey) ?? null;
    const mainUnit = mainMap.get(topicKey) ?? null;

    const mainChangedSinceBase =
      (!baseUnit && mainUnit !== null) ||
      (baseUnit !== null && mainUnit !== null && baseUnit.version_id !== mainUnit.version_id);

    if (mainChangedSinceBase && mainUnit && !contentEquals(mainUnit, branchUnit)) {
      items.push({
        topic_key: topicKey,
        category: 'Conflict',
        memory_id: branchUnit.memory_id,
        base_memory: baseUnit,
        main_memory: mainUnit,
        branch_memory: branchUnit,
        reason: `Both Main Brain and ${targetBranch.name} modified '${topicKey}' since base snapshot.`,
      });
      continue;
    }

    if (branchUnit.status === 'Archived') {
      items.push({
        topic_key: topicKey,
        category: 'Delete',
        memory_id: branchUnit.memory_id,
        base_memory: baseUnit,
        main_memory: mainUnit,
        branch_memory: branchUnit,
        reason: `${targetBranch.name} archived '${topicKey}' (soft-delete).`,
      });
      continue;
    }

    if (!mainUnit) {
      items.push({
        topic_key: topicKey,
        category: 'Add',
        memory_id: branchUnit.memory_id,
        base_memory: baseUnit,
        main_memory: null,
        branch_memory: branchUnit,
        reason: `New memory added in ${targetBranch.name}.`,
      });
      continue;
    }

    // If Main already has the exact same content, skip as clean no-op
    if (contentEquals(mainUnit, branchUnit)) {
      continue;
    }

    items.push({
      topic_key: topicKey,
      category: 'Update',
      memory_id: branchUnit.memory_id,
      base_memory: baseUnit,
      main_memory: mainUnit,
      branch_memory: branchUnit,
      reason: `Clean update to '${topicKey}' from ${targetBranch.name}.`,
    });
  }

  const summary = {
    total: items.length,
    add: items.filter((i) => i.category === 'Add').length,
    update: items.filter((i) => i.category === 'Update').length,
    delete: items.filter((i) => i.category === 'Delete').length,
    conflict: items.filter((i) => i.category === 'Conflict').length,
  };

  return {
    repository_id: repo.id,
    main_branch_id: mainBranch.id,
    target_branch_id: targetBranch.id,
    target_branch_name: targetBranch.name,
    base_checkpoint_id: targetBranch.base_checkpoint_id,
    main_head_checkpoint_id: mainBranch.head_checkpoint_id,
    branch_head_checkpoint_id: targetBranch.head_checkpoint_id,
    summary,
    items,
  };
}

export interface SelectiveMergeInput {
  targetBranchId: string;
  actorIdentity: string;
  commitRationale: string;
  selections: SelectiveMergeItemInput[];
}

/**
 * Phase 3: Selective Memory Merge (Cherry-pick) from an AI Variant into Main Brain.
 * Enforces explicit conflict resolution and increments Main Brain version (e.g. v1.0 -> v1.1)
 * without mutating historical checkpoints.
 */
export function selectiveMergeToMain(
  db: DatabaseSync,
  input: SelectiveMergeInput
): MergeResult {
  if (!Array.isArray(input.selections) || input.selections.length === 0) {
    throw new Error('Selective Merge requires at least one selected memory topic.');
  }

  // Phase 5: validate every selection up front, before anything is written.
  const seenTopics = new Set<string>();
  for (const sel of input.selections) {
    if (!sel || typeof sel.topic_key !== 'string' || sel.topic_key.length === 0) {
      throw new Error('Each Selective Merge selection requires a non-empty topic_key.');
    }
    if (seenTopics.has(sel.topic_key)) {
      throw new Error(`Topic '${sel.topic_key}' is selected more than once.`);
    }
    seenTopics.add(sel.topic_key);
    if (
      sel.resolution !== undefined &&
      !CONFLICT_RESOLUTION_OPTIONS.includes(sel.resolution as ConflictResolutionOption)
    ) {
      throw new Error(
        `Invalid resolution '${String(sel.resolution)}' for '${sel.topic_key}'. Use one of: ${RESOLUTION_LIST}.`
      );
    }
    if (sel.manual_content !== undefined && sel.resolution !== 'Combine / Edit Manual') {
      throw new Error(
        `manual_content on '${sel.topic_key}' is only valid with resolution 'Combine / Edit Manual'.`
      );
    }
  }

  const diffReport = computeBranchDiff(db, input.targetBranchId);
  const targetBranch = getBranch(db, input.targetBranchId)!;
  const repo = getMainBrain(db, targetBranch.repository_id)!;
  const mainBranch = getMainBranch(db, repo.id)!;

  const diffMap = new Map(diffReport.items.map((item) => [item.topic_key, item]));

  const toApply: Array<{
    topicKey: string;
    memoryId: string;
    parentVersionId: string | null;
    content: Record<string, unknown> | string;
    status: MemoryStatus;
    operation: string;
  }> = [];

  const keptMainTopics: string[] = [];
  const isolatedTopics: string[] = [];

  for (const sel of input.selections) {
    const diffItem = diffMap.get(sel.topic_key);
    if (!diffItem) {
      throw new Error(`Topic '${sel.topic_key}' is not in the diff report for ${targetBranch.name}.`);
    }

    if (diffItem.category === 'Conflict' && !sel.resolution) {
      throw new Error(
        `Conflict on '${sel.topic_key}' requires explicit resolution: ${RESOLUTION_LIST}.`
      );
    }

    if (sel.resolution === 'Keep Main') {
      keptMainTopics.push(sel.topic_key);
      continue;
    }

    if (sel.resolution === 'Keep Isolated') {
      isolatedTopics.push(sel.topic_key);
      continue;
    }

    if (sel.resolution === 'Combine / Edit Manual') {
      if (!isNonEmptyManualContent(sel.manual_content)) {
        throw new Error(
          `Non-empty manual_content (text or JSON object) is required for 'Combine / Edit Manual' on '${sel.topic_key}'.`
        );
      }
      toApply.push({
        topicKey: sel.topic_key,
        memoryId: diffItem.main_memory?.memory_id ?? diffItem.memory_id,
        parentVersionId: diffItem.main_memory?.version_id ?? null,
        content: sel.manual_content,
        status: diffItem.main_memory ? 'Modified' : 'Active',
        operation: 'Combine / Edit Manual',
      });
      continue;
    }

    // Add, Update, Delete, or Conflict -> Accept Branch
    const branchMem = diffItem.branch_memory!;
    const nextStatus: MemoryStatus =
      diffItem.category === 'Delete'
        ? 'Archived'
        : diffItem.category === 'Add'
          ? 'Active'
          : 'Modified';

    toApply.push({
      topicKey: sel.topic_key,
      memoryId: diffItem.main_memory?.memory_id ?? branchMem.memory_id,
      parentVersionId: diffItem.main_memory?.version_id ?? null,
      content: branchMem.content,
      status: nextStatus,
      operation: diffItem.category,
    });
  }

  if (toApply.length === 0) {
    throw new Error(
      `Selective Merge produced no changes (all selections were Keep Main / Keep Isolated); Main Brain stays at ${repo.current_version}.`
    );
  }

  // Invariant 4: everything entering Main Brain via merge (including manual edits)
  // passes the Secret Redaction + size guard before the new checkpoint is built.
  const warnings: string[] = [];
  for (const item of toApply) {
    if (item.status === 'Archived') continue;
    const guarded = guardMemoryContent(item.content, item.topicKey);
    item.content = guarded.value;
    warnings.push(...guarded.warnings);
  }
  const commitRationale = guardFreeText(input.commitRationale, 'merge rationale');
  warnings.push(...commitRationale.warnings);

  const previousVersion = repo.current_version;
  const newVersion = nextMainVersion(db, mainBranch.id, previousVersion);
  const newCheckpointId = newId('cp');
  const createdAt = nowIso();

  const diffPayload = toApply.map((item) => ({
    topic_key: item.topicKey,
    operation: item.operation,
    status: item.status,
  }));

  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO checkpoints (id, repository_id, branch_id, parent_checkpoint_id, version_label, actor_identity, commit_rationale, source_origin, diff_payload, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newCheckpointId,
      repo.id,
      mainBranch.id,
      mainBranch.head_checkpoint_id,
      newVersion,
      input.actorIdentity,
      commitRationale.value,
      targetBranch.name,
      JSON.stringify(diffPayload),
      createdAt
    );

    const insertMem = db.prepare(
      `INSERT INTO memory_units (version_id, memory_id, repository_id, branch_id, checkpoint_id, parent_version_id, topic_key, content, status, actor_identity, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const item of toApply) {
      insertMem.run(
        newId('ver'),
        item.memoryId,
        repo.id,
        mainBranch.id,
        newCheckpointId,
        item.parentVersionId,
        item.topicKey,
        serializeContent(item.content),
        item.status,
        input.actorIdentity,
        createdAt
      );
    }

    db.prepare(
      `UPDATE repositories SET current_version = ?, head_checkpoint_id = ? WHERE id = ?`
    ).run(newVersion, newCheckpointId, repo.id);

    db.prepare(`UPDATE branches SET head_checkpoint_id = ? WHERE id = ?`).run(
      newCheckpointId,
      mainBranch.id
    );

    appendAuditLog(db, {
      repositoryId: repo.id,
      branchId: mainBranch.id,
      checkpointId: newCheckpointId,
      actionType: 'SELECTIVE_MERGE',
      actorIdentity: input.actorIdentity,
      sourceOrigin: targetBranch.name,
      rationale: commitRationale.value,
      diffPayload: {
        from_branch: targetBranch.name,
        previous_version: previousVersion,
        new_version: newVersion,
        merged_topics: toApply.map((t) => t.topicKey),
        kept_main_topics: keptMainTopics,
        isolated_topics: isolatedTopics,
      },
    });

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  // Propagate to Follow Main branches automatically (holding any conflicting topics)
  const allBranches = listBranches(db, repo.id);
  for (const b of allBranches) {
    if (!b.is_main && b.sync_mode === 'Follow Main' && b.status === 'Active') {
      syncBranchWithMain(db, b.id, {
        actorIdentity: 'System (Follow Main)',
        manualTrigger: false,
      });
    }
  }

  return {
    new_main_checkpoint: getCheckpoint(db, newCheckpointId)!,
    previous_version: previousVersion,
    new_version: newVersion,
    merged_topics: toApply.map((t) => t.topicKey),
    kept_main_topics: keptMainTopics,
    isolated_topics: isolatedTopics,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}
