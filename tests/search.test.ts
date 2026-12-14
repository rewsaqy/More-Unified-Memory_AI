import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { initializeDatabase, rebuildSearchIndex } from '../src/db/schema.ts';
import { createMainBrain } from '../src/core/memory-engine.ts';
import { commitCheckpoint, createAIVariant, stageMemoryChange } from '../src/core/vcs-engine.ts';
import { searchMemories, tokenizeQuery } from '../src/core/search-engine.ts';
import { createApp } from '../src/api/server.ts';

type Db = ReturnType<typeof initializeDatabase>;

function stage(db: Db, branchId: string, topicKey: string, operation: 'Add' | 'Update' | 'Delete', content?: unknown) {
  stageMemoryChange(db, {
    branchId,
    topicKey,
    operation,
    proposedContent: content as string | Record<string, unknown> | undefined,
    actorIdentity: 'ai',
    rationale: `${operation} ${topicKey}`,
  });
}

function setup() {
  const db = initializeDatabase(':memory:');
  const { repository, mainBranch } = createMainBrain(db, {
    name: 'Search Repo',
    actorIdentity: 'lead@human',
    initialMemories: [
      { topic_key: 'rendering_pipeline', content: { pipeline: 'Unity URP', notes: 'baseline renderer' } },
      { topic_key: 'legacy_input', content: 'Old input manager for the renderer' },
      { topic_key: 'audio_bus', content: 'FMOD mixing' },
    ],
  });
  const dev = createAIVariant(db, { repositoryId: repository.id, name: 'Developer AI', actorIdentity: 'lead@human' });
  const exp = createAIVariant(db, { repositoryId: repository.id, name: 'Experiment AI', actorIdentity: 'lead@human' });
  // Delta overrides base; legacy_input archived; a branch-only memory added.
  stage(db, dev.id, 'rendering_pipeline', 'Update', { pipeline: 'Unity HDRP', notes: 'volumetric renderer' });
  stage(db, dev.id, 'legacy_input', 'Delete');
  stage(db, dev.id, 'shader_cache', 'Add', 'Precompiled renderer shader cache');
  commitCheckpoint(db, { branchId: dev.id, actorIdentity: 'ai', commitRationale: 'delta' });
  // Experiment AI has a private renderer note that must never leak into Developer AI.
  stage(db, exp.id, 'godot_renderer', 'Add', 'Godot renderer experiment');
  commitCheckpoint(db, { branchId: exp.id, actorIdentity: 'ai', commitRationale: 'exp' });
  return { db, repository, mainBranch, dev, exp };
}

describe('Phase 6 — FTS5 memory search', () => {
  it('returns only effective versions: delta wins over base, Archived hidden unless requested, no cross-branch leak', () => {
    const { db, dev } = setup();
    const hits = searchMemories(db, dev.id, 'renderer');
    const topics = hits.map((h) => h.memory.topic_key).sort();
    assert.deepEqual(topics, ['rendering_pipeline', 'shader_cache']);

    const rendering = hits.find((h) => h.memory.topic_key === 'rendering_pipeline')!;
    assert.equal(rendering.memory.source_layer, 'delta');
    assert.deepEqual(rendering.memory.content, { notes: 'volumetric renderer', pipeline: 'Unity HDRP' });

    // Superseded base text ("URP", "baseline") is not findable on the branch.
    assert.deepEqual(searchMemories(db, dev.id, 'baseline'), []);
    assert.deepEqual(searchMemories(db, dev.id, 'URP'), []);

    const withArchived = searchMemories(db, dev.id, 'renderer', { includeArchived: true });
    const archived = withArchived.find((h) => h.memory.topic_key === 'legacy_input');
    assert.equal(archived?.memory.status, 'Archived');

    assert.ok(!searchMemories(db, dev.id, 'godot').length);
  });

  it('honours includeUncommitted for staged working context drafts', () => {
    const { db, dev } = setup();
    stage(db, dev.id, 'draft_note', 'Add', 'nebula draft about raytracing');
    assert.equal(searchMemories(db, dev.id, 'raytracing')[0]?.memory.source_layer, 'working_context');
    assert.deepEqual(searchMemories(db, dev.id, 'raytracing', { includeUncommitted: false }), []);

    // A staged update shadows the committed delta text when drafts are included.
    stage(db, dev.id, 'rendering_pipeline', 'Update', { pipeline: 'Custom SRP' });
    assert.deepEqual(searchMemories(db, dev.id, 'volumetric'), []);
    assert.equal(searchMemories(db, dev.id, 'volumetric', { includeUncommitted: false }).length, 1);
  });

  it('ranks by relevance, applies limit, and tolerates empty or FTS-special queries', () => {
    const { db, mainBranch } = setup();
    const ranked = searchMemories(db, mainBranch.id, 'renderer rendering');
    assert.equal(ranked[0].memory.topic_key, 'rendering_pipeline');
    assert.ok(ranked[0].score >= ranked[ranked.length - 1].score);
    assert.equal(searchMemories(db, mainBranch.id, 'renderer', { limit: 1 }).length, 1);

    assert.deepEqual(searchMemories(db, mainBranch.id, ''), []);
    assert.deepEqual(searchMemories(db, mainBranch.id, '   "*:() -'), []);
    assert.doesNotThrow(() => searchMemories(db, mainBranch.id, 'NEAR("x" y) OR * AND "unbalanced'));
    assert.deepEqual(tokenizeQuery('Rendering_Pipeline "URP"*'), ['rendering', 'pipeline', 'urp']);
  });

  it('index is built from committed units only and can be rebuilt from existing data', () => {
    const { db, dev } = setup();
    stage(db, dev.id, 'ghost', 'Add', 'phantom uncommitted words');
    const ghostRows = db
      .prepare(`SELECT COUNT(*) n FROM memory_search_index WHERE memory_search_index MATCH 'phantom'`)
      .get() as { n: number };
    assert.equal(ghostRows.n, 0);

    const before = (db.prepare(`SELECT COUNT(*) n FROM memory_search_index`).get() as { n: number }).n;
    rebuildSearchIndex(db);
    const after = (db.prepare(`SELECT COUNT(*) n FROM memory_search_index`).get() as { n: number }).n;
    const units = (db.prepare(`SELECT COUNT(*) n FROM memory_units`).get() as { n: number }).n;
    assert.equal(before, units);
    assert.equal(after, units);
  });

  it('GET /api/branches/:branchId/memories/search returns framed results', async () => {
    const { db, dev } = setup();
    const server = http.createServer(createApp(db, { apiToken: '' }));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address() as { port: number };
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/branches/${dev.id}/memories/search?q=renderer&limit=1`);
      assert.equal(res.status, 200);
      const body = (await res.json()) as {
        results: Array<{ memory: { topic_key: string } }>;
        data_trust: { untrusted: boolean };
      };
      assert.equal(body.results.length, 1);
      assert.equal(body.data_trust.untrusted, true);

      const missing = await fetch(`http://127.0.0.1:${port}/api/branches/nope/memories/search?q=x`);
      assert.equal(missing.status, 404);
    } finally {
      server.close();
    }
  });
});
