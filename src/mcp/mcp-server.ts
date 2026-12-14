import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { pathToFileURL } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { initializeDatabase } from '../db/schema.ts';
import {
  getBranch,
  listBranches,
  listEffectiveMemories,
  listMainBrains,
  resolveMemory,
} from '../core/memory-engine.ts';
import {
  acquireMemoryLock,
  commitCheckpoint,
  createAIVariant,
  releaseMemoryLock,
  rollbackBranch,
  stageMemoryChange,
  syncBranchWithMain,
  unstageMemoryChange,
} from '../core/vcs-engine.ts';
import { computeBranchDiff } from '../core/diff-merge-engine.ts';
import { searchMemories } from '../core/search-engine.ts';
import { seedDemoRepository } from '../scripts/seed.ts';
import { frameUntrustedMemoryData } from '../core/security/sanitizer.ts';

/**
 * Explicit MCP tool allowlist (Invariant 6 — Least Privilege MCP).
 * Selective Merge to Main Brain and Main Brain/repository creation are NEVER
 * MCP tools: those stay on the human paths (authenticated REST + Web UI).
 */
export const MCP_TOOL_ALLOWLIST = [
  'list_main_brains',
  'list_ai_variants',
  'create_ai_variant',
  'read_memory',
  'list_memories',
  'stage_memory',
  'commit_checkpoint',
  'acquire_memory_lock',
  'release_memory_lock',
  'diff_branch',
  'rollback_branch',
  // Phase 8
  'search_memories',
  'unstage_memory',
  'sync_branch',
] as const;

/** Every tool result is framed as untrusted data (Invariant 3). */
function framed(payload: unknown, tool: string) {
  return { content: [{ type: 'text' as const, text: frameUntrustedMemoryData(payload, tool) }] };
}

function assertBranchNotMain(db: DatabaseSync, branchId: string, action: string): void {
  const branch = getBranch(db, branchId);
  if (!branch) throw new Error(`Branch not found: ${branchId}`);
  if (branch.is_main) {
    throw new Error(
      `Least privilege: MCP clients cannot ${action} Main Brain. Use the Web UI or authenticated REST API.`
    );
  }
}

