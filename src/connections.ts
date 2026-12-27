import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Client } from './types';
import type { Approve } from './vault/changes';

export interface Grant extends Client {
  digest: string;
}

const savedGrant = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  folder: z.string(),
  write: z.boolean(),
  commands: z.array(z.string()),
});

export function loadGrants(data: unknown): Grant[] {
  if (data == null) {
    return [];
  }
  const parsed = z.object({ clients: z.array(savedGrant) }).safeParse(data);
  if (!parsed.success) {
    throw new Error('Invalid saved connections. Server startup cancelled.');
  }
  return parsed.data.clients;
}

function digest(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export class Connections {
  readonly seen = new Set<string>();
  readonly log: string[] = [];

  constructor(
    public clients: Grant[],
    private persist: (clients: Grant[]) => Promise<void>,
  ) {}

  authenticate(token: string) {
    const hash = digest(token);
    return this.clients.find((client) => client.digest === hash);
  }

  save() {
    return this.persist(this.clients);
  }

  async revoke(client: Grant) {
    client.write = false;
    this.clients = this.clients.filter((entry) => entry !== client);
    await this.save();
  }

  async pair(name: string, vault: string, approve: Approve) {
    const validName = /^[a-zA-Z0-9 ._-]{1,48}$/.test(name);
    const details = [
      'Unverified local client: ' + name,
      'Allow only if you just requested this connection.',
      'This grants read access to all accessible notes until you revoke it. Writes are off.',
    ].join('\n\n');
    if (!validName || !(await approve('Allow read access to ' + vault + '?', details))) {
      throw Object.assign(new Error('Pairing denied'), { status: 403 });
    }
    const token = randomBytes(32).toString('base64url');
    const grant = {
      id: randomUUID(),
      digest: digest(token),
      name,
      folder: '',
      write: false,
      commands: [],
    };
    this.clients.push(grant);
    try {
      await this.save();
    } catch (error) {
      this.clients = this.clients.filter((entry) => entry !== grant);
      throw error;
    }
    return token;
  }

  record(client: Client, name: string, path: unknown) {
    this.seen.add(client.id);
    const changes = ['create', 'edit', 'delete', 'move', 'undo', 'command', 'open'];
    if (!changes.includes(name)) {
      return;
    }
    const time = new Date().toLocaleTimeString();
    this.log.unshift([time, client.name, name, path].join('  '));
    if (this.log.length > 50) {
      this.log.pop();
    }
  }
}
