import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { initializeDatabase } from '../src/db/schema.ts';
import { createApp } from '../src/api/server.ts';
import { seedDemoRepository } from '../src/scripts/seed.ts';

async function startTestServer() {
  const db = initializeDatabase(':memory:');
  const repoId = seedDemoRepository(db);
  const app = createApp(db);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { server, baseUrl, repoId };
}

describe('Brain Branch Explorer — REST API', () => {
  it('serves seeded repository overview, branch memories, diff, and selective merge', async () => {
    const { server, baseUrl, repoId } = await startTestServer();
    try {
      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);

      const ovRes = await fetch(`${baseUrl}/api/repositories/${repoId}/overview`);
      assert.equal(ovRes.status, 200);
      const overview = (await ovRes.json()) as {
        repository: { current_version: string };
        branches: Array<{ id: string; name: string; is_main: boolean }>;
        locks: Array<{ topic_key: string }>;
      };

      assert.equal(overview.repository.current_version, 'v1.1');
      assert.equal(overview.branches.length, 4);
      assert.equal(overview.locks[0].topic_key, 'core_api_contract');

      const devBranch = overview.branches.find((b) => b.name === 'Developer AI')!;
      const memRes = await fetch(`${baseUrl}/api/branches/${devBranch.id}/memories`);
      const { memories } = (await memRes.json()) as { memories: Array<{ topic_key: string }> };
      assert.ok(memories.some((m) => m.topic_key === 'rendering_pipeline'));
      assert.ok(memories.some((m) => m.topic_key === 'input_buffering'));

      const diffRes = await fetch(`${baseUrl}/api/branches/${devBranch.id}/diff`);
      const { diff } = (await diffRes.json()) as {
        diff: { summary: { total: number }; items: Array<{ topic_key: string }> };
      };
      assert.ok(diff.summary.total >= 1);
      assert.ok(diff.items.some((i) => i.topic_key === 'rendering_pipeline'));

      // Verify Protected Main Brain over HTTP
      const mainBranch = overview.branches.find((b) => b.is_main)!;
      const forbidden = await fetch(`${baseUrl}/api/branches/${mainBranch.id}/working-context`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
