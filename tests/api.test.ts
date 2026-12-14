import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { initializeDatabase } from '../src/db/schema.ts';
import { createApp, type AppOptions } from '../src/api/server.ts';
import { seedDemoRepository } from '../src/scripts/seed.ts';

// Test-only token; not a real credential.
const TEST_TOKEN = 'test-only-brain-token';

async function startTestServer(options: AppOptions = { apiToken: TEST_TOKEN }) {
  const db = initializeDatabase(':memory:');
  const repoId = seedDemoRepository(db);
  const app = createApp(db, options);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const authed = (path: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiToken ?? ''}`,
        ...(init.headers ?? {}),
      },
    });
  return { server, baseUrl, repoId, authed };
}

describe('Fresh install — empty startup', () => {
  it('starts with no repository and creates the first Main Brain only on demand', async () => {
    const db = initializeDatabase(':memory:');
    const app = createApp(db, { apiToken: TEST_TOKEN });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${TEST_TOKEN}`,
    };
    try {
      const list = (await (
        await fetch(`http://127.0.0.1:${addr.port}/api/repositories`, { headers })
      ).json()) as { repositories: unknown[] };
      assert.deepEqual(list.repositories, []);

      const createRes = await fetch(`http://127.0.0.1:${addr.port}/api/repositories`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: 'Fresh Brain', actorIdentity: 'test-user' }),
      });
      assert.equal(createRes.status, 201);
      const created = (await createRes.json()) as { repository: { id: string; name: string } };
      assert.equal(created.repository.name, 'Fresh Brain');

      const overview = (await (
        await fetch(
          `http://127.0.0.1:${addr.port}/api/repositories/${created.repository.id}/overview`,
          { headers }
        )
      ).json()) as { branches: Array<{ name: string; is_main: boolean }> };
      assert.equal(overview.branches.length, 1);
      assert.equal(overview.branches[0].name, 'Main Brain');
      assert.equal(overview.branches[0].is_main, true);
    } finally {
      server.close();
      db.close();
    }
  });
});

describe('Brain Branch Explorer — REST API', () => {
  it('serves seeded repository overview, branch memories, diff, and selective merge', async () => {
    const { server, baseUrl, repoId, authed } = await startTestServer();
    try {
      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);

      const ovRes = await authed(`/api/repositories/${repoId}/overview`);
      assert.equal(ovRes.status, 200);
      const overview = (await ovRes.json()) as {
        repository: { current_version: string };
        branches: Array<{ id: string; name: string; is_main: boolean }>;
        locks: Array<{ topic_key: string; expires_at: string }>;
      };

      assert.equal(overview.repository.current_version, 'v1.1');
      assert.equal(overview.branches.length, 4);
      assert.equal(overview.locks[0].topic_key, 'core_api_contract');
      assert.ok(overview.locks[0].expires_at);

      const devBranch = overview.branches.find((b) => b.name === 'Developer AI')!;
      const memRes = await authed(`/api/branches/${devBranch.id}/memories`);
      const { memories } = (await memRes.json()) as { memories: Array<{ topic_key: string }> };
      assert.ok(memories.some((m) => m.topic_key === 'rendering_pipeline'));
      assert.ok(memories.some((m) => m.topic_key === 'input_buffering'));

      const diffRes = await authed(`/api/branches/${devBranch.id}/diff`);
      const { diff } = (await diffRes.json()) as {
        diff: { summary: { total: number }; items: Array<{ topic_key: string }> };
      };
      assert.ok(diff.summary.total >= 1);
      assert.ok(diff.items.some((i) => i.topic_key === 'rendering_pipeline'));

      // Verify Protected Main Brain over HTTP
      const mainBranch = overview.branches.find((b) => b.is_main)!;
      const forbidden = await authed(`/api/branches/${mainBranch.id}/working-context`, {
        method: 'POST',
        body: JSON.stringify({
          topicKey: 'rendering_pipeline',
          operation: 'Update',
          proposedContent: 'Direct hack',
        }),
      });
      assert.equal(forbidden.status, 400);
    } finally {
      server.close();
    }
  });
});

