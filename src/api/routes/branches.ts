import type { Express } from 'express';
import type { DatabaseSync } from 'node:sqlite';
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

/** Routes for AI Variants (branches) and their VCS operations. */
export function registerBranchRoutes(app: Express, db: DatabaseSync): void {
  app.post('/api/repositories/:repoId/branches', (req, res) => {
    try {
      const { name, roleDescription, syncMode, pinnedCheckpointId, actorIdentity } = req.body;
      const branch = createAIVariant(db, {
        repositoryId: req.params.repoId,
        name,
        roleDescription,
        syncMode,
        pinnedCheckpointId,
        actorIdentity: actorIdentity || 'human@user',
      });
      res.status(201).json({ branch });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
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
    try {
      const { topicKey, operation, proposedContent, actorIdentity, rationale } = req.body;
      const change = stageMemoryChange(db, {
        branchId: req.params.branchId,
        topicKey,
        operation,
        proposedContent,
        actorIdentity: actorIdentity || 'ai-agent',
        rationale: rationale || 'Staged in AI Working Context',
      });
      res.status(201).json({ change });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/branches/:branchId/working-context/:topicKey', (req, res) => {
    const body = (req.body ?? {}) as { actorIdentity?: unknown; rationale?: unknown };
    const removed = unstageMemoryChange(db, req.params.branchId, req.params.topicKey, {
      actorIdentity:
        typeof body.actorIdentity === 'string'
          ? body.actorIdentity
          : typeof req.query.actorIdentity === 'string'
            ? req.query.actorIdentity
            : 'human@user',
      rationale: typeof body.rationale === 'string' ? body.rationale : undefined,
    });
    res.json({ removed });
  });

  app.post('/api/branches/:branchId/checkpoints', (req, res) => {
    try {
      const { actorIdentity, commitRationale, sourceOrigin, topicKeys } = req.body;
      const result = commitCheckpoint(db, {
        branchId: req.params.branchId,
        actorIdentity: actorIdentity || 'ai-agent',
        commitRationale: commitRationale || 'Memory Checkpoint',
        sourceOrigin,
        topicKeys,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/branches/:branchId/rollback', (req, res) => {
    try {
      const { targetCheckpointId, actorIdentity, rationale, clearWorkingContext } = req.body;
      const branch = rollbackBranch(db, {
        branchId: req.params.branchId,
        targetCheckpointId,
        actorIdentity: actorIdentity || 'human@user',
        rationale,
        clearWorkingContext,
      });
      res.json({ branch });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/branches/:branchId/sync-mode', (req, res) => {
    try {
      const { syncMode, actorIdentity } = req.body;
      const branch = setSyncMode(
        db,
        req.params.branchId,
        syncMode,
        actorIdentity || 'human@user'
      );
      res.json({ branch });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/branches/:branchId/sync', (req, res) => {
    try {
      const { actorIdentity, manualTrigger, forceAdvanceOnConflict } = req.body ?? {};
      const result = syncBranchWithMain(db, req.params.branchId, {
        actorIdentity: actorIdentity || 'human@user',
        manualTrigger: manualTrigger ?? true,
        forceAdvanceOnConflict: forceAdvanceOnConflict ?? false,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/branches/:branchId/diff', (req, res) => {
    try {
      const diff = computeBranchDiff(db, req.params.branchId);
      res.json({ diff, data_trust: dataTrustMarker() });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/branches/:branchId/merge', (req, res) => {
    try {
      const { actorIdentity, commitRationale, selections } = req.body;
      const result = selectiveMergeToMain(db, {
        targetBranchId: req.params.branchId,
        actorIdentity: actorIdentity || 'human@user',
        commitRationale: commitRationale || 'Selective Memory Merge',
        selections,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });
}
