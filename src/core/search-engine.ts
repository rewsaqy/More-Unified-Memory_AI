import type { DatabaseSync } from 'node:sqlite';
import type { EffectiveMemory } from '../types/index.ts';
import { getBranch, listEffectiveMemories } from './memory-engine.ts';
import { serializeContent } from './utils.ts';

export interface SearchMemoriesOptions {
  /** Maximum number of results (1–100, default 20). */
  limit?: number;
  /** Include staged AI Working Context drafts (default true, like the resolver). */
  includeUncommitted?: boolean;
  /** Include soft-deleted (Archived) memories (default false). */
  includeArchived?: boolean;
}

export interface MemorySearchHit {
  memory: EffectiveMemory;
  /** Relevance score (higher = more relevant). */
  score: number;
  matched_terms: string[];
}

export const DEFAULT_SEARCH_LIMIT = 20;
export const MAX_SEARCH_LIMIT = 100;
const MAX_TERMS = 16;
const MAX_TERM_LENGTH = 64;
const TOPIC_WEIGHT = 3;

/**
 * Splits a free-text query into lowercase word terms using the same rule as the
 * FTS5 `unicode61` tokenizer (letters and digits; everything else separates).
 * FTS syntax characters (quotes, *, :, parentheses, NEAR, -) therefore never
 * reach the MATCH expression raw.
 */
export function tokenizeQuery(query: string): string[] {
  const terms = String(query ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0)
    .map((t) => t.slice(0, MAX_TERM_LENGTH));
  return [...new Set(terms)].slice(0, MAX_TERMS);
}

function tokenize(text: string): string[] {
  return text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 0);
}

function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_SEARCH_LIMIT;
  return Math.min(MAX_SEARCH_LIMIT, Math.max(1, Math.floor(limit)));
}

/** Prefix-match scoring aligned with the FTS5 `"term"*` query used for retrieval. */
function scoreMemory(memory: EffectiveMemory, terms: string[]): { score: number; matched: string[] } {
  const topicTokens = tokenize(memory.topic_key);
  const contentTokens = tokenize(serializeContent(memory.content));
  let score = 0;
  const matched: string[] = [];
  for (const term of terms) {
    const inTopic = topicTokens.filter((t) => t.startsWith(term)).length;
    const inContent = contentTokens.filter((t) => t.startsWith(term)).length;
    if (inTopic + inContent > 0) {
      matched.push(term);
      score += inTopic * TOPIC_WEIGHT + inContent;
    }
  }
  return { score, matched };
}

/**
 * Phase 6: keyword search over a branch's EFFECTIVE knowledge.
 *
 * Committed memories are retrieved through the FTS5 index (scoped to the
 * repository), then intersected with the branch's effective memory set, so
 * resolution priority Working Context > Delta Layer > Base Layer and branch
 * isolation are preserved: a superseded base version or another branch's
 * delta can never surface. Staged drafts (not indexed) are matched directly
 * when `includeUncommitted` is true. Results are ranked by number of matched
 * terms, then by term frequency (topic_key weighted ×3).
 *
 * An empty query (or one with no word characters) returns no results.
 */
export function searchMemories(
  db: DatabaseSync,
  branchId: string,
  query: string,
  options: SearchMemoriesOptions = {}
): MemorySearchHit[] {
  const branch = getBranch(db, branchId);
  if (!branch) throw new Error(`Branch not found: ${branchId}`);

  const terms = tokenizeQuery(query);
  if (terms.length === 0) return [];
  const limit = clampLimit(options.limit);

  const matchExpr = terms.map((t) => `"${t}"*`).join(' OR ');
  const ftsHits = new Set(
    (
      db
        .prepare(
          `SELECT version_id FROM memory_search_index WHERE memory_search_index MATCH ? AND repository_id = ?`
        )
        .all(matchExpr, branch.repository_id) as Array<{ version_id: string }>
    ).map((r) => r.version_id)
  );

  const effective = listEffectiveMemories(db, branch.id, {
    includeUncommitted: options.includeUncommitted ?? true,
    includeArchived: options.includeArchived ?? false,
  });

  const hits: MemorySearchHit[] = [];
  for (const memory of effective) {
    const committed = memory.source_layer !== 'working_context';
    if (committed && !ftsHits.has(memory.version_id)) continue;
    const { score, matched } = scoreMemory(memory, terms);
    if (matched.length === 0) continue;
    hits.push({ memory, score, matched_terms: matched });
  }

  hits.sort(
    (a, b) =>
      b.matched_terms.length - a.matched_terms.length ||
      b.score - a.score ||
      a.memory.topic_key.localeCompare(b.memory.topic_key)
  );
  return hits.slice(0, limit);
}
