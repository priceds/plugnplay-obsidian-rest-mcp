import { tools } from '../src/vault/schemas';
import test from 'node:test';
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import { startServer } from '../src/server/index.js';
import type { Api, Client, Tool } from '../src/types.js';

const client: Client = { id: 'c1', name: 'test', folder: '', write: true, commands: [] };

function fixture() {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const api: Api = {
    pair: async (name) => `token-${name}-0123456789`,
    authenticate: (token) => (token.startsWith('token-') ? client : undefined),
    tools,
    call: async (_client, name, args) => {
      calls.push({ name, args });
      return { ok: true, name };
    },
  };
  const server = startServer(api, 0);
  return new Promise<{ base: string; calls: typeof calls; close: () => Promise<void> }>(
    (resolve) => {
      server.once('listening', () => {
        const port = (server.address() as AddressInfo).port;
        resolve({
          base: `http://127.0.0.1:${port}`,
          calls,
          close: () =>
            new Promise<void>((done, reject) => {
              server.close((error) => {
                if (error) {
                  reject(error);
                  return;
                }
                done();
              });
            }),
        });
      });
    },
  );
}

test('server binds to loopback and supports pairing and MCP handshake', async (t) => {
  const f = await fixture();
  t.after(f.close);
  const pair = await fetch(`${f.base}/pair`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Claude' }),
  });
  assert.equal(pair.status, 200);
  assert.equal(
    ((await pair.json()) as { token: string }).token,
    'token-Claude-0123456789',
  );
  const headers = {
    authorization: 'Bearer token-Claude-0123456789',
    'content-type': 'application/json',
  };
  const initialized = await fetch(`${f.base}/mcp`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
  });
  assert.equal(initialized.status, 200);
  const initializedBody = (await initialized.json()) as {
    result: { protocolVersion: string };
  };
  assert.equal(initializedBody.result.protocolVersion, '2025-03-26');
  const listed = await fetch(`${f.base}/mcp`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
  });
  const listedBody = (await listed.json()) as { result: { tools: Tool[] } };
  assert.deepEqual(listedBody.result.tools, tools);
  assert.equal(
    listedBody.result.tools.some(
      (tool) => tool.name === 'active' || tool.name === 'open',
    ),
    false,
  );
});

test('rejects foreign host, browser pairing, and non JSON pairing', async (t) => {
  const f = await fixture();
  t.after(f.close);
  const port = new URL(f.base).port;
  const foreign = await new Promise<number>((resolve, reject) => {
    const request = httpRequest(
      {
        hostname: '127.0.0.1',
        port,
        path: '/pair',
        method: 'POST',
        headers: {
          host: `example.com:${port}`,
          'content-type': 'application/json',
          'content-length': '2',
        },
      },
      (response) => {
        response.resume();
        resolve(response.statusCode ?? 0);
      },
    );
    request.on('error', reject);
    request.end('{}');
  });
  assert.equal(foreign, 403);
  const browser = await fetch(`${f.base}/pair`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: f.base },
    body: JSON.stringify({ name: 'Browser' }),
  });
  assert.equal(browser.status, 403);
  const wrongType = await fetch(`${f.base}/pair`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: '{}',
  });
  assert.equal(wrongType.status, 415);
});

test('authenticates MCP calls and maps REST active to active', async (t) => {
  const f = await fixture();
  t.after(f.close);
  const unauthenticated = await fetch(`${f.base}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(unauthenticated.status, 401);
  const response = await fetch(`${f.base}/active?path=Today.md`, {
    headers: { authorization: 'Bearer token-claude-0123456789' },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(f.calls, [{ name: 'active', args: {} }]);
});

test('maps vault paths and open requests to their tools', async (t) => {
  const f = await fixture();
  t.after(f.close);
  const headers = { authorization: 'Bearer token-claude-0123456789' };
  const read = await fetch(`${f.base}/vault/Docs%2FNote.md`, { headers });
  assert.equal(read.status, 200);
  const open = await fetch(`${f.base}/open`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ path: 'Docs/Note.md' }),
  });
  assert.equal(open.status, 200);
  assert.deepEqual(f.calls, [
    { name: 'read', args: { path: 'Docs/Note.md' } },
    { name: 'open', args: { path: 'Docs/Note.md' } },
  ]);
});

test('provides POST tool calls for advertised tools', async (t) => {
  const f = await fixture();
  t.after(f.close);
  const response = await fetch(`${f.base}/tools/edit`, {
    method: 'POST',
    headers: {
      authorization: 'Bearer token-claude-0123456789',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      path: 'Notes/Test.md',
      version: 'v1',
      operation: 'append',
      content: 'more text',
    }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(f.calls, [
    {
      name: 'edit',
      args: {
        path: 'Notes/Test.md',
        version: 'v1',
        operation: 'append',
        content: 'more text',
      },
    },
  ]);
});

test('rejects oversized request bodies', async (t) => {
  const f = await fixture();
  t.after(f.close);
  const body = 'a'.repeat(1024 * 1024 + 1);
  const response = await fetch(`${f.base}/pair`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(body)),
    },
    body,
  });
  assert.equal(response.status, 413);
});

test('REST and MCP share the write budget while reads remain available', async (t) => {
  const server = await fixture();
  t.after(server.close);
  const headers = {
    authorization: 'Bearer token-claude-0123456789',
    'content-type': 'application/json',
  };
  for (let count = 0; count < 20; count++) {
    const result = await fetch(server.base + '/tools/create', {
      method: 'POST',
      headers,
      body: '{}',
    });
    assert.equal(result.status, 200);
  }
  const message = {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'create', arguments: {} },
  };
  const blocked = await fetch(server.base + '/mcp', {
    method: 'POST',
    headers,
    body: JSON.stringify(message),
  });
  assert.equal(blocked.status, 429);
  const listing = await fetch(server.base + '/vault/', { headers });
  assert.equal(listing.status, 200);
  assert.deepEqual(server.calls.at(-1), { name: 'list', args: {} });
});

test('browser origins cannot read vault data with a valid token', async (t) => {
  const server = await fixture();
  t.after(server.close);
  const response = await fetch(server.base + '/vault', {
    headers: {
      authorization: 'Bearer token-claude-0123456789',
      origin: 'https://example.org',
    },
  });
  assert.equal(response.status, 403);
  assert.equal(server.calls.length, 0);
});
