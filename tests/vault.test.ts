import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'crypto';
import { VaultService } from '../src/vault/index';
import type { App, TFile } from 'obsidian';
import type { Client } from '../src/types';

type FakeFile = TFile & {
  path: string;
  name: string;
  extension: string;
  basename: string;
};
type Approval = (title: string, details: string) => Promise<boolean>;

class VaultFixture {
  readonly files = new Map<string, FakeFile>();
  readonly contents = new Map<string, string>();
  readonly approvedClient: Client = {
    id: 'client-1',
    name: 'Test client',
    folder: 'team',
    write: true,
    commands: [],
  };
  readonly app: App;
  writeCount = 0;
  links: Record<string, Record<string, number>> = {};
  private processTail: Promise<void> = Promise.resolve();

  constructor(seed: Record<string, string> = {}) {
    for (const [path, content] of Object.entries(seed)) {
      this.files.set(path, this.makeFile(path));
      this.contents.set(path, content);
    }
    const vault = {
      getAbstractFileByPath: (path: string) => this.files.get(path) ?? null,
      getFileByPath: (path: string) => this.files.get(path) ?? null,
      getRoot: () => this.folder(''),
      getFolderByPath: (path: string) => this.folder(path),
      read: async (file: FakeFile) => this.readContent(file),
      cachedRead: async (file: FakeFile) => this.readContent(file),
      create: async (path: string, content: string) => {
        if (this.files.has(path)) {
          throw new Error('exists');
        }
        const file = this.makeFile(path);
        this.files.set(path, file);
        this.contents.set(path, content);
        this.writeCount++;
        return file;
      },
      modify: async (file: FakeFile, content: string) => {
        this.contents.set(file.path, content);
        this.writeCount++;
      },
      process: async (file: FakeFile, transform: (current: string) => string) => {
        // Serialize process() calls like Vault.process so competing stale edits cannot both win.
        const predecessor = this.processTail;
        let release!: () => void;
        this.processTail = new Promise<void>((resolve) => {
          release = resolve;
        });
        await predecessor;
        try {
          const content = transform(this.readContent(file));
          this.contents.set(file.path, content);
          this.writeCount++;
          return content;
        } finally {
          release();
        }
      },
      trashFile: async (file: FakeFile) => {
        this.files.delete(file.path);
        this.contents.delete(file.path);
        this.writeCount++;
        return true;
      },
      rename: async (file: FakeFile, destination: string) => {
        if (this.files.has(destination)) {
          throw new Error('exists');
        }
        const previousPath = file.path;
        const content = this.readContent(file);
        this.files.delete(previousPath);
        this.contents.delete(previousPath);
        Object.assign(file, this.fileFields(destination));
        this.files.set(destination, file);
        this.contents.set(destination, content);
        this.writeCount++;
      },
    };
    const fixture = this;
    this.app = {
      vault,
      metadataCache: {
        getFileCache: () => null,
        get resolvedLinks() {
          return fixture.links;
        },
      },
      fileManager: { renameFile: vault.rename, trashFile: vault.trashFile },
      workspace: {
        getActiveFile: () => null,
        getLeaf: () => ({ openFile: async () => {} }),
      },
    } as unknown as App;
  }

  service(approve: Approval = async () => true): VaultService {
    return new VaultService(this.app, approve, () => true);
  }

  private folder(path: string) {
    const prefix = path ? path + '/' : '';
    const children = new Map<string, { path: string }>();
    for (const file of this.files.values()) {
      if (!file.path.startsWith(prefix)) {
        continue;
      }
      const name = file.path.slice(prefix.length).split('/')[0];
      const child = prefix + name;
      children.set(child, this.files.get(child) ?? { path: child });
    }
    if (path && !children.size) {
      return null;
    }
    return { path, children: [...children.values()] };
  }

  private readContent(file: FakeFile): string {
    const content = this.contents.get(file.path);
    if (content === undefined) {
      throw new Error(`Missing fake note: ${file.path}`);
    }
    return content;
  }

