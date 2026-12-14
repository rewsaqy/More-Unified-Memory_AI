import type { Express } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { getAuditTrail } from '../../core/memory-engine.ts';
import { idSchema, validate } from '../validation.ts';

/** Read-only route for the immutable audit trail. */
export function registerAuditRoutes(app: Express, db: DatabaseSync): void {
  app.get('/api/repositories/:repoId/audit', (req, res) => {
    const query = validate(z.object({ branchId: idSchema.optional() }), req.query, res, 'query');
    if (!query) return;
    const branchId = query.branchId;
    res.json({ audit_logs: getAuditTrail(db, req.params.repoId, branchId) });
  });
}
