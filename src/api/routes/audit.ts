import type { Express } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { getAuditTrail } from '../../core/memory-engine.ts';

/** Read-only route for the immutable audit trail. */
export function registerAuditRoutes(app: Express, db: DatabaseSync): void {
  app.get('/api/repositories/:repoId/audit', (req, res) => {
    const branchId = req.query.branchId ? String(req.query.branchId) : undefined;
    res.json({ audit_logs: getAuditTrail(db, req.params.repoId, branchId) });
  });
}