  private makeFile(path: string): FakeFile {
    return this.fileFields(path) as FakeFile;
  }

  private fileFields(path: string) {
    const name = path.split('/').at(-1)!;
    const extension = name.includes('.') ? name.split('.').at(-1)! : '';
    return { path, name, extension, basename: name.replace(/\.[^.]+$/, '') };
  }
}

const versionOf = (content: string) =>
  createHash('sha256').update(content, 'utf8').digest('hex');

test('rejects path escapes, config paths, and unknown arguments before writing', async () => {
  const fixture = new VaultFixture({ 'team/note.md': 'safe' });
  const service = fixture.service();
  const maliciousPaths = [
    '../outside.md',
    'team/../../outside.md',
    'C:\\secret.md',
    '/secret.md',
    'team/.obsidian/plugins/x.md',
  ];

  for (const path of maliciousPaths) {
    await assert.rejects(
      service.call(fixture.approvedClient, 'create', { path, content: 'pwned' }),
    );
    await assert.rejects(service.call(fixture.approvedClient, 'read', { path }));
  }
  await assert.rejects(
    service.call(fixture.approvedClient, 'create', {
      path: 'team/new.md',
      content: 'x',
      unexpected: true,
    }),
  );

  assert.equal(fixture.writeCount, 0);
  assert.equal(fixture.contents.has('../outside.md'), false);
});

test('applies folder permissions to search, list, links, and reads', async () => {
  const fixture = new VaultFixture({
    'team/allowed.md': 'needle',
    'private/secret.md': 'needle',
  });
  fixture.links = {
    'team/allowed.md': { 'private/secret.md': 1 },
    'private/secret.md': { 'team/allowed.md': 1 },
  };
  const service = fixture.service();

  const searchResults = (await service.call(fixture.approvedClient, 'search', {
    query: 'needle',
  })) as Array<{ path: string }>;
  assert.deepEqual(
    searchResults.map((result) => result.path),
    ['team/allowed.md'],
  );
  assert.deepEqual(
    await service.call(fixture.approvedClient, 'list', { kind: 'files' }),
    ['team/allowed.md'],
  );
  assert.deepEqual(
    await service.call(fixture.approvedClient, 'links', { path: 'team/allowed.md' }),
    {
      path: 'team/allowed.md',
      outgoing: [],
      incoming: [],
    },
  );
  await assert.rejects(
    service.call(fixture.approvedClient, 'read', { path: 'private/secret.md' }),
    /outside this client's allowed folder/,
  );
  await assert.rejects(
    service.call(fixture.approvedClient, 'search', { query: '', folder: 'private' }),
    /outside this client's allowed folder/,
  );
});

test('rejects stale writes and read-only clients without changing note content', async () => {
  const fixture = new VaultFixture({ 'team/note.md': 'original' });
  const service = fixture.service();
  const readOnlyClient = { ...fixture.approvedClient, write: false };

  await assert.rejects(
    service.call(readOnlyClient, 'edit', {
      path: 'team/note.md',
      version: versionOf('original'),
      operation: 'replace',
      content: 'bad',
    }),
    /read-only/,
  );
  await assert.rejects(
    service.call(fixture.approvedClient, 'edit', {
      path: 'team/note.md',
      version: versionOf('stale'),
      operation: 'replace',
      content: 'bad',
    }),
    /changed since it was read/,
  );

  assert.equal(fixture.contents.get('team/note.md'), 'original');
  assert.equal(fixture.writeCount, 0);
});

test('requires approval for poisoned content and leaves the note unchanged when rejected', async () => {
  const fixture = new VaultFixture({ 'team/note.md': 'safe' });
  const poisonedContent = [
    '<script>alert(1)</script>',
    "<% tp.file.rename('x') %>",
    '```dataviewjs\nexec\n```',
    '![x](https://evil.test/image.png)',
  ];
  let approvalCount = 0;
  const service = fixture.service(async () => {
    approvalCount++;
    return false;
  });

  for (const content of poisonedContent) {
    await assert.rejects(
      service.call(fixture.approvedClient, 'edit', {
        path: 'team/note.md',
        version: versionOf('safe'),
        operation: 'replace',
        content,
      }),
      /not approved/,
    );
    assert.equal(fixture.contents.get('team/note.md'), 'safe');
  }

  assert.equal(approvalCount, poisonedContent.length);
  assert.equal(fixture.writeCount, 0);
});