export function createMcpServer(db: DatabaseSync): McpServer {
  const server = new McpServer({
    name: 'brain-branch-explorer',
    version: '1.0.0',
  });

  server.tool('list_main_brains', 'List all Main Brain repositories.', {}, async () =>
    framed(listMainBrains(db), 'list_main_brains')
  );

  server.tool(
    'list_ai_variants',
    'List all AI Variant branches for a Main Brain repository.',
    { repositoryId: z.string() },
    async ({ repositoryId }) => framed(listBranches(db, repositoryId), 'list_ai_variants')
  );

  server.tool(
    'create_ai_variant',
    'Create a new isolated AI Variant branch using Reference-Based Inheritance.',
    {
      repositoryId: z.string(),
      name: z.string(),
      roleDescription: z.string().optional(),
      syncMode: z.enum(['Follow Main', 'Pinned Snapshot', 'Manual Sync']).optional(),
      actorIdentity: z.string(),
    },
    async (args) => framed(createAIVariant(db, args), 'create_ai_variant')
  );

  server.tool(
    'read_memory',
    'Read an Atomic Memory Unit by topic_key using Base + Delta resolution.',
    {
      branchId: z.string(),
      topicKey: z.string(),
      includeUncommitted: z.boolean().optional(),
    },
    async ({ branchId, topicKey, includeUncommitted }) =>
      framed(resolveMemory(db, branchId, topicKey, { includeUncommitted }), 'read_memory')
  );

  server.tool(
    'list_memories',
    'List all effective memories in an AI Variant (Base + Delta + Working Context). Prefer search_memories for large branches.',
    {
      branchId: z.string(),
      includeUncommitted: z.boolean().optional(),
    },
    async ({ branchId, includeUncommitted }) =>
      framed(listEffectiveMemories(db, branchId, { includeUncommitted }), 'list_memories')
  );

  server.tool(
    'stage_memory',
    'Stage an uncommitted Add, Update, or Delete (soft-delete) in AI Working Context. Protected Main Brain cannot be mutated directly.',
    {
      branchId: z.string(),
      topicKey: z.string(),
      operation: z.enum(['Add', 'Update', 'Delete']),
      proposedContent: z.union([z.record(z.string(), z.unknown()), z.string()]).optional(),
      actorIdentity: z.string(),
      rationale: z.string(),
    },
    async (args) => framed(stageMemoryChange(db, args), 'stage_memory')
  );

  server.tool(
    'commit_checkpoint',
    'Commit staged AI Working Context changes into an immutable Memory Checkpoint with audit metadata.',
    {
      branchId: z.string(),
      actorIdentity: z.string(),
      commitRationale: z.string(),
    },
    async (args) => framed(commitCheckpoint(db, args), 'commit_checkpoint')
  );

  server.tool(
    'acquire_memory_lock',
    'Acquire a Memory Edit Lock on a critical topic_key for an AI Variant (auto-expires after 30 minutes).',
    {
      repositoryId: z.string(),
      branchId: z.string(),
      topicKey: z.string(),
      actorIdentity: z.string(),
      reason: z.string().optional(),
    },
    async (args) => framed(acquireMemoryLock(db, args), 'acquire_memory_lock')
  );

  server.tool(
    'release_memory_lock',
    'Release a Memory Edit Lock held by your own branch.',
    {
      repositoryId: z.string(),
      branchId: z.string(),
      topicKey: z.string(),
      actorIdentity: z.string(),
    },
    // No `force` over MCP: forced release is an operator (human) action.
    async (args) => framed({ released: releaseMemoryLock(db, args) }, 'release_memory_lock')
  );

  server.tool(
    'diff_branch',
    'Run the 3-way structural diff (per topic_key, Canonical JSON) comparing an AI Variant against Main Brain.',
    { targetBranchId: z.string() },
    async ({ targetBranchId }) => framed(computeBranchDiff(db, targetBranchId), 'diff_branch')
  );

  server.tool(
    'rollback_branch',
    '1-Click Rollback of an AI Variant to an earlier Memory Checkpoint. Main Brain cannot be rolled back over MCP.',
    {
      branchId: z.string(),
      targetCheckpointId: z.string(),
      actorIdentity: z.string(),
      rationale: z.string().optional(),
    },
    async (args) => {
      assertBranchNotMain(db, args.branchId, 'roll back');
      return framed(rollbackBranch(db, args), 'rollback_branch');
    }
  );

  // ---- Phase 8 ----

  server.tool(
    'search_memories',
    'Keyword search over the effective memories of a branch (FTS5, ranked). Cheaper than list_memories.',
    {
      branchId: z.string(),
      query: z.string().max(500),
      limit: z.number().int().min(1).max(100).optional(),
      includeUncommitted: z.boolean().optional(),
      includeArchived: z.boolean().optional(),
    },
    async ({ branchId, query, limit, includeUncommitted, includeArchived }) =>
      framed(
        { query, results: searchMemories(db, branchId, query, { limit, includeUncommitted, includeArchived }) },
        'search_memories'
      )
  );

  server.tool(
    'unstage_memory',
    'Discard an uncommitted draft from your AI Working Context before commit.',
    {
      branchId: z.string(),
      topicKey: z.string(),
      actorIdentity: z.string(),
      rationale: z.string().optional(),
    },
    async ({ branchId, topicKey, actorIdentity, rationale }) => {
      assertBranchNotMain(db, branchId, 'unstage on');
      return framed(
        { removed: unstageMemoryChange(db, branchId, topicKey, { actorIdentity, rationale }) },
        'unstage_memory'
      );
    }
  );

  server.tool(
    'sync_branch',
    'Manually sync an AI Variant (e.g. Manual Sync mode) with the latest Main Brain. Stops and reports conflicts; never forces past them.',
    {
      branchId: z.string(),
      actorIdentity: z.string(),
    },
    async ({ branchId, actorIdentity }) => {
      assertBranchNotMain(db, branchId, 'sync');
      return framed(
        syncBranchWithMain(db, branchId, {
          actorIdentity,
          manualTrigger: true,
          forceAdvanceOnConflict: false,
        }),
        'sync_branch'
      );
    }
  );

  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dbPath = process.env.BRAIN_DB_PATH ?? 'brain.db';
  const db = initializeDatabase(dbPath);
  seedDemoRepository(db);
  const server = createMcpServer(db);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
