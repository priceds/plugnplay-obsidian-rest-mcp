import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'plugnplay-installer-'));
  const vault = join(root, 'My Test Vault');
  const config = join(vault, '.obsidian');
  const script = join(root, 'scripts', 'install.mjs');
  const destination = join(config, 'plugins', 'plugnplay-rest-mcp');
  mkdirSync(join(root, 'scripts'));
  mkdirSync(config, { recursive: true });
  copyFileSync('scripts/install.mjs', script);
  copyFileSync('manifest.json', join(root, 'manifest.json'));
  for (const file of ['main.js', 'styles.css', 'THIRD-PARTY-NOTICES.txt']) {
    writeFileSync(join(root, file), 'test artifact');
  }
  function run(...args: string[]) {
    return spawnSync(process.execPath, [script, vault, ...args], { encoding: 'utf8' });
  }
  function cleanup() {
    rmSync(root, { recursive: true, force: true });
  }
  return { root, config, destination, run, cleanup };
}

test('installer handles spaces, requires an explicit upgrade and preserves grants', (t) => {
  const setup = fixture();
  t.after(setup.cleanup);
  const plugins = join(setup.config, 'community-plugins.json');
  writeFileSync(plugins, '["another-plugin"]');
  const first = setup.run();
  assert.equal(first.status, 0, first.stderr);
  const data = join(setup.destination, 'data.json');
  writeFileSync(data, 'existing settings');
  assert.notEqual(setup.run().status, 0);
  writeFileSync(join(setup.root, 'main.js'), 'new build');
  const updated = setup.run('--update');
  assert.equal(updated.status, 0, updated.stderr);
  assert.equal(readFileSync(join(setup.destination, 'main.js'), 'utf8'), 'new build');
  assert.equal(readFileSync(data, 'utf8'), 'existing settings');
  assert.equal(readFileSync(plugins, 'utf8'), '["another-plugin"]');
});

test('installer refuses a redirected plugin directory', (t) => {
  const setup = fixture();
  t.after(setup.cleanup);
  symlinkSync(setup.root, join(setup.config, 'plugins'), 'junction');
  const result = setup.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /without links/);
});
