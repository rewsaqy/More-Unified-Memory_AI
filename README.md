# MUM — More Unified Memory AI

**One brain. Many AI brains.** Version control for AI memory.

[![npm](https://img.shields.io/npm/v/mum-ai)](https://www.npmjs.com/package/mum-ai)
[![CI](https://github.com/rewsaqy/More-Unified-Memory_AI/actions/workflows/ci.yml/badge.svg)](https://github.com/rewsaqy/More-Unified-Memory_AI/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/node/v/mum-ai)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Most AI memory tools keep one shared, static memory. MUM gives every AI **its
own knowledge branch** with checkpoints, diff, rollback and selective merge,
the way Git does for code. A protected **Main Brain** holds the facts you have
approved; nothing enters it without a merge.

Everything runs locally: a SQLite database, a web UI and an MCP server.

![Brain Branch Explorer showing a Main Brain with three AI Variants](https://raw.githubusercontent.com/rewsaqy/More-Unified-Memory_AI/main/docs/images/neuron-link.png)

## Contents

[Quick start](#quick-start) ·
[Connect your AI](#connect-your-ai) ·
[How it works](#how-it-works) ·
[CLI](#cli-reference) ·
[Configuration](#configuration) ·
[Security](#security) ·
[REST API](#rest-api) ·
[Docker](#docker) ·
[Development](#development)

## Quick start

Requires **Node.js 22.16 or newer**.

```bash
npm install -g mum-ai
mum
```

`mum` starts a local server on `127.0.0.1:4321`, prints a sign-in link and
opens your browser, already signed in. Create your first Main Brain there, or
start with `mum --demo` on an empty database to explore sample data.

Data lives in `~/.mum`. Updates install themselves (see
[CLI reference](#cli-reference)).

> **`EACCES` on Linux or macOS?** Do not use `sudo`. Give npm a user-owned
> prefix with `npm config set prefix ~/.npm-global`, then add
> `~/.npm-global/bin` to your `PATH`.

Development and tests run on Linux. Windows and macOS are not yet verified.

## Connect your AI

MUM exposes 14 tools over the [Model Context Protocol](https://modelcontextprotocol.io)
(stdio). The MCP server and the web UI share the same data.

**Claude Code**

```bash
claude mcp add mum -- mum mcp
```

**Claude Desktop, Cursor and other MCP clients**

```json
{
  "mcpServers": {
    "mum": { "command": "mum", "args": ["mcp"] }
  }
}
```

| Group | Tools |
| --- | --- |
| Read | `list_main_brains`, `list_ai_variants`, `read_memory`, `list_memories`, `search_memories`, `diff_branch` |
| Write (never to the Main Brain) | `create_ai_variant`, `stage_memory`, `unstage_memory`, `commit_checkpoint`, `rollback_branch`, `sync_branch` |
| Coordinate | `acquire_memory_lock`, `release_memory_lock` |

Creating a Main Brain and merging into it are deliberately **not** MCP tools.

**OpenCode auto-memory (optional).** A plugin that saves each completed
OpenCode turn to its own AI Variant. See
[`integrations/opencode`](integrations/opencode/README.md).

## How it works

```text
Main Brain v1.0 ──branch──► AI Variant ──stage──► Working Context
      ▲                                                 │
      │                                               commit
      │                                                 ▼
Main Brain v1.1 ◄── Selective Merge ◄── Brain Diff ◄── Memory Checkpoint
```

| Concept | Git analogy | What it is |
| --- | --- | --- |
| Main Brain | protected `main` | Approved knowledge; changed only by Selective Merge |
| AI Variant | branch | One AI's isolated line of knowledge |
| AI Working Context | staging area | Uncommitted drafts |
| Memory Checkpoint | commit | Immutable snapshot with actor and rationale |
| Brain Diff | diff | 3-way comparison per topic: Add, Update, Delete, Conflict |
| Selective Merge | cherry-pick | You choose which topics reach the Main Brain |
| Memory Edit Lock | file lock | Reserves a topic for one branch (30 min default, 24 h max) |

A memory is a `topic_key` with text or a JSON object. A branch does not copy the
Main Brain: it reads **Working Context → its own commits → the Main Brain
snapshot it started from**.

**Sync modes**

| Mode | Behaviour when the Main Brain changes |
| --- | --- |
| Follow Main | Advances automatically; topics that disagree are held as conflicts |
| Manual Sync | Advances only when you trigger a sync |
| Pinned Snapshot | Stays on its checkpoint until you change the mode |

**Resolving a conflict:** *Keep Main*, *Accept Branch*, *Combine / Edit Manual*
or *Keep Isolated*.

The diff compares content structurally. It does not analyse meaning, so
contradictory facts under different topic keys are not detected. Search is
keyword search (SQLite FTS5), not semantic search.

## CLI reference

| Command | Purpose |
| --- | --- |
| `mum` | Start the server and open the web UI |
| `mum mcp` | Run the MCP server over stdio |
| `mum token [--rotate]` | Show or regenerate the API token |
| `mum update` | Check npm for a newer release now |

| Option | Purpose |
| --- | --- |
| `-p, --port <n>` | Port (default `4321`; the next free port if busy) |
| `--host <h>` | Interface to bind (default `127.0.0.1`) |
| `--no-open` | Do not open a browser |
| `--no-update` | Skip the update check |
| `--demo` | Load sample data into an empty database |
| `-v, --version` · `-h, --help` | Version and help |

On start, at most every 12 hours, `mum` checks npm and upgrades a global
install in place. To turn this off use `--no-update`, `MUM_NO_UPDATE=1`, or
`"autoUpdate": false` in `~/.mum/config.json`.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `MUM_HOME` | `~/.mum` | Data directory: `config.json` and `brain.db` |
| `MUM_HOST` / `PORT` | `127.0.0.1` / `4321` | Same as `--host` / `--port` |
| `MUM_NO_OPEN`, `MUM_NO_UPDATE` | unset | `1` disables the browser or the update check |
| `BRAIN_DB_PATH` | `~/.mum/brain.db` | Database file (from a source checkout: `./brain.db`) |
| `BRAIN_API_TOKEN` | generated by `mum` | Bearer token for the REST API |
| `ALLOWED_ORIGINS` | local dev ports | CORS allowlist, comma-separated |
| `BRAIN_SECRET_STRICT` | `false` | `true` rejects secrets instead of redacting them |
| `BRAIN_MAX_MEMORY_BYTES` | `65536` | Size limit of one memory |

More on operating MUM: [`docs/OPERATIONS.md`](docs/OPERATIONS.md).

## Security

Six rules enforced in the engine and server, not only in the UI:

1. **No direct writes to the Main Brain.** Changes arrive by Selective Merge.
2. **Branch isolation.** A branch never sees another branch's work.
3. **Memory is untrusted data.** MCP output is framed to resist prompt injection.
4. **Secret redaction.** Recognised keys, tokens and passwords are stored as
   `[REDACTED]`. Pattern matching cannot catch every secret.
5. **Audit trail and soft delete.** Committed history is kept; deleting archives.
6. **Least-privilege MCP.** An explicit allowlist of tools.

`mum` always protects the API with a token and listens on localhost by default.
The sign-in link contains that token, so treat it like a password.

> **Running the server without `mum`** (`npm run dev:server`, Docker) leaves the
> API **unauthenticated** unless you set `BRAIN_API_TOKEN`. Set one before
> exposing it beyond your own machine.

## REST API

JSON over HTTP. All routes except `/api/health` need
`Authorization: Bearer <token>` when a token is configured.

| Resource | Routes |
| --- | --- |
| Health | `GET /api/health` |
| Main Brains | `GET`, `POST /api/repositories` · `GET /api/repositories/:repoId/overview` |
| Branches | `POST /api/repositories/:repoId/branches` · `PATCH /api/branches/:branchId/sync-mode` · `POST …/sync` |
| Memories | `GET /api/branches/:branchId/memories` · `GET …/memories/search?q=` |
| Working Context | `GET`, `POST /api/branches/:branchId/working-context` · `DELETE …/:topicKey` |
| History | `POST /api/branches/:branchId/checkpoints` · `POST …/rollback` |
| Merge | `GET /api/branches/:branchId/diff` · `POST …/merge` |
| Locks | `POST /api/repositories/:repoId/locks` · `POST …/:topicKey/renew` · `DELETE …/:topicKey` |
| Audit | `GET /api/repositories/:repoId/audit` |

Request schemas are in [`src/api/validation.ts`](src/api/validation.ts) and
[`src/api/routes`](src/api/routes).

## Docker

```bash
cp .env.example .env        # set BRAIN_API_TOKEN
docker compose up --build   # http://localhost:4321
```

The port is published on localhost only and data is kept in the `brain-data`
volume. The image has not yet been built in this project's own verification.
See [`docs/OPERATIONS.md`](docs/OPERATIONS.md).

## Development

```bash
git clone https://github.com/rewsaqy/More-Unified-Memory_AI.git
cd More-Unified-Memory_AI
npm ci && (cd web && npm ci)

npm run dev:server           # REST API on :4321
cd web && npm run dev        # web UI on :5173 (second terminal)
```

Every change must pass:

```bash
npx tsc --noEmit
npm test
(cd web && npm run build)
```

```text
src/core    engine: memory, version control, diff/merge, search, security
src/db      SQLite connection and versioned migrations
src/api     Express REST API
src/mcp     MCP server
src/cli     the mum command
web         React + Vite web UI
tests       Node test runner suites
```

**Stack:** TypeScript, Node.js (`node:sqlite`), Express 5, MCP SDK, zod,
React 19, Vite.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Capabilities](docs/CAPABILITIES.md)
- [Operations](docs/OPERATIONS.md)
- [Changelog](CHANGELOG.md)
- [Contributor and agent rules](AGENTS.md)

## License

[MIT](LICENSE)
