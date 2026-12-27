import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { unzipSync, strFromU8 } from 'fflate';
import { startServer } from '../src/server';
import { tools } from '../src/vault/schemas';
import { Connections } from '../src/connections';

function extractBridge(folder: string) {
  const entries = unzipSync(readFileSync('dist/plugnplay-claude.mcpb'));
  assert.deepEqual(Object.keys(entries).sort(), ['manifest.json', 'server/bridge.cjs']);
  const manifest = JSON.parse(strFromU8(entries['manifest.json']));
  assert.equal(manifest.manifest_version, '0.3');
  assert.equal(manifest.server.type, 'node');
  assert.equal(manifest.server.entry_point, 'server/bridge.cjs');
  assert.equal(manifest.server.mcp_config.command, 'node');
  assert.deepEqual(manifest.server.mcp_config.args, [
    '${__dirname}/server/bridge.cjs',
    'Claude',
  ]);
  const bridge = join(folder, 'bridge.cjs');
  writeFileSync(bridge, entries['server/bridge.cjs']);
  assert.deepEqual(readFileSync(bridge), readFileSync('bridge.cjs'));
  return bridge;
}

async function launch(bridge: string, folder: string, port: number) {
  const child = spawn(process.execPath, [bridge, 'Claude'], {
    env: { ...process.env, LOCALAPPDATA: folder, PNP_TEST_PORT: String(port) },
    timeout: 5000,
  });
  let output = '';
  let errors = '';
  child.stdout.on('data', (chunk) => {
    output += chunk;
  });
  child.stderr.on('data', (chunk) => {
    errors += chunk;
  });
  const closed = once(child, 'close');
  const frames = [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } },
    { method: 'notifications/initialized' },
    { id: 2, method: 'tools/list' },
    {
      id: 3,
      method: 'tools/call',
      params: { name: 'read', arguments: { path: 'Demo.md' } },
    },
    {
      id: 4,
      method: 'tools/call',
      params: { name: 'delete', arguments: { path: 'Demo.md' } },
    },
  ];
  for (const request of frames) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...request }) + '\n');
  }
  child.stdin.end();
  assert.equal((await closed)[0], 0, errors);
  const replies = output
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.equal(replies.length, 4);
  assert.equal(replies[1].result.tools.length, 11);
  assert.match(replies[2].result.content[0].text, /demo phrase/);
  assert.equal(replies[3].error.code, -32003);
}

test('Claude bundle pairs once, reconnects and keeps writes disabled', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'plugnplay-claude-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const bridge = extractBridge(folder);
  const connections = new Connections([], async () => {});
  const server = startServer(
    {
      tools,
      pair: (name) => connections.pair(name, 'Test', async () => true),
      authenticate: connections.authenticate.bind(connections),
      call: async (client, name) => {
        assert.equal(client.name, 'Claude');
        assert.equal(name, 'read');
        return { content: 'demo phrase' };
      },
    },
    0,
  );
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const port = (server.address() as AddressInfo).port;
  await launch(bridge, folder, port);
  await launch(bridge, folder, port);
  assert.equal(connections.clients.length, 1);
});