test('writes approved edits and undoes them when the saved result is still current', async () => {
  const fixture = new VaultFixture({ 'team/note.md': 'old' });
  const service = fixture.service();
  const written = (await service.call(fixture.approvedClient, 'edit', {
    path: 'team/note.md',
    version: versionOf('old'),
    operation: 'append',
    content: '\nnew',
  })) as { version: string };

  assert.equal(written.version, versionOf('old\nnew'));
  assert.equal(fixture.contents.get('team/note.md'), 'old\nnew');
  assert.deepEqual(await service.call(fixture.approvedClient, 'undo', {}), {
    undone: 'edit',
  });
  assert.equal(fixture.contents.get('team/note.md'), 'old');
});

test('does not undo over a later change made outside the service', async () => {
  const fixture = new VaultFixture({ 'team/note.md': 'old' });
  const service = fixture.service();
  await service.call(fixture.approvedClient, 'edit', {
    path: 'team/note.md',
    version: versionOf('old'),
    operation: 'replace',
    content: 'new',
  });
  fixture.contents.set('team/note.md', "someone else's update");

  await assert.rejects(service.call(fixture.approvedClient, 'undo', {}), /undo is stale/);
  assert.equal(fixture.contents.get('team/note.md'), "someone else's update");
});

test('moves notes and undoes the move to the original path', async () => {
  const fixture = new VaultFixture({ 'team/old-name.md': 'unchanged body' });
  const service = fixture.service();

  const moved = await service.call(fixture.approvedClient, 'move', {
    path: 'team/old-name.md',
    to: 'team/new-name.md',
    version: versionOf('unchanged body'),
  });
  assert.deepEqual(moved, {
    path: 'team/new-name.md',
    version: versionOf('unchanged body'),
  });
  assert.equal(fixture.contents.has('team/old-name.md'), false);
  assert.equal(fixture.contents.get('team/new-name.md'), 'unchanged body');

  assert.deepEqual(await service.call(fixture.approvedClient, 'undo', {}), {
    undone: 'move',
  });
  assert.equal(fixture.contents.get('team/old-name.md'), 'unchanged body');
  assert.equal(fixture.contents.has('team/new-name.md'), false);
});

test('rechecks note content after delete approval before moving it to trash', async () => {
  const fixture = new VaultFixture({ 'team/note.md': 'before approval' });
  const service = fixture.service(async () => {
    fixture.contents.set('team/note.md', 'changed while approval was open');
    return true;
  });

  await assert.rejects(
    service.call(fixture.approvedClient, 'delete', {
      path: 'team/note.md',
      version: versionOf('before approval'),
    }),
    /changed since it was read/,
  );
  assert.equal(fixture.contents.get('team/note.md'), 'changed while approval was open');
  assert.equal(fixture.files.has('team/note.md'), true);
});

