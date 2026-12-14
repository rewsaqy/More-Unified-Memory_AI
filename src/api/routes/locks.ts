import type { Express } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  acquireMemoryLock,
  releaseMemoryLock,
  renewMemoryLock,
} from '../../core/vcs-engine.ts';

/** Routes for Memory Edit Locks (with Fase 4 TTL, renew and forced release). */
export function registerLockRoutes(app: Express, db: DatabaseSync): void {
  app.post('/api/repositories/:repoId/locks', (req, res) => {
    try {
      const { branchId, topicKey, actorIdentity, reason, ttlSeconds } = req.body;
      const lock = acquireMemoryLock(db, {
        repositoryId: req.params.repoId,
        branchId,
        topicKey,
        actorIdentity: actorIdentity || 'ai-agent',
        reason,
        ttlSeconds,
      });
      res.status(201).json({ lock });
    } catch (err) {
      res.status(409).json({ error: (err as Error).message });
    }
  });

  app.post('/api/repositories/:repoId/locks/:topicKey/renew', (req, res) => {
    try {
      const { branchId, actorIdentity, ttlSeconds } = req.body ?? {};
      const lock = renewMemoryLock(db, {
        repositoryId: req.params.repoId,
        branchId,
        topicKey: req.params.topicKey,
        actorIdentity: actorIdentity || 'ai-agent',
        ttlSeconds,
      });
      res.json({ lock });
    } catch (err) {
      res.status(409).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/repositories/:repoId/locks/:topicKey', (req, res) => {
    try {
      const { branchId, actorIdentity, force, reason } = req.body ?? {};
      const released = releaseMemoryLock(db, {
        repositoryId: req.params.repoId,
        branchId: branchId || '',
        topicKey: req.params.topicKey,
        actorIdentity: actorIdentity || 'human@user',
        force: Boolean(force),
        reason,
      });
      res.json({ released });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });
}
