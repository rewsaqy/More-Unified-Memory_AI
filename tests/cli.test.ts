import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, saveConfig } from '../src/cli/config.ts';
import { checkAndUpdate, compareVersions, detectGlobalPrefix, registryLatestUrl } from '../src/cli/update.ts';
import { hyperlink } from '../src/cli/terminal.ts';

describe('mum CLI helpers', () => {
  it('compares versions numerically, with pre-releases before releases', () => {
    assert.equal(compareVersions('1.10.0', '1.9.3'), 1);
    assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
    assert.equal(compareVersions('v2.0.0', '10.0.0'), -1);
    assert.equal(compareVersions('1.2.0-beta.1', '1.2.0'), -1);
  });

  it('builds registry URLs for plain and scoped packages', () => {
    assert.equal(registryLatestUrl('mum-ai', 'https://registry.npmjs.org'), 'https://registry.npmjs.org/mum-ai/latest');
    assert.equal(registryLatestUrl('@acme/mum', 'https://registry.npmjs.org'), 'https://registry.npmjs.org/@acme%2Fmum/latest');
    assert.equal(registryLatestUrl('mum-ai', 'http://mirror.local:4873'), 'http://mirror.local:4873/mum-ai/latest');
  });

  it('wraps text in an OSC 8 hyperlink only when enabled', () => {
    const url = 'http://127.0.0.1:4321/#token=abc';
    assert.equal(hyperlink('Open', url, false), 'Open');
    assert.equal(hyperlink('Open', url, true), `\u001b]8;;${url}\u001b\\Open\u001b]8;;\u001b\\`);
  });

  it('creates a private config with a generated token and keeps it stable', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mum-home-'));
    try {
      const first = loadConfig(home);
      assert.ok(first.apiToken.length >= 32);
      assert.equal(first.autoUpdate, true);
      assert.equal(loadConfig(home).apiToken, first.apiToken);
      if (process.platform !== 'win32') {
        assert.equal(fs.statSync(path.join(home, 'config.json')).mode & 0o777, 0o600);
      }
      saveConfig({ ...first, autoUpdate: false }, home);
      assert.equal(loadConfig(home).autoUpdate, false);
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

  it('detects a global npm install from the on-disk layout only', { skip: process.platform === 'win32' }, () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mum-prefix-'));
    try {
      const pkg = path.join(root, 'lib', 'node_modules', 'mum-ai');
      fs.mkdirSync(path.join(pkg, 'dist', 'cli'), { recursive: true });
      fs.writeFileSync(path.join(pkg, 'dist', 'cli', 'mum.js'), '');
      // No bin link yet -> not a (complete) global install.
      assert.equal(detectGlobalPrefix(pkg), null);
      fs.mkdirSync(path.join(root, 'bin'));
      fs.symlinkSync(path.join(pkg, 'dist', 'cli', 'mum.js'), path.join(root, 'bin', 'mum'));
      assert.equal(detectGlobalPrefix(pkg), fs.realpathSync(root));

      // A project-local install (node_modules directly under a project) is not global.
      const local = path.join(root, 'project', 'node_modules', 'mum-ai');
      fs.mkdirSync(local, { recursive: true });
      assert.equal(detectGlobalPrefix(local), null);
      // npx cache is never treated as global.
      const npx = path.join(root, '_npx', 'abc', 'lib', 'node_modules', 'mum-ai');
      fs.mkdirSync(npx, { recursive: true });
      assert.equal(detectGlobalPrefix(npx), null);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('throttles registry checks to once per interval without touching the network', async () => {
    let recorded: string | undefined;
    const now = new Date('2026-12-14T12:00:00.000Z');
    const result = await checkAndUpdate(
      {
        packageName: 'mum-test-package',
        currentVersion: '1.0.0',
        packageRoot: process.cwd(),
        lastCheck: new Date(now.getTime() - 60_000).toISOString(),
        recordCheck: (iso) => (recorded = iso),
        log: () => {},
      },
      now
    );
    assert.deepEqual(result, { status: 'skipped', reason: 'checked recently' });
    assert.equal(recorded, undefined);
  });
});