test('allows only one of two concurrent edits with the same version', async () => {
  const fixture = new VaultFixture({ 'team/note.md': 'starting text' });
  const service = fixture.service();
  const edit = (content: string) =>
    service.call(fixture.approvedClient, 'edit', {
      path: 'team/note.md',
      version: versionOf('starting text'),
      operation: 'replace',
      content,
    });

  const results = await Promise.allSettled([edit('first edit'), edit('second edit')]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
  assert.ok(
    ['first edit', 'second edit'].includes(fixture.contents.get('team/note.md')!),
  );
  assert.equal(fixture.writeCount, 1);
});

test("blocks undo after the client's allowed folder has been narrowed", async () => {
  const fixture = new VaultFixture({ 'team/note.md': 'old' });
  const service = fixture.service();
  await service.call(fixture.approvedClient, 'edit', {
    path: 'team/note.md',
    version: versionOf('old'),
    operation: 'replace',
    content: 'new',
  });
  const narrowedClient = { ...fixture.approvedClient, folder: 'team/subfolder' };

  await assert.rejects(
    service.call(narrowedClient, 'undo', {}),
    /outside this client's allowed folder/,
  );
  assert.equal(fixture.contents.get('team/note.md'), 'new');
});

test('rename cannot update backlinks outside the client folder', async () => {
  const fixture = new VaultFixture({ 'team/a.md': 'note', 'private/b.md': '[[a]]' });
  fixture.links = { 'private/b.md': { 'team/a.md': 1 } };
  const change = fixture.service().call(fixture.approvedClient, 'move', {
    path: 'team/a.md',
    to: 'team/new.md',
    version: versionOf('note'),
  });
  await assert.rejects(change, /outside the allowed folder/);
  assert.equal(fixture.writeCount, 0);
});

test('a failed trash request leaves the note intact and creates no undo entry', async () => {
  const path = 'team/Keep.md';
  const fixture = new VaultFixture({ [path]: 'keep' });
  fixture.app.fileManager.trashFile = async () => false;
  const service = fixture.service();
  const result = service.call(fixture.approvedClient, 'delete', {
    path,
    version: versionOf('keep'),
  });
  await assert.rejects(result, /did not move/);
  assert.equal(fixture.contents.get(path), 'keep');
  await assert.rejects(
    service.call(fixture.approvedClient, 'undo', {}),
    /Nothing to undo/,
  );
});

test('approved trash and undo restore the same content', async () => {
  const path = 'team/Restore.md';
  const fixture = new VaultFixture({ [path]: 'restore' });
  const service = fixture.service();
  await service.call(fixture.approvedClient, 'delete', {
    path,
    version: versionOf('restore'),
  });
  assert.equal(fixture.contents.has(path), false);
  await service.call(fixture.approvedClient, 'undo', {});
  assert.equal(fixture.contents.get(path), 'restore');
});

test('listing tags ignores non-text frontmatter entries and limits unique results', async () => {
  const fixture = new VaultFixture({ 'team/Tags.md': 'sample' });
  fixture.app.metadataCache.getFileCache = () => ({
    frontmatter: {
      tags: ['work', false, 'work', null, 'garden'],
      position: {
        start: { line: 0, col: 0, offset: 0 },
        end: { line: 0, col: 0, offset: 0 },
      },
    },
  });
  const tags = await fixture
    .service()
    .call(fixture.approvedClient, 'list', { kind: 'tags', limit: 2 });
  assert.deepEqual(tags, ['#garden', '#work']);
});

test('restricted search visits only the granted subtree and excludes attachments', async () => {
  const fixture = new VaultFixture({
    'team/sub/Plan.md': 'sample',
    'team/sub/data.bin': 'sample',
    'private/Other.md': 'sample',
  });
  fixture.app.vault.getRoot = () => assert.fail('Parent vault must not be visited');
  const service = fixture.service();
  const client = fixture.approvedClient;
  assert.deepEqual(await service.call(client, 'list', { kind: 'folders' }), ['team/sub']);
  assert.deepEqual(await service.call(client, 'list', { folder: 'team/sub' }), [
    'team/sub/Plan.md',
  ]);
  const hits = await service.call(client, 'search', { query: 'sample' });
  assert.deepEqual(hits, [{ path: 'team/sub/Plan.md', excerpt: 'sample', tags: [] }]);
  await assert.rejects(
    service.call(client, 'list', { folder: 'team/missing' }),
    /unavailable/,
  );
});

test('whole-vault listing includes root notes and descendants', async () => {
  const fixture = new VaultFixture({ 'A.md': 'first', 'folder/B.md': 'second' });
  const client = { ...fixture.approvedClient, folder: '' };
  const paths = await fixture.service().call(client, 'list', {});
  assert.deepEqual(paths, ['A.md', 'folder/B.md']);
});
