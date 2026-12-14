#!/usr/bin/env node
/**
 * `mum` — one-command launcher for MUM (Brain Branch Explorer).
 *
 *   mum                 start the local server, print a clickable sign-in link, open the browser
 *   mum mcp             run the MCP server over stdio (for Claude Desktop, Cursor, ...)
 *   mum token [--rotate]  show (or regenerate) the local API token
 *   mum update          check npm and install the latest version now
 *   mum --version | --help
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateToken, loadConfig, mumHome, saveConfig, type MumConfig } from './config.ts';
import { checkAndUpdate, restartCli } from './update.ts';
import { color, hyperlink, openBrowser } from './terminal.ts';

// node:sqlite still emits an ExperimentalWarning on Node 22/24; keep the CLI output clean.
const originalEmitWarning = process.emitWarning.bind(process);
process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
  const text = typeof warning === 'string' ? warning : warning.message;
  const type = typeof rest[0] === 'string' ? rest[0] : (rest[0] as { type?: string } | undefined)?.type;
  const name = typeof warning === 'string' ? type : warning.name;
  if (name === 'ExperimentalWarning' && /SQLite|Type Stripping/i.test(text)) return;
  (originalEmitWarning as (...args: unknown[]) => void)(warning, ...rest);
}) as typeof process.emitWarning;

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8')) as {
  name: string;
  version: string;
};

interface Options {
  command: 'start' | 'mcp' | 'token' | 'update' | 'help' | 'version';
  port: number;
  host: string;
  open: boolean;
  update: boolean;
  demo: boolean;
  rotate: boolean;
}

function parseArgs(argv: string[]): Options {
  const opts: Options = {
    command: 'start',
    port: Number(process.env.PORT) || 4321,
    host: process.env.MUM_HOST || '127.0.0.1',
    open: process.env.MUM_NO_OPEN !== '1',
    update: process.env.MUM_NO_UPDATE !== '1',
    demo: false,
    rotate: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`Missing value for ${arg}`);
      return v;
    };
    switch (arg) {
      case 'start':
      case 'mcp':
      case 'token':
      case 'update':
        opts.command = arg;
        break;
      case 'help':
      case '-h':
      case '--help':
        opts.command = 'help';
        break;
      case '-v':
      case '--version':
        opts.command = 'version';
        break;
      case '-p':
      case '--port':
        opts.port = Number(value());
        break;
      case '--host':
        opts.host = value();
        break;
      case '--no-open':
        opts.open = false;
        break;
      case '--no-update':
        opts.update = false;
        break;
      case '--demo':
        opts.demo = true;
        break;
      case '--no-demo':
        opts.demo = false;
        break;
      case '--rotate':
        opts.rotate = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg} (see: mum --help)`);
    }
  }
  if (!Number.isInteger(opts.port) || opts.port < 1 || opts.port > 65535) {
    throw new Error(`Invalid port: ${opts.port}`);
  }
  return opts;
}

const HELP = `
MUM — Brain Branch Explorer ${PKG.version}
ONE BRAIN. MANY AI BRAINS.

Usage:
  mum [start] [options]   Start the local server and open the Web UI
  mum mcp                 Run the MCP server over stdio (for AI clients)
  mum token [--rotate]    Show or regenerate the local API token
  mum update              Check npm and install the latest version now

Options:
  -p, --port <n>   Port to listen on (default 4321, next free port if busy)
      --host <h>   Interface to bind (default 127.0.0.1 — local only)
      --no-open    Do not open the browser automatically
      --no-update  Skip the automatic update check for this run
      --demo       Create the demo Main Brain on first run (opt-in)
      --no-demo    Do not create the demo Main Brain (default)
  -v, --version    Print the version
  -h, --help       Show this help

Environment:
  MUM_HOME         Data directory (default ~/.mum)
  MUM_NO_UPDATE=1  Disable automatic updates (or set "autoUpdate": false in config.json)
  BRAIN_API_TOKEN  Override the generated API token
`;

function logLine(line = ''): void {
  process.stdout.write(`${line}\n`);
}

/** Returns true when the CLI was restarted into the new version (caller must stop). */
async function runUpdateCheck(
  config: MumConfig,
  home: string,
  force: boolean,
  restartArgv: string[] | null
): Promise<boolean> {
  const result = await checkAndUpdate({
    packageName: PKG.name,
    currentVersion: PKG.version,
    packageRoot: PACKAGE_ROOT,
    lastCheck: config.lastUpdateCheck,
    force,
    recordCheck: (iso) => {
      config.lastUpdateCheck = iso;
      saveConfig(config, home);
    },
    log: (line) => logLine(color(36, line)),
  });
  switch (result.status) {
    case 'updated':
      if (!restartArgv) {
        logLine(color(32, `✔ Updated to ${result.latest}.`));
        return false;
      }
      logLine(color(32, `✔ Updated to ${result.latest}. Restarting...`));
      restartCli(restartArgv);
      return true;
    case 'failed':
      logLine(color(33, `⚠ Automatic update to ${result.latest} failed. Run manually: npm install -g ${PKG.name}@latest`));
      break;
    case 'available':
      logLine(color(33, `ℹ Version ${result.latest} is available (${result.reason}).`));
      break;
    case 'up-to-date':
      if (force) logLine(`✔ ${PKG.name} ${PKG.version} is the latest version.`);
      break;
    case 'skipped':
      if (force) logLine(`Update check skipped: ${result.reason}`);
      break;
  }
  return false;
}

