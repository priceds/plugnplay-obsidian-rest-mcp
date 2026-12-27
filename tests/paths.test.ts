import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { safePath } from '../src/paths';
test('reject escapes, private directories, alternate streams, junctions and device paths', (t) => {
  const base = mkdtempSync(join(tmpdir(), 'pnp-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const root = join(base, 'vault');
  mkdirSync(root);
  mkdirSync(join(root, 'Public'));
  writeFileSync(join(root, 'Public', 'ok.md'), 'data');
  symlinkSync(base, join(root, 'escape'), 'junction');
  for (const path of [
    '../out.md',
    '/bad.md',
    'a\\..\\b.md',
    'C:/notes.md',
    'Public/name:stream.md',
    'Public./note.md',
    '.Obsidian/settings.md',
    'NUL.md',
    'escape/new.md',
    'escape/vault/Public/ok.md',
    'config/private.md',
    'Public/bad\u001fname.md',
    'Public/bad\u0000name.md',
  ]) {
    assert.equal(safePath(root, path, 'config'), false, path);
  }
  for (const path of ['Public/ok.md', 'Public/new.md']) {
    assert.equal(safePath(root, path, 'config'), true, path);
  }
});
