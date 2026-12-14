import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** Registry checks happen at most this often (unless forced with `mum update`). */
export const UPDATE_CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000;

/** Compares dotted numeric versions (`1.10.0` > `1.9.3`). Pre-release tags sort before the release. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => {
    const [core, pre] = v.trim().replace(/^v/, '').split('-', 2);
    return { nums: core.split('.').map((n) => Number.parseInt(n, 10) || 0), pre: pre ?? '' };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < Math.max(pa.nums.length, pb.nums.length); i++) {
    const d = (pa.nums[i] ?? 0) - (pb.nums[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  if (pa.pre === pb.pre) return 0;
  if (!pa.pre) return 1;
  if (!pb.pre) return -1;
  return pa.pre > pb.pre ? 1 : -1;
}

/** npm registry base URL, honoring the user's npm config (e.g. a corporate mirror). */
export function registryBaseUrl(): string {
  const configured = process.env.npm_config_registry || process.env.NPM_CONFIG_REGISTRY;
  return (configured || 'https://registry.npmjs.org').replace(/\/+$/, '');
}

export function registryLatestUrl(packageName: string, base: string = registryBaseUrl()): string {
  // Scoped packages: @scope/name -> @scope%2Fname
  return `${base}/${encodeURIComponent(packageName).replace(/^%40/, '@')}/latest`;
}

/** Latest published version, or null on any network/registry problem (never throws). */
export async function fetchLatestVersion(packageName: string, timeoutMs = 2500): Promise<string | null> {
  try {
    const res = await fetch(registryLatestUrl(packageName), {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: 'application/json' },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { version?: unknown };
    return typeof body.version === 'string' ? body.version : null;
  } catch {
    return null;
  }
}

const isWindows = process.platform === 'win32';

/**
 * Returns the npm prefix of a GLOBAL install (`npm install -g`) of this package,
 * or null for local / npx / source checkouts. Detection uses the on-disk layout
 * instead of parsing `npm root -g` output (npm masks secret-looking path
 * segments in its output, which made that unreliable):
 *   POSIX:   <prefix>/lib/node_modules/<pkg>   with <prefix>/bin/<bin> -> this package
 *   Windows: <prefix>/node_modules/<pkg>       with <prefix>/<bin>.cmd
 */
export function detectGlobalPrefix(packageRoot: string, binName = 'mum'): string | null {
  try {
    const real = fs.realpathSync(packageRoot);
    if (/[\\/]_npx[\\/]/.test(real)) return null;
    let nodeModules = path.dirname(real);
    if (path.basename(nodeModules).startsWith('@')) nodeModules = path.dirname(nodeModules); // scoped package
    if (path.basename(nodeModules) !== 'node_modules') return null;

    if (isWindows) {
      const prefix = path.dirname(nodeModules);
      return fs.existsSync(path.join(prefix, `${binName}.cmd`)) ? prefix : null;
    }
    const lib = path.dirname(nodeModules);
    if (path.basename(lib) !== 'lib') return null;
    const prefix = path.dirname(lib);
    const bin = path.join(prefix, 'bin', binName);
    if (!fs.existsSync(bin)) return null;
    return fs.realpathSync(bin).startsWith(real + path.sep) ? prefix : null;
  } catch {
    return null;
  }
}

/** True when this package was installed with `npm install -g`. */
export function isGlobalInstall(packageRoot: string): boolean {
  return detectGlobalPrefix(packageRoot) !== null;
}

export interface AutoUpdateContext {
  packageName: string;
  currentVersion: string;
  packageRoot: string;
  /** Last check time (ISO) and a callback to persist the new one. */
  lastCheck?: string;
  recordCheck: (iso: string) => void;
  /** Ignore the 12h throttle (used by `mum update`). */
  force?: boolean;
  log: (line: string) => void;
}

export type AutoUpdateResult =
  | { status: 'skipped'; reason: string }
  | { status: 'up-to-date'; latest: string | null }
  | { status: 'available'; latest: string; reason: string }
  | { status: 'updated'; latest: string }
  | { status: 'failed'; latest: string };

/**
 * Checks npm for a newer release and, for global installs, installs it with
 * `npm install -g <pkg>@latest`. The caller restarts the CLI on `updated`.
 */
export async function checkAndUpdate(ctx: AutoUpdateContext, now: Date = new Date()): Promise<AutoUpdateResult> {
  if (!ctx.force && ctx.lastCheck) {
    const last = Date.parse(ctx.lastCheck);
    if (Number.isFinite(last) && now.getTime() - last < UPDATE_CHECK_INTERVAL_MS) {
      return { status: 'skipped', reason: 'checked recently' };
    }
  }
  const latest = await fetchLatestVersion(ctx.packageName);
  ctx.recordCheck(now.toISOString());
  if (!latest || compareVersions(latest, ctx.currentVersion) <= 0) {
    return { status: 'up-to-date', latest };
  }
  const prefix = detectGlobalPrefix(ctx.packageRoot);
  if (!prefix) {
    return {
      status: 'available',
      latest,
      reason: `not a global install — run: npm install -g ${ctx.packageName}@latest`,
    };
  }

  ctx.log(`Updating ${ctx.packageName} ${ctx.currentVersion} → ${latest} ...`);
  // Install into the same prefix this copy lives in (works with nvm/volta/custom prefixes).
  const install = spawnSync('npm', ['install', '-g', '--prefix', prefix, `${ctx.packageName}@${latest}`], {
    stdio: 'inherit',
    shell: isWindows,
  });
  return install.status === 0 ? { status: 'updated', latest } : { status: 'failed', latest };
}

/** Re-runs the (now updated) CLI with the same arguments and mirrors its exit code. */
export function restartCli(argv: string[]): void {
  const child = spawn(process.execPath, [process.argv[1], ...argv], {
    stdio: 'inherit',
    env: { ...process.env, MUM_SKIP_UPDATE_ONCE: '1' },
  });
  const forward = (signal: NodeJS.Signals) => child.kill(signal);
  process.on('SIGINT', forward);
  process.on('SIGTERM', forward);
  child.on('exit', (code, signal) => {
    process.exit(code ?? (signal ? 1 : 0));
  });
}
