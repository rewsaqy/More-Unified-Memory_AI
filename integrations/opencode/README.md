# OpenCode → MUM Auto Memory

This optional plugin makes MUM capture an AI's memory automatically after every
completed **top-level** OpenCode turn. Each turn becomes one memory unit and one
Memory Checkpoint on a dedicated AI Variant branch named **OpenCode Memory**.

It writes only to that AI Variant. The Main Brain remains protected: it can only
receive knowledge through the normal human-driven **Selective Merge** flow.

Tested with OpenCode `v2.5.1` and MUM `1.0.0`.

## What is captured

| Field | Stored |
| --- | --- |
| User prompt | Visible prompt text |
| Assistant response | Visible text of the completed turn |
| Tools | Tool name and final status only — **not** inputs, outputs, or file contents |
| Session | OpenCode session id, title, project id, directory |
| Timing | Turn start and completion timestamps |
| Traceability | User message id, assistant message ids |

Reasoning blocks, raw tool output, images, and file attachments are not stored.
MUM still applies its own Secret Redaction and 64 KiB per-memory guard when the
turn is staged and committed. The plugin keeps the payload under 56 KiB before
sending it, so JSON escaping cannot push it over the limit.

## Install

1. Start MUM and create (or choose) a Main Brain repository:

   ```bash
   mum
   ```

2. Copy the plugin into OpenCode's global plugin directory:

   ```bash
   mkdir -p ~/.config/opencode/plugins
   cp integrations/opencode/mum-auto-memory.ts ~/.config/opencode/plugins/
   ```

   OpenCode auto-discovers `.ts` files in that directory; no `opencode.json`
   entry is needed.

3. Restart OpenCode. If the server is already running, touching the file makes
   it reload the plugin:

   ```bash
   touch ~/.config/opencode/plugins/mum-auto-memory.ts
   ```

4. Send a prompt. On the first successful turn, the plugin creates the
   **OpenCode Memory** branch in the first repository and commits the turn.

The first successful turn captures only that latest turn. Earlier turns from a
session that was already in progress are not backfilled by default.

## Configuration

All settings are optional environment variables read by the OpenCode server
process:

| Variable | Default | Description |
| --- | --- | --- |
| `MUM_API_URL` | `http://127.0.0.1:4321` | MUM REST base URL |
| `MUM_API_TOKEN` | from `<MUM_HOME>/config.json` | Override the local API token (`BRAIN_API_TOKEN` is also accepted) |
| `MUM_HOME` | `~/.mum` | Where MUM stores `config.json` |
| `MUM_REPOSITORY` | first repository | Repository id or name to write to |
| `MUM_BRANCH` | `OpenCode Memory` | AI Variant that receives the memories |
| `MUM_CAPTURE_BACKLOG` | unset | Set to `1` to capture the whole session on first activation |

When several Main Brains exist, set `MUM_REPOSITORY` so memory does not land in
the wrong repository.

## Behaviour and safety

- **Main Brain is never written directly.** The plugin creates/uses an AI
  Variant with sync mode `Manual Sync`. Merge into the Main Brain stays a human
  decision.
- **One checkpoint per completed turn.** The actor is
  `opencode-auto-memory`; the checkpoint source is `opencode-plugin`.
- **Only top-level sessions.** Subagent sessions (`parentID` set) are skipped,
  so helper agents do not create their own memory branches.
- **Only new turns.** A cursor per session is kept in OpenCode plugin storage;
  the next event captures messages after the cursor.
- **Compaction-aware.** When OpenCode compacts a session, the compaction summary
  is stored as the turn's prompt instead of losing the context, and a completed
  assistant turn is still captured even if the original user prompt is gone.
  Such memories carry `message.compacted: true`.
- **Retries.** MUM API calls are retried up to 3 times for network errors and
  HTTP 5xx responses. A turn is dropped with a logged error if MUM stays
  unreachable; it is not spooled to disk.
- **Failure cleanup.** If staging succeeds but the checkpoint commit is
  rejected, the draft is removed from the AI Working Context.

## Verify

In MUM, open the repository overview. You should see:

- a branch named **OpenCode Memory** (`is_main = false`);
- one effective memory per completed turn;
- no uncommitted drafts;
- **Main Brain still at its previous memory count.**

The same information is available from the REST API:

```bash
TOKEN=$(node -e "console.log(require(process.env.HOME + '/.mum/config.json').apiToken)")
curl -H "Authorization: Bearer $TOKEN" \
  http://127.0.0.1:4321/api/repositories
```

Use the returned repository id with
`GET /api/repositories/:repoId/overview`.

## Troubleshooting

- **No branch appears.** Make sure MUM is running on the URL in `MUM_API_URL`
  and that `~/.mum/config.json` (or `MUM_API_TOKEN`) holds the current token.
  Then restart OpenCode or touch the plugin file.
- **Memory lands in the wrong repository.** Set `MUM_REPOSITORY` to the
  repository id or exact name.
- **You reset `~/.mum` or recreated the database.** Restart OpenCode so the
  plugin drops its cached repository/branch ids.
- **Check that OpenCode loaded the plugin.** Run `opencode plugin list` and
  look for `mum-auto-memory`.

## Uninstall

Remove the plugin file and reload OpenCode:

```bash
rm ~/.config/opencode/plugins/mum-auto-memory.ts
```

Existing memories on the **OpenCode Memory** branch are kept in MUM.
