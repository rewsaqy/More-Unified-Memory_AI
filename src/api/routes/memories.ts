import type { Express } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { listEffectiveMemories } from '../../core/memory-engine.ts';

/** Routes for reading effective memories of a branch (Base + Delta + Working Context). */
export function registerMemoryRoutes(app: Express, db: DatabaseSync): void {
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
}
