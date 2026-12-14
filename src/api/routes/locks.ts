import type { Express } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  acquireMemoryLock,
  releaseMemoryLock,
  renewMemoryLock,
} from '../../core/vcs-engine.ts';
import {
  actorSchema,
  errorMessage,
  idSchema,
  textSchema,
  topicKeySchema,
  ttlSecondsSchema,
  validate,
} from '../validation.ts';

const acquireBody = z.object({
  branchId: idSchema,
  topicKey: topicKeySchema,
  actorIdentity: actorSchema.optional(),
  reason: textSchema.optional(),
  ttlSeconds: ttlSecondsSchema.optional(),
});

const renewBody = z.object({
  branchId: idSchema,
  actorIdentity: actorSchema.optional(),
  ttlSeconds: ttlSecondsSchema.optional(),
});

const releaseBody = z.object({
  branchId: z.string().max(200).optional(),
  actorIdentity: actorSchema.optional(),
  force: z.boolean().optional(),
  reason: textSchema.optional(),
});

/** Routes for Memory Edit Locks (with Phase 4 TTL, renew and forced release). */
export function registerLockRoutes(app: Express, db: DatabaseSync): void {
  app.post('/api/repositories/:repoId/locks', (req, res) => {
    const body = validate(acquireBody, req.body, res);
    if (!body) return;
    try {
      const lock = acquireMemoryLock(db, {
        repositoryId: req.params.repoId,
        branchId: body.branchId,
        topicKey: body.topicKey,
        actorIdentity: body.actorIdentity || 'ai-agent',
        reason: body.reason,
        ttlSeconds: body.ttlSeconds,
      });
      res.status(201).json({ lock });
    } catch (err) {
      res.status(409).json({ error: errorMessage(err) });
    }
  });

  app.post('/api/repositories/:repoId/locks/:topicKey/renew', (req, res) => {
    const body = validate(renewBody, req.body, res);
    if (!body) return;
    try {
      const lock = renewMemoryLock(db, {
        repositoryId: req.params.repoId,
        branchId: body.branchId,
        topicKey: req.params.topicKey,
        actorIdentity: body.actorIdentity || 'ai-agent',
        ttlSeconds: body.ttlSeconds,
      });
      res.json({ lock });
    } catch (err) {
      res.status(409).json({ error: errorMessage(err) });
    }
  });

  app.delete('/api/repositories/:repoId/locks/:topicKey', (req, res) => {
    const body = validate(releaseBody, req.body ?? {}, res);
    if (!body) return;
    try {
      const released = releaseMemoryLock(db, {
        repositoryId: req.params.repoId,
        branchId: body.branchId || '',
        topicKey: req.params.topicKey,
        actorIdentity: body.actorIdentity || 'human@user',
        force: Boolean(body.force),
        reason: body.reason,
      });
      res.json({ released });
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  });
}
