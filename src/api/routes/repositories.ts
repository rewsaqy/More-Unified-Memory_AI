import type { Express } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  createMainBrain,
  getAuditTrail,
  getMainBrain,
  listAllRepoCheckpoints,
  listBranches,
  listEffectiveMemories,
  listMainBrains,
} from '../../core/memory-engine.ts';
import { listMemoryLocks, listWorkingContext } from '../../core/vcs-engine.ts';

/** Routes for Main Brain repositories and their overview. */
export function registerRepositoryRoutes(app: Express, db: DatabaseSync): void {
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
}
