import type { Express } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { getBranch, listEffectiveMemories } from '../../core/memory-engine.ts';
import { searchMemories } from '../../core/search-engine.ts';
import { dataTrustMarker } from '../../core/security/sanitizer.ts';

/** Routes for reading effective memories of a branch (Base + Delta + Working Context). */
export function registerMemoryRoutes(app: Express, db: DatabaseSync): void {
  app.get('/api/branches/:branchId/memories/search', (req, res) => {
    if (!getBranch(db, req.params.branchId)) {
      res.status(404).json({ error: `Branch not found: ${req.params.branchId}` });
      return;
    }
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const results = searchMemories(db, req.params.branchId, query, {
      limit,
      includeUncommitted: req.query.includeUncommitted !== 'false',
      includeArchived: req.query.includeArchived === 'true',
    });
    res.json({ query, results, data_trust: dataTrustMarker() });
  });

  app.get('/api/branches/:branchId/memories', (req, res) => {
    try {
      const includeUncommitted = req.query.includeUncommitted !== 'false';
      const includeArchived = req.query.includeArchived === 'true';
      const memories = listEffectiveMemories(db, req.params.branchId, {
        includeUncommitted,
        includeArchived,
      });
      res.json({ memories, data_trust: dataTrustMarker() });
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  });
}