async function isMumServer(port: number, host: string): Promise<boolean> {
  try {
    const res = await fetch(`http://${host}:${port}/api/health`, { signal: AbortSignal.timeout(1500) });
    const body = (await res.json()) as { service?: string };
    return body.service === 'brain-branch-explorer';
  } catch {
    return false;
  }
}

function listen(server: http.Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

function displayHost(host: string): string {
  return host === '0.0.0.0' || host === '::' ? 'localhost' : host.includes(':') ? `[${host}]` : host;
}

function printReady(baseUrl: string, token: string, dbPath: string, reused: boolean): string {
  const signInUrl = `${baseUrl}/#token=${encodeURIComponent(token)}`;
  logLine();
  logLine(`  ${color(1, 'MUM — Brain Branch Explorer')} ${color(2, `v${PKG.version}`)}`);
  logLine(`  ${color(2, 'ONE BRAIN. MANY AI BRAINS.')}`);
  logLine();
  if (reused) logLine(`  ${color(33, 'Already running — reusing the existing server.')}`);
  logLine(`  ${color(32, '➜')} ${hyperlink(color(1, color(4, 'Click here to sign in and open Brain Branch Explorer')), signInUrl)}`);
  logLine(`  ${color(2, '  or paste this link into your browser:')} ${signInUrl}`);
  logLine();
  logLine(`  ${color(2, 'Data:')} ${dbPath}`);
  logLine(`  ${color(2, 'MCP: ')} mum mcp   ${color(2, '·  Stop: Ctrl+C')}`);
  logLine();
  return signInUrl;
}

async function start(opts: Options, config: MumConfig, home: string): Promise<void> {
  const token = process.env.BRAIN_API_TOKEN || config.apiToken;
  const dbPath = process.env.BRAIN_DB_PATH || path.join(home, 'brain.db');
  const host = displayHost(opts.host);

  // Lazy imports: the engine loads node:sqlite only after the warning filter is installed.
  const { initializeDatabase } = await import('../db/schema.ts');
  const { seedDemoRepository } = await import('../scripts/seed.ts');
  const { listMainBrains } = await import('../core/memory-engine.ts');
  const { createApp } = await import('../api/server.ts');

  // The server serves `web/dist` relative to the working directory: run from the package root.
  process.chdir(PACKAGE_ROOT);

  for (let port = opts.port; port < opts.port + 20; port++) {
    const baseUrl = `http://${host}:${port}`;
    if (await isMumServer(port, host === 'localhost' ? '127.0.0.1' : host)) {
      const url = printReady(baseUrl, token, dbPath, true);
      if (opts.open) openBrowser(url);
      return;
    }

    const db = initializeDatabase(dbPath);
    if (opts.demo && listMainBrains(db).length === 0) seedDemoRepository(db);
    const app = createApp(db, {
      apiToken: token,
      allowedOrigins: [`http://localhost:${port}`, `http://127.0.0.1:${port}`, baseUrl],
    });
    const server = http.createServer(app);
    try {
      await listen(server, port, opts.host);
    } catch (err) {
      db.close();
      if ((err as NodeJS.ErrnoException).code === 'EADDRINUSE') continue;
      throw err;
    }

    const url = printReady(baseUrl, token, dbPath, false);
    if (opts.open && !openBrowser(url)) {
      logLine(color(2, '  (Could not open a browser automatically — use the link above.)'));
    }
    const shutdown = () => {
      server.close(() => {
        db.close();
        process.exit(0);
      });
      setTimeout(() => process.exit(0), 2000).unref();
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    return;
  }
  throw new Error(`No free port found between ${opts.port} and ${opts.port + 19}.`);
}

async function runMcp(home: string): Promise<void> {
  // stdout belongs to the MCP protocol: never print anything else here.
  const dbPath = process.env.BRAIN_DB_PATH || path.join(home, 'brain.db');
  const { initializeDatabase } = await import('../db/schema.ts');
  const { createMcpServer } = await import('../mcp/mcp-server.ts');
  const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
  const db = initializeDatabase(dbPath);
  await createMcpServer(db).connect(new StdioServerTransport());
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const opts = parseArgs(argv);
  if (opts.command === 'help') return void logLine(HELP);
  if (opts.command === 'version') return void logLine(PKG.version);

  const home = mumHome();
  if (opts.command === 'mcp') return runMcp(home);

  const config = loadConfig(home);
  if (opts.command === 'token') {
    if (opts.rotate) {
      config.apiToken = generateToken();
      saveConfig(config, home);
      logLine('New API token generated (restart `mum` for it to take effect):');
    }
    return void logLine(config.apiToken);
  }
  if (opts.command === 'update') {
    await runUpdateCheck(config, home, true, null);
    return;
  }

  const skipUpdate = process.env.MUM_SKIP_UPDATE_ONCE === '1' || process.env.CI || !config.autoUpdate || !opts.update;
  if (!skipUpdate && (await runUpdateCheck(config, home, false, argv))) return;
  await start(opts, config, home);
}

const invokedDirectly = (() => {
  try {
    return fs.realpathSync(process.argv[1] ?? '') === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  main().catch((err: unknown) => {
    process.stderr.write(`mum: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
