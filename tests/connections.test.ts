import test from 'node:test';
import assert from 'node:assert/strict';
import { Connections, loadGrants } from '../src/connections';

test('pairing persists a digest, grants read access and supports revocation', async () => {
  let saved = '';
  const connections = new Connections([], async (clients) => {
    saved = JSON.stringify(clients);
  });
  const token = await connections.pair('Test', 'Sandbox', async () => true);
  assert.ok(!saved.includes(token));
  const grant = connections.authenticate(token);
  assert.ok(grant);
  assert.equal(grant.write, false);
  assert.deepEqual(grant.commands, []);
  assert.deepEqual(loadGrants({ clients: JSON.parse(saved) }), [grant]);
  assert.throws(() => loadGrants({ clients: [{ ...grant, write: 'false' }] }));
  await connections.revoke(grant);
  assert.equal(connections.authenticate(token), undefined);
  assert.equal(saved, '[]');
});

test('denying pairing leaves the connection list empty', async () => {
  const connections = new Connections([], async () =>
    assert.fail('Unexpected persistence'),
  );
  await assert.rejects(
    connections.pair('Test', 'Sandbox', async () => false),
    /denied/,
  );
  assert.equal(connections.clients.length, 0);
});
