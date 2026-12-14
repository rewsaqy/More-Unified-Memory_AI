import type { Express } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { getBranch, listEffectiveMemories } from '../../core/memory-engine.ts';
import { searchMemories } from '../../core/search-engine.ts';
import { dataTrustMarker } from '../../core/security/sanitizer.ts';
import { booleanQuerySchema, errorMessage, validate } from '../validation.ts';

const memoriesQuery = z.object({
  includeUncommitted: booleanQuerySchema,
  includeArchived: booleanQuerySchema,
});

const searchQuery = memoriesQuery.extend({
  q: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** Routes for reading effective memories of a branch (Base + Delta + Working Context). */
export function registerMemoryRoutes(app: Express, db: DatabaseSync): void {
  app.get('/api/branches/:branchId/memories/search', (req, res) => {
    const query = validate(searchQuery, req.query, res, 'query');
    if (!query) return;
    if (!getBranch(db, req.params.branchId)) {
      res.status(404).json({ error: `Branch not found: ${req.params.branchId}` });
      return;
    }
    const q = query.q ?? '';
    const results = searchMemories(db, req.params.branchId, q, {
      limit: query.limit,
      includeUncommitted: query.includeUncommitted !== 'false',
      includeArchived: query.includeArchived === 'true',
    });
    res.json({ query: q, results, data_trust: dataTrustMarker() });
  });

  app.get('/api/branches/:branchId/memories', (req, res) => {
    const query = validate(memoriesQuery, req.query, res, 'query');
    if (!query) return;
    try {
      const memories = listEffectiveMemories(db, req.params.branchId, {
        includeUncommitted: query.includeUncommitted !== 'false',
        includeArchived: query.includeArchived === 'true',
      });
      res.json({ memories, data_trust: dataTrustMarker() });
    } catch (err) {
      res.status(404).json({ error: errorMessage(err) });
    }
  });
}
