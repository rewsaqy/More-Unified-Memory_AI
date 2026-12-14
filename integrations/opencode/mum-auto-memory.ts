import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Plugin } from '@opencode/plugin';

/**
 * OpenCode ➜ MUM auto-memory.
 *
 * After every completed top-level OpenCode turn, this plugin stores the user
 * prompt, the assistant's visible response, and the names/statuses of the tools
 * it used as one memory unit in a dedicated AI Variant branch.
 *
 * It never writes to Main Brain: MUM's protected-source invariant requires new
 * knowledge to land in an AI Variant first, where a human can review and merge
 * it selectively.
 *
 * Configuration (environment variables):
 *   MUM_API_URL        default http://127.0.0.1:4321
 *   MUM_API_TOKEN      otherwise BRAIN_API_TOKEN, then <MUM_HOME>/config.json
 *   MUM_HOME           default ~/.mum
 *   MUM_REPOSITORY     repository id or name; default: first repository
 *   MUM_BRANCH         AI Variant name; default: "OpenCode Memory"
 *   MUM_CAPTURE_BACKLOG=1  capture the whole session on first run (default:
 *                          only the latest turn, to avoid dumping old history)
 */

type Json = Record<string, any>;

interface Turn {
  user: string;
  assistant: string;
  userMessageID: string;
  lastMessageID: string;
  assistantMessageIDs: string[];
  tools: Array<{ name: string; status: string }>;
  startedAt: string;
  completedAt: string;
  compacted: boolean;
}

const ACTOR = 'opencode-auto-memory';
const API_URL = (process.env.MUM_API_URL || 'http://127.0.0.1:4321').replace(/\/+$/, '');
const BRANCH_NAME = process.env.MUM_BRANCH?.trim() || 'OpenCode Memory';
const MAX_MEMORY_BYTES = 56 * 1024;

let repositoryCache: Json | null = null;
let branchCache = new Map<string, Json>();
let queue: Promise<void> = Promise.resolve();

function log(message: string): void {
  console.log(`[mum-auto-memory] ${message}`);
}

function logError(error: unknown): void {
  console.error(`[mum-auto-memory] ${error instanceof Error ? error.message : String(error)}`);
}

function readToken(): string | undefined {
  if (process.env.MUM_API_TOKEN) return process.env.MUM_API_TOKEN;
  if (process.env.BRAIN_API_TOKEN) return process.env.BRAIN_API_TOKEN;
  const home = process.env.MUM_HOME?.trim() || path.join(os.homedir(), '.mum');
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(home, 'config.json'), 'utf8')) as {
      apiToken?: unknown;
    };
    return typeof parsed.apiToken === 'string' && parsed.apiToken.length > 0
      ? parsed.apiToken
      : undefined;
  } catch {
    return undefined;
  }
}