describe('Phase 7 — REST API security', () => {
  it('rejects requests without a valid token (401) and accepts a valid one (200)', async () => {
    const { server, baseUrl, repoId, authed } = await startTestServer();
    try {
      const noToken = await fetch(`${baseUrl}/api/repositories`);
      assert.equal(noToken.status, 401);
      const body = (await noToken.json()) as { error: string };
      assert.equal(body.error, 'Unauthorized');
      assert.ok(!JSON.stringify(body).includes(TEST_TOKEN));

      const wrong = await fetch(`${baseUrl}/api/repositories/${repoId}/overview`, {
        headers: { Authorization: 'Bearer wrong-token' },
      });
      assert.equal(wrong.status, 401);

      const mutation = await fetch(`${baseUrl}/api/repositories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Sneaky' }),
      });
      assert.equal(mutation.status, 401);

      const ok = await authed('/api/repositories');
      assert.equal(ok.status, 200);

      const health = await fetch(`${baseUrl}/api/health`);
      assert.equal(health.status, 200);
    } finally {
      server.close();
    }
  });

  it('keeps the local unauthenticated mode when no token is configured', async () => {
    const { server, baseUrl } = await startTestServer({ apiToken: '' });
    try {
      assert.equal((await fetch(`${baseUrl}/api/repositories`)).status, 200);
    } finally {
      server.close();
    }
  });

  it('rejects malformed input with a structured 400', async () => {
    const { server, repoId, authed } = await startTestServer();
    try {
      const overview = (await (await authed(`/api/repositories/${repoId}/overview`)).json()) as {
        branches: Array<{ id: string; name: string }>;
      };
      const dev = overview.branches.find((b) => b.name === 'Developer AI')!;

      const badStage = await authed(`/api/branches/${dev.id}/working-context`, {
        method: 'POST',
        body: JSON.stringify({ topicKey: 42, operation: 'Explode' }),
      });
      assert.equal(badStage.status, 400);
      const err = (await badStage.json()) as {
        code: string;
        details: Array<{ path: string; message: string }>;
      };
      assert.equal(err.code, 'VALIDATION_ERROR');
      const paths = err.details.map((d) => d.path);
      assert.ok(paths.includes('body.topicKey'));
      assert.ok(paths.includes('body.operation'));

      const badMerge = await authed(`/api/branches/${dev.id}/merge`, {
        method: 'POST',
        body: JSON.stringify({ selections: [{ topic_key: 'x', resolution: 'Combine' }] }),
      });
      assert.equal(badMerge.status, 400);

      const badLock = await authed(`/api/repositories/${repoId}/locks`, {
        method: 'POST',
        body: JSON.stringify({ branchId: dev.id, topicKey: 't', ttlSeconds: -5 }),
      });
      assert.equal(badLock.status, 400);

      const badLimit = await authed(`/api/branches/${dev.id}/memories/search?q=x&limit=0`);
      assert.equal(badLimit.status, 400);

      const malformed = await authed(`/api/branches/${dev.id}/working-context`, {
        method: 'POST',
        body: '{"topicKey": ',
      });
      assert.equal(malformed.status, 400);
      const malformedBody = (await malformed.json()) as { code: string };
      assert.equal(malformedBody.code, 'MALFORMED_JSON');

      const unknown = await authed('/api/does-not-exist');
      assert.equal(unknown.status, 404);
    } finally {
      server.close();
    }
  });

  it('only allowlisted origins receive CORS headers', async () => {
    const { server, baseUrl } = await startTestServer({
      apiToken: TEST_TOKEN,
      allowedOrigins: ['http://localhost:5173'],
    });
    try {
      const allowed = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'http://localhost:5173' } });
      assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173');
      const blocked = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'https://evil.example' } });
      assert.equal(blocked.headers.get('access-control-allow-origin'), null);
      assert.equal(blocked.headers.get('x-content-type-options'), 'nosniff');
    } finally {
      server.close();
    }
  });
});
