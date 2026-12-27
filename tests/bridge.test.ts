import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import assert from 'node:assert/strict';
import type { App } from 'obsidian';
import { tools, VaultService } from '../src/vault/index';
import { startServer } from '../src/server/index';

test(
  'stdio bridge pairs, lists tools, reads the fixture and refuses writes',
  { timeout: 10000 },
  async (t) => {
    const path = 'Connection test.md';
    const note = { path, name: path, extension: 'md' };
    const vault = {
      getAbstractFileByPath: (requestedPath: string) =>
        requestedPath === path ? note : null,
      read: async () => readFileSync('tests/fixture.txt', 'utf8'),
    };
    const service = new VaultService(
      { vault } as unknown as App,
      async () => false,
      () => true,
    );
    const client = { name: 'Smoke', id: '1', folder: '', commands: [], write: false };
    const token = 'test-only-local-credential';
    const server = startServer(
      {
        tools,
        pair: async (name) => {
          assert.equal(name, 'Smoke');
          return token;
        },
        authenticate: (value) => (value === token ? client : undefined),
        call: (...args) => service.call(...args),
      },
      0,
    );
    await once(server, 'listening');
    t.after(() => {
      server.closeAllConnections();
      server.close();
    });

    const port = (server.address() as AddressInfo).port;
    const child = spawn(process.execPath, ['bridge.cjs', 'Smoke'], {
      env: { ...process.env, PNP_TEST_PORT: String(port) },
    });
    t.after(() => {
      if (child.exitCode === null) {
        child.kill();
      }
    });
    let output = '';
    let errors = '';
    child.stdout.on('data', (data) => {
      output += data;
    });
    child.stderr.on('data', (data) => {
      errors += data;
    });
    const closed = once(child, 'close');

    const requests = [
      { id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } },
      { method: 'notifications/initialized' },
      { id: 2, method: 'tools/list' },
      { id: 3, method: 'tools/call', params: { name: 'read', arguments: { path } } },
      {
        id: 4,
        method: 'tools/call',
        params: { name: 'create', arguments: { path: 'x.md', content: 'blocked' } },
      },
    ];
    const frames = requests.map((request) =>
      JSON.stringify({ jsonrpc: '2.0', ...request }),
    );
    child.stdin.end(frames.join('\n') + '\n');

    assert.equal((await closed)[0], 0, errors);
    const replies = output
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    assert.equal(replies.length, 4);
    assert.equal(replies[1].result.tools.length, 11);
    assert.match(replies[2].result.content[0].text, /amber canoe 482/);
    assert.ok(replies[3].error || replies[3].result.isError);
    assert.ok(!output.includes(token));
  },
);
