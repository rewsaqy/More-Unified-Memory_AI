import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Per-user settings for the `mum` CLI, stored in `<MUM_HOME>/config.json` (mode 0600). */
export interface MumConfig {
  /** Bearer token protecting the local REST API. Generated on first run. */
  apiToken: string;
  /** Install newer npm releases automatically on start (default true). */
  autoUpdate: boolean;
  /** ISO timestamp of the last npm registry check. */
  lastUpdateCheck?: string;
}

/** Data directory: `MUM_HOME` or `~/.mum`. */
export function mumHome(): string {
  return process.env.MUM_HOME || path.join(os.homedir(), '.mum');
}

export function configPath(home: string = mumHome()): string {
  return path.join(home, 'config.json');
}

export function generateToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

function ensureHome(home: string): void {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
}

export function saveConfig(config: MumConfig, home: string = mumHome()): void {
  ensureHome(home);
  const file = configPath(home);
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  // writeFileSync keeps the mode of an existing file; tighten it explicitly.
  fs.chmodSync(file, 0o600);
}

/** Loads the config, creating it (with a fresh token) on first run. */
export function loadConfig(home: string = mumHome()): MumConfig {
  ensureHome(home);
  const file = configPath(home);
  let raw: Partial<MumConfig> = {};
  if (fs.existsSync(file)) {
    try {
      raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<MumConfig>;
    } catch {
      raw = {};
    }
  }
  const config: MumConfig = {
    apiToken: typeof raw.apiToken === 'string' && raw.apiToken.length >= 16 ? raw.apiToken : generateToken(),
    autoUpdate: raw.autoUpdate !== false,
    ...(typeof raw.lastUpdateCheck === 'string' ? { lastUpdateCheck: raw.lastUpdateCheck } : {}),
  };
  if (JSON.stringify(config) !== JSON.stringify(raw)) saveConfig(config, home);
  return config;
}
