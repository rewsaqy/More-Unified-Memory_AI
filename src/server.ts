import cors from 'cors';
import express from 'express';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import { initializeDatabase } from './db/schema.ts';
import {
  createMainBrain,
  getAuditTrail,
  getBranch,
  getMainBrain,
  listAllRepoCheckpoints,
  listBranches,
  listEffectiveMemories,
  listMainBrains,
} from './engine/phase1-foundation.ts';
import {
  acquireMemoryLock,
  commitCheckpoint,
  createAIVariant,
  listMemoryLocks,
  listWorkingContext,
  releaseMemoryLock,
  rollbackBranch,
  setSyncMode,
  stageMemoryChange,
  syncBranchWithMain,
  unstageMemoryChange,
} from './engine/phase2-vcs.ts';
import {
  computeBranchDiff,
  selectiveMergeToMain,
} from './engine/phase3-diff-merge.ts';
import { seedDemoRepository } from './seed.ts';

export function createApp(db: DatabaseSync) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'brain-branch-explorer' });
  });

  app.get('/api/repositories', (_req, res) => {
    res.json({ repositories: listMainBrains(db) });
  });

  app.post('/api/repositories', (req, res) => {
    try {
      const { name, description, actorIdentity, initialMemories } = req.body;
      const created = createMainBrain(db, {
        name,
        description,
        actorIdentity: actorIdentity || 'human@user',
        initialMemories,
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/repositories/:repoId/overview', (req, res) => {
    const repo = getMainBrain(db, req.params.repoId);
    if (!repo) {
      res.status(404).json({ error: 'Main Brain not found' });
      return;
    }

    const branches = listBranches(db, repo.id).map((b) => {
      const effective = listEffectiveMemories(db, b.id, { includeUncommitted: false });
      const working = listWorkingContext(db, b.id);
      return {
        ...b,
        effective_memory_count: effective.length,
        delta_memory_count: effective.filter((m) => m.source_layer === 'delta').length,
        uncommitted_count: working.length,
      };
    });

    const checkpoints = listAllRepoCheckpoints(db, repo.id);
    const locks = listMemoryLocks(db, repo.id);
    const auditLogs = getAuditTrail(db, repo.id).slice(0, 50);

    res.json({
      repository: repo,
      branches,
      checkpoints,
      locks,
      audit_logs: auditLogs,
    });
  });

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

  app.get('/api/branches/:branchId/memories', (req, res) => {
    try {
      const includeUncommitted = req.query.includeUncommitted !== 'false';
      const includeArchived = req.query.includeArchived === 'true';
      const memories = listEffectiveMemories(db, req.params.branchId, {
        includeUncommitted,
        includeArchived,
      });
      res.json({ memories });
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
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
    const removed = unstageMemoryChange(db, req.params.branchId, req.params.topicKey);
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
      res.json({ diff });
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

  app.post('/api/repositories/:repoId/locks', (req, res) => {
    try {
      const { branchId, topicKey, actorIdentity, reason } = req.body;
      const lock = acquireMemoryLock(db, {
        repositoryId: req.params.repoId,
        branchId,
        topicKey,
        actorIdentity: actorIdentity || 'ai-agent',
        reason,
      });
      res.status(201).json({ lock });
    } catch (err) {
      res.status(409).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/repositories/:repoId/locks/:topicKey', (req, res) => {
    try {
      const { branchId, actorIdentity, force } = req.body ?? {};
      const released = releaseMemoryLock(db, {
        repositoryId: req.params.repoId,
        branchId: branchId || '',
        topicKey: req.params.topicKey,
        actorIdentity: actorIdentity || 'human@user',
        force: Boolean(force),
      });
      res.json({ released });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/repositories/:repoId/audit', (req, res) => {
    const branchId = req.query.branchId ? String(req.query.branchId) : undefined;
    res.json({ audit_logs: getAuditTrail(db, req.params.repoId, branchId) });
  });

  // Serve built frontend if present
  const webDist = path.resolve(process.cwd(), 'web/dist');
  app.use(express.static(webDist));

  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dbPath = process.env.BRAIN_DB_PATH ?? 'brain.db';
  const port = Number(process.env.PORT ?? 4321);
  const db = initializeDatabase(dbPath);
  seedDemoRepository(db);
  const app = createApp(db);
  app.listen(port, () => {
    console.log(`Brain Branch Explorer API listening on http://localhost:${port}`);
  });
}
