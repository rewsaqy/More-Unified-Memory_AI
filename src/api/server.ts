import cors from 'cors';
import express from 'express';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import { initializeDatabase } from '../db/schema.ts';
import { seedDemoRepository } from '../scripts/seed.ts';
import { registerRepositoryRoutes } from './routes/repositories.ts';
import { registerBranchRoutes } from './routes/branches.ts';
import { registerMemoryRoutes } from './routes/memories.ts';
import { registerLockRoutes } from './routes/locks.ts';
import { registerAuditRoutes } from './routes/audit.ts';

export function createApp(db: DatabaseSync) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'brain-branch-explorer' });
  });

  registerRepositoryRoutes(app, db);
  registerBranchRoutes(app, db);
  registerMemoryRoutes(app, db);
  registerLockRoutes(app, db);
  registerAuditRoutes(app, db);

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