async function mumRequest<T>(pathname: string, init: RequestInit = {}): Promise<T> {
  const token = readToken();
  if (!token) {
    throw new Error('MUM is not initialized (missing ~/.mum/config.json); run `mum` first.');
  }

  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    let response: Response;
    try {
      response = await fetch(`${API_URL}${pathname}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(init.headers ?? {}),
        },
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      lastError = new Error(
        `MUM API unreachable at ${API_URL}: ${error instanceof Error ? error.message : String(error)}`
      );
      if (attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
        continue;
      }
      throw lastError;
    }

    const text = await response.text();
    let body: any = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = { raw: text };
    }
    if (response.ok) return body as T;

    const message = body?.error || `MUM API ${response.status} ${response.statusText}`;
    if (response.status >= 500 && attempt < 3) {
      lastError = new Error(message);
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
      continue;
    }
    throw new Error(message);
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function getRepository(): Promise<Json> {
  if (repositoryCache) return repositoryCache;

  const data = await mumRequest<{ repositories: Json[] }>('/api/repositories');
  if (!data.repositories?.length) {
    throw new Error('No Main Brain repository exists yet. Create one in the MUM UI first.');
  }

  const wanted = process.env.MUM_REPOSITORY?.trim();
  const repository = wanted
    ? data.repositories.find((item) => item.id === wanted || item.name === wanted)
    : data.repositories[0];
  if (!repository) throw new Error(`MUM repository not found: ${wanted}`);

  repositoryCache = repository;
  return repository;
}

async function getBranch(repository: Json): Promise<Json> {
  const cached = branchCache.get(repository.id);
  if (cached) return cached;

  const overview = await mumRequest<{ branches: Json[] }>(
    `/api/repositories/${repository.id}/overview`
  );
  let branch = overview.branches?.find((item) => !item.is_main && item.name === BRANCH_NAME);

  if (!branch) {
    const created = await mumRequest<{ branch: Json }>(
      `/api/repositories/${repository.id}/branches`,
      {
        method: 'POST',
        body: JSON.stringify({
          name: BRANCH_NAME,
          roleDescription: 'Automatic conversation memory captured from OpenCode sessions.',
          syncMode: 'Manual Sync',
          actorIdentity: ACTOR,
        }),
      }
    );
    branch = created.branch;
  }

  if (!branch?.id) throw new Error(`Could not resolve MUM branch "${BRANCH_NAME}".`);
  branchCache.set(repository.id, branch);
  return branch;
}

function toIso(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return new Date().toISOString();
  }
  // OpenCode timestamps are milliseconds; tolerate seconds just in case.
  const milliseconds = value > 10_000_000_000 ? value : value * 1000;
  return new Date(milliseconds).toISOString();
}

function assistantText(message: Json): string {
  if (!Array.isArray(message.content)) return '';
  return message.content
    .filter((part: Json) => part?.type === 'text' && typeof part.text === 'string')
    .map((part: Json) => part.text.trim())
    .filter(Boolean)
    .join('\n\n');
}

function assistantTools(message: Json): Array<{ name: string; status: string }> {
  if (!Array.isArray(message.content)) return [];
  return message.content
    .filter((part: Json) => part?.type === 'tool')
    .map((part: Json) => ({
      name: String(part.name ?? 'unknown'),
      status: String(part.state?.status ?? 'unknown'),
    }));
}

function compactionText(message: Json): string {
  const summary = typeof message.summary === 'string' ? message.summary.trim() : '';
  const recent = typeof message.metadata?.recent === 'string' ? message.metadata.recent.trim() : '';
  const body = summary || recent;
  return body ? `[Compacted context]\n${body}` : '[Compacted context: summary unavailable]';
}

function createTurn(
  createdAt: string,
  user: string,
  userMessageID: string,
  compacted: boolean
): Turn {
  return {
    user,
    assistant: '',
    userMessageID,
    lastMessageID: '',
    assistantMessageIDs: [],
    tools: [],
    startedAt: createdAt,
    completedAt: createdAt,
    compacted,
  };
}

function collectTurns(messages: Json[], start: number): Turn[] {
  const turns: Turn[] = [];
  let current: Turn | null = null;

  const pushCurrent = () => {
    if (current) {
      turns.push(current);
      current = null;
    }
  };

  for (const message of messages.slice(start)) {
    if (message.type === 'compaction') {
      pushCurrent();
      const createdAt = toIso(message.time?.created);
      current = createTurn(
        createdAt,
        compactionText(message),
        `compaction:${message.id}`,
        true
      );
      current.lastMessageID = String(message.id);
      continue;
    }

    if (message.type === 'user') {
      pushCurrent();
      const createdAt = toIso(message.time?.created);
      current = createTurn(
        createdAt,
        typeof message.text === 'string' ? message.text.trim() : '',
        String(message.id),
        false
      );
      current.lastMessageID = String(message.id);
      continue;
    }

    if (message.type !== 'assistant') continue;

    if (!current) {
      // Some contexts begin with assistant messages after a compaction.
      current = createTurn(
        toIso(message.time?.created),
        '[No user prompt available]',
        `synthetic:${message.id}`,
        true
      );
      current.lastMessageID = String(message.id);
    }

    const text = assistantText(message);
    if (text) {
      current.assistant = current.assistant ? `${current.assistant}\n\n${text}` : text;
    }
    current.tools.push(...assistantTools(message));
    current.assistantMessageIDs.push(String(message.id));
    current.lastMessageID = String(message.id);
    current.completedAt = toIso(message.time?.completed ?? message.time?.created);
  }

  pushCurrent();
  return turns.filter((turn) => turn.user || turn.assistant || turn.tools.length > 0);
}

function findStart(messages: Json[], cursor: string | undefined): number {
  if (cursor) {
    const index = messages.findIndex((message) => message.id === cursor);
    // If history was compacted and the cursor vanished, skip rather than
    // re-capturing turns that may already be in MUM.
    return index >= 0 ? index + 1 : messages.length;
  }

  if (process.env.MUM_CAPTURE_BACKLOG === '1') return 0;

  for (let index = messages.length - 1; index >= 0; index--) {
    if (messages[index].type === 'user') return index;
  }

  // A compacted context may no longer contain the user prompt. Capture from
  // the compaction summary instead of dropping the completed assistant turn.
  for (let index = messages.length - 1; index >= 0; index--) {
    if (messages[index].type === 'compaction') return index;
  }
  return messages.length;
}

function compactTimestamp(iso: string): string {
  return iso.replace(/[:.]/g, '-');
}

function topicKeyFor(sessionID: string, turn: Turn): string {
  const session = String(sessionID).replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 80);
  return `opencode/${compactTimestamp(turn.startedAt)}-${session}-${turn.userMessageID}`.slice(0, 200);
}

function fitContent(content: Json): Json {
  let serialized = JSON.stringify(content);
  if (Buffer.byteLength(serialized, 'utf8') <= MAX_MEMORY_BYTES) return content;

  content.truncated = true;
  for (const key of ['assistant', 'user'] as const) {
    while (Buffer.byteLength(JSON.stringify(content), 'utf8') > MAX_MEMORY_BYTES) {
      const value = String(content[key] ?? '');
      if (value.length <= 200) break;
      content[key] = `${value.slice(0, Math.max(200, Math.floor(value.length * 0.7)))}\n…[truncated]`;
    }
  }

  if (Buffer.byteLength(JSON.stringify(content), 'utf8') > MAX_MEMORY_BYTES) {
    content.tools = Array.isArray(content.tools) ? content.tools.slice(0, 20) : [];
  }

  serialized = JSON.stringify(content);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_MEMORY_BYTES) {
    // Last-resort guard: keep valid metadata, drop the long text.
    content.assistant = String(content.assistant ?? '').slice(0, 1000);
    content.user = String(content.user ?? '').slice(0, 1000);
  }
  return content;
}

function buildContent(session: Json, turn: Turn): Json {
  return fitContent({
    source: 'opencode',
    captured_at: new Date().toISOString(),
    session: {
      id: session.id,
      title: session.title ?? null,
      project_id: session.projectID,
      directory: session.location?.directory ?? null,
    },
    message: {
      user_id: turn.userMessageID,
      assistant_ids: turn.assistantMessageIDs,
      started_at: turn.startedAt,
      completed_at: turn.completedAt,
      compacted: turn.compacted,
    },
    user: turn.user,
    assistant: turn.assistant,
    tools: turn.tools,
  });
}

async function saveTurn(session: Json, turn: Turn): Promise<void> {
  const repository = await getRepository();
  const branch = await getBranch(repository);
  const topicKey = topicKeyFor(String(session.id), turn);
  const rationale = `OpenCode auto-memory: ${session.title || session.id} (${turn.userMessageID})`;
  const content = buildContent(session, turn);

  await mumRequest(`/api/branches/${branch.id}/working-context`, {
    method: 'POST',
    body: JSON.stringify({
      topicKey,
      operation: 'Add',
      proposedContent: content,
      actorIdentity: ACTOR,
      rationale,
    }),
  });

  try {
    await mumRequest(`/api/branches/${branch.id}/checkpoints`, {
      method: 'POST',
      body: JSON.stringify({
        actorIdentity: ACTOR,
        commitRationale: rationale,
        sourceOrigin: 'opencode-plugin',
        topicKeys: [topicKey],
      }),
    });
  } catch (error) {
    // Do not leave a dangling draft behind if the commit is rejected.
    await mumRequest(
      `/api/branches/${branch.id}/working-context/${encodeURIComponent(topicKey)}?actorIdentity=${encodeURIComponent(ACTOR)}`,
      { method: 'DELETE' }
    ).catch(() => undefined);
    throw error;
  }
}

async function processIdle(ctx: any, sessionID: string): Promise<void> {
  const session = await ctx.session.get({ sessionID });
  if (session.parentID) return; // Skip subagent sessions.
  if (ctx.location?.project?.id && session.projectID !== ctx.location.project.id) return;

  const messages = (await ctx.session.context({ sessionID })) as Json[];
  if (!messages.length) return;

  const cursorKey = `cursor/${sessionID}`;
  const stored = await ctx.storage.get(cursorKey);
  const cursor = typeof stored === 'string' ? stored : undefined;
  const lastMessageID = String(messages[messages.length - 1].id);
  const start = findStart(messages, cursor);

  if (start >= messages.length) {
    if (lastMessageID !== cursor) await ctx.storage.set(cursorKey, lastMessageID);
    return;
  }

  const turns = collectTurns(messages, start);
  if (!turns.length) {
    await ctx.storage.set(cursorKey, lastMessageID);
    return;
  }

  for (const turn of turns) {
    await saveTurn(session, turn);
    await ctx.storage.set(cursorKey, turn.lastMessageID);
    log(`saved ${turn.userMessageID} to ${BRANCH_NAME}`);
  }

  if (lastMessageID !== (await ctx.storage.get(cursorKey))) {
    await ctx.storage.set(cursorKey, lastMessageID);
  }
}

function enqueue(ctx: any, sessionID: string): void {
  queue = queue.then(() => processIdle(ctx, sessionID)).catch(logError);
}

export default Plugin.define({
  id: 'mum-auto-memory',
  async setup(ctx: any) {
    log(`loaded (MUM ${API_URL}, branch "${BRANCH_NAME}")`);

    const controller = new AbortController();
    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({
          types: ['session.execution.succeeded', 'session.idle'],
          signal: controller.signal,
        })) {
          enqueue(ctx, event.data.sessionID);
        }
      } catch (error) {
        if (!controller.signal.aborted) logError(error);
      }
    })();

    return () => controller.abort();
  },
});
