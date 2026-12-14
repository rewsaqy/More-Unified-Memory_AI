import type { Express } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { getBranch } from '../../core/memory-engine.ts';
import {
  commitCheckpoint,
  createAIVariant,
  listWorkingContext,
  rollbackBranch,
  setSyncMode,
  stageMemoryChange,
  syncBranchWithMain,
  unstageMemoryChange,
} from '../../core/vcs-engine.ts';
import {
  computeBranchDiff,
  selectiveMergeToMain,
} from '../../core/diff-merge-engine.ts';
import { dataTrustMarker } from '../../core/security/sanitizer.ts';
import {
  actorSchema,
  errorMessage,
  idSchema,
  memoryContentSchema,
  resolutionSchema,
  syncModeSchema,
  textSchema,
  topicKeySchema,
  validate,
} from '../validation.ts';

const createBranchBody = z.object({
  name: z.string().min(1).max(100),
  roleDescription: textSchema.optional(),
  syncMode: syncModeSchema.optional(),
  pinnedCheckpointId: idSchema.optional(),
  actorIdentity: actorSchema.optional(),
});

const stageBody = z.object({
  topicKey: topicKeySchema,
  operation: z.enum(['Add', 'Update', 'Delete']),
  proposedContent: memoryContentSchema.optional(),
  actorIdentity: actorSchema.optional(),
  rationale: textSchema.optional(),
});

const unstageBody = z.object({
  actorIdentity: actorSchema.optional(),
  rationale: textSchema.optional(),
});

const commitBody = z.object({
  actorIdentity: actorSchema.optional(),
  commitRationale: textSchema.optional(),
  sourceOrigin: z.string().max(200).optional(),
  topicKeys: z.array(topicKeySchema).max(1000).optional(),
});

const rollbackBody = z.object({
  targetCheckpointId: idSchema,
  actorIdentity: actorSchema.optional(),
  rationale: textSchema.optional(),
  clearWorkingContext: z.boolean().optional(),
});

const syncModeBody = z.object({
  syncMode: syncModeSchema,
  actorIdentity: actorSchema.optional(),
});

const syncBody = z.object({
  actorIdentity: actorSchema.optional(),
  manualTrigger: z.boolean().optional(),
  forceAdvanceOnConflict: z.boolean().optional(),
});

const mergeBody = z.object({
  actorIdentity: actorSchema.optional(),
  commitRationale: textSchema.optional(),
  selections: z
    .array(
      z.object({
        topic_key: topicKeySchema,
        resolution: resolutionSchema.optional(),
        manual_content: memoryContentSchema.optional(),
      })
    )
    .min(1)
    .max(1000),
});

/** Routes for AI Variants (branches) and their VCS operations. */
export function registerBranchRoutes(app: Express, db: DatabaseSync): void {
  app.post('/api/repositories/:repoId/branches', (req, res) => {
    const body = validate(createBranchBody, req.body, res);
    if (!body) return;
    try {
      const branch = createAIVariant(db, {
        repositoryId: req.params.repoId,
        name: body.name,
        roleDescription: body.roleDescription,
        syncMode: body.syncMode,
        pinnedCheckpointId: body.pinnedCheckpointId,
        actorIdentity: body.actorIdentity || 'human@user',
      });
      res.status(201).json({ branch });
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  });

  app.get('/api/branches/:branchId/working-context', (req, res) => {
    const branch = getBranch(db, req.params.branchId);
    if (!branch) {
      res.status(404).json({ error: 'Branch not found' });
      return;
    }
    res.json({ changes: listWorkingContext(db, branch.id) });
  });

  app.post('/api/branches/:branchId/working-context', (req, res) => {
    const body = validate(stageBody, req.body, res);
    if (!body) return;
    try {
      const change = stageMemoryChange(db, {
        branchId: req.params.branchId,
        topicKey: body.topicKey,
        operation: body.operation,
        proposedContent: body.proposedContent,
        actorIdentity: body.actorIdentity || 'ai-agent',
        rationale: body.rationale || 'Staged in AI Working Context',
      });
      res.status(201).json({ change });
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  });

  app.delete('/api/branches/:branchId/working-context/:topicKey', (req, res) => {
    const body = validate(unstageBody, req.body ?? {}, res);
    if (!body) return;
    const queryActor = typeof req.query.actorIdentity === 'string' ? req.query.actorIdentity : undefined;
    const removed = unstageMemoryChange(db, req.params.branchId, req.params.topicKey, {
      actorIdentity: body.actorIdentity ?? queryActor ?? 'human@user',
      rationale: body.rationale,
    });
    res.json({ removed });
  });

  app.post('/api/branches/:branchId/checkpoints', (req, res) => {
    const body = validate(commitBody, req.body ?? {}, res);
    if (!body) return;
    try {
      const result = commitCheckpoint(db, {
        branchId: req.params.branchId,
        actorIdentity: body.actorIdentity || 'ai-agent',
        commitRationale: body.commitRationale || 'Memory Checkpoint',
        sourceOrigin: body.sourceOrigin,
        topicKeys: body.topicKeys,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  });

  app.post('/api/branches/:branchId/rollback', (req, res) => {
    const body = validate(rollbackBody, req.body, res);
    if (!body) return;
    try {
      const branch = rollbackBranch(db, {
        branchId: req.params.branchId,
        targetCheckpointId: body.targetCheckpointId,
        actorIdentity: body.actorIdentity || 'human@user',
        rationale: body.rationale,
        clearWorkingContext: body.clearWorkingContext,
      });
      res.json({ branch });
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  });

  app.patch('/api/branches/:branchId/sync-mode', (req, res) => {
    const body = validate(syncModeBody, req.body, res);
    if (!body) return;
    try {
      const branch = setSyncMode(db, req.params.branchId, body.syncMode, body.actorIdentity || 'human@user');
      res.json({ branch });
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  });

  app.post('/api/branches/:branchId/sync', (req, res) => {
    const body = validate(syncBody, req.body ?? {}, res);
    if (!body) return;
    try {
      const result = syncBranchWithMain(db, req.params.branchId, {
        actorIdentity: body.actorIdentity || 'human@user',
        manualTrigger: body.manualTrigger ?? true,
        forceAdvanceOnConflict: body.forceAdvanceOnConflict ?? false,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  });

  app.get('/api/branches/:branchId/diff', (req, res) => {
    try {
      const diff = computeBranchDiff(db, req.params.branchId);
      res.json({ diff, data_trust: dataTrustMarker() });
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  });

  app.post('/api/branches/:branchId/merge', (req, res) => {
    const body = validate(mergeBody, req.body, res);
    if (!body) return;
    try {
      const result = selectiveMergeToMain(db, {
        targetBranchId: req.params.branchId,
        actorIdentity: body.actorIdentity || 'human@user',
        commitRationale: body.commitRationale || 'Selective Memory Merge',
        selections: body.selections,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  });
}
