import type { VaultAccess } from './access';
import { needsReview, versionOf } from './markdown';
import { noteLimit, type Input } from './schemas';

export type Approve = (title: string, details: string) => Promise<boolean>;
export type Change =
  | { kind: 'create'; path: string; after: string }
  | { kind: 'edit'; path: string; before: string; after: string }
  | { kind: 'move'; from: string; to: string; version: string }
  | { kind: 'delete'; path: string; before: string };

export class Changes {
  constructor(
    private access: VaultAccess,
    private approve: Approve,
    private history: Change[],
  ) {}

  private async request(title: string, path: string, content: string) {
    const details = [this.access.client.name, path, content].join('\n\n');
    if (!(await this.approve(title, details))) {
      throw new Error('Change was not approved');
    }
  }

  private async current(path: string, version: string) {
    const content = await this.access.read(path);
    if (versionOf(content) !== version) {
      throw new Error('Note changed since it was read. Read it again.');
    }
    return content;
  }

  private remember(change: Change) {
    this.history.push(change);
    if (this.history.length > 20) {
      this.history.shift();
    }
  }

  async create({ path, content }: Input<'create'>) {
    this.access.destination(path);
    if (needsReview(content)) {
      await this.request('Review new note', path, content);
    }
    this.access.destination(path);
    await this.access.app.vault.create(path, content);
    this.remember({ kind: 'create', path, after: content });
    return { path, version: versionOf(content) };
  }

  private async replace(path: string, before: string, after: string) {
    if (after.length > noteLimit) {
      throw new Error('Result exceeds size limit');
    }
    if (needsReview(after)) {
      await this.request('Review updated note', path, after);
    }
    this.access.requireWrite();
    const file = this.access.file(path);

    // Obsidian runs this check and the replacement as a single operation.
    function replaceIfUnchanged(current: string) {
      if (current !== before) {
        throw new Error('Note changed since it was read. Read it again.');
      }
      return after;
    }
    await this.access.app.vault.process(file, replaceIfUnchanged);
  }

  async edit({ path, version, operation, content }: Input<'edit'>) {
    const before = await this.current(path, version);
    const after = operation === 'append' ? before + content : content;
    await this.replace(path, before, after);
    this.remember({ kind: 'edit', path, before, after });
    return { path, version: versionOf(after) };
  }

  private async rename(from: string, to: string, version: string) {
    await this.current(from, version);
    this.access.destination(to);
    // FileManager may also rewrite notes that link to the renamed file.
    const graph = this.access.app.metadataCache.resolvedLinks;
    for (const [source, targets] of Object.entries(graph)) {
      if (targets[from] && !this.access.allows(source)) {
        throw new Error('Rename could update links outside the allowed folder');
      }
    }
    const file = this.access.file(from);
    await this.access.app.fileManager.renameFile(file, to);
  }

  async move({ path, to, version }: Input<'move'>) {
    await this.rename(path, to, version);
    this.remember({ kind: 'move', from: path, to, version });
    return { path: to, version };
  }

  private async trash(path: string, content: string) {
    await this.request('Move note to trash?', path, content);
    await this.current(path, versionOf(content));
    this.access.requireWrite();
    const file = this.access.file(path);
    const removed = await this.access.app.fileManager.trashFile(file);
    if (!removed) {
      throw new Error('Obsidian did not move the note to trash');
    }
  }

  async remove({ path, version }: Input<'delete'>) {
    const before = await this.current(path, version);
    await this.trash(path, before);
    this.remember({ kind: 'delete', path, before });
    return { deleted: path };
  }

  async undo() {
    const change = this.history.at(-1);
    if (!change) {
      throw new Error('Nothing to undo');
    }
    if (change.kind === 'edit' || change.kind === 'create') {
      const current = await this.access.read(change.path);
      if (current !== change.after) {
        throw new Error('Note changed, undo is stale');
      }
    }
    switch (change.kind) {
      case 'create':
        await this.trash(change.path, change.after);
        break;
      case 'edit':
        await this.replace(change.path, change.after, change.before);
        break;
      case 'move':
        await this.rename(change.to, change.from, change.version);
        break;
      case 'delete':
        this.access.destination(change.path);
        await this.request('Restore deleted note?', change.path, change.before);
        this.access.destination(change.path);
        await this.access.app.vault.create(change.path, change.before);
        break;
    }
    this.history.pop();
    return { undone: change.kind };
  }
}
