import cors from 'cors';
import crypto from 'node:crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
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

export const DEFAULT_ALLOWED_ORIGINS = ['http://localhost:5173', 'http://localhost:4321'];

export interface AppOptions {
  /**
   * When set, every `/api/*` route except `GET /api/health` requires
   * `Authorization: Bearer <token>`. Defaults to `BRAIN_API_TOKEN`.
   * When empty/unset the API runs UNAUTHENTICATED (local development only).
   */
  apiToken?: string;
  /** CORS allowlist. Defaults to `ALLOWED_ORIGINS` (comma-separated) or localhost dev origins. */
  allowedOrigins?: string[];
}

function resolveOptions(options: AppOptions): Required<AppOptions> {
  const envOrigins = process.env.ALLOWED_ORIGINS?.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return {
    apiToken: options.apiToken ?? process.env.BRAIN_API_TOKEN ?? '',
    allowedOrigins: options.allowedOrigins ?? (envOrigins && envOrigins.length > 0 ? envOrigins : DEFAULT_ALLOWED_ORIGINS),
  };
}

/** Constant-time token comparison (hash first so lengths never leak). */
function tokensMatch(provided: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function bearerAuth(expectedToken: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'GET' && req.path === '/health') return next();
    if (req.method === 'OPTIONS') return next();
    const header = req.get('authorization') ?? '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match || !tokensMatch(match[1].trim(), expectedToken)) {
      // Never echo the provided or expected token.
      res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
      return;
    }
    next();
  };
}

function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
}

export function createApp(db: DatabaseSync, options: AppOptions = {}) {
  const { apiToken, allowedOrigins } = resolveOptions(options);
  const allowed = new Set(allowedOrigins);

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(
    cors({
      // Requests without Origin (same-origin, curl, server-to-server) are not CORS requests.
      origin: (origin, callback) => callback(null, !origin || allowed.has(origin)),
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'brain-branch-explorer' });
  });

  if (apiToken) {
    app.use('/api', bearerAuth(apiToken));
  }

  registerRepositoryRoutes(app, db);
  registerBranchRoutes(app, db);
  registerMemoryRoutes(app, db);
  registerLockRoutes(app, db);
  registerAuditRoutes(app, db);

  // Unknown API routes answer in JSON instead of falling through to static files.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found', code: 'NOT_FOUND' });
  });

  // Serve built frontend if present (never behind the /api auth middleware).
  const webDist = path.resolve(process.cwd(), 'web/dist');
  app.use(express.static(webDist));

  // Structured errors for malformed / oversized bodies; never a stack trace.
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    const e = err as { type?: string; status?: number };
    if (e?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Malformed JSON body', code: 'MALFORMED_JSON' });
      return;
    }
    if (e?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request body exceeds the 2 MB limit', code: 'PAYLOAD_TOO_LARGE' });
      return;
    }
    res.status(e?.status && e.status >= 400 && e.status < 600 ? e.status : 500).json({
      error: 'Internal server error',
      code: 'INTERNAL_ERROR',
    });
  });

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
    if (!process.env.BRAIN_API_TOKEN) {
      console.warn(
        'WARNING: BRAIN_API_TOKEN is not set — the REST API is UNAUTHENTICATED. Use only on a trusted local machine.'
      );
    }
  });
}
