import type { App } from 'obsidian';
import type { Client } from '../types';
import { VaultAccess, type PathCheck } from './access';
import { Changes, type Change, type Approve } from './changes';
import { outline, section, versionOf } from './markdown';
import { list, links, search } from './queries';
import { inputs } from './schemas';
export { tools } from './schemas';

type Arguments = Record<string, unknown>;

export class VaultService {
  private histories = new Map<string, Change[]>();
  private pending = Promise.resolve();

  constructor(
    private app: App,
    private approve: Approve,
    private checkDisk: PathCheck,
  ) {}

  async call(client: Client, name: string, args: Arguments) {
    const access = new VaultAccess(this.app, client, this.checkDisk);
    switch (name) {
      case 'list':
        return list(access, inputs.list.parse(args));
      case 'search':
        return search(access, inputs.search.parse(args));
      case 'links':
        return links(access, inputs.links.parse(args).path);
      case 'outline': {
        const { path } = inputs.outline.parse(args);
        return outline(path, await access.read(path));
      }
      case 'active': {
        const file = this.app.workspace.getActiveFile();
        if (!file) {
          throw new Error('No active note');
        }
        return this.read(access, { path: file.path });
      }
      case 'read':
        return this.read(access, args);
      default:
        return this.queueChange(access, name, args);
    }
  }

  private async read(access: VaultAccess, args: Arguments) {
    const request = inputs.read.parse(args);
    const full = await access.read(request.path);
    const content = request.section ? section(full, request.section) : full;
    return { path: request.path, content, version: versionOf(full) };
  }

  // Moves affect two paths. A single queue also preserves undo order across files.
  private queueChange(access: VaultAccess, name: string, args: Arguments) {
    const run = () => this.change(access, name, args);
    const result = this.pending.then(run);
    this.pending = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private async change(access: VaultAccess, name: string, args: Arguments) {
    access.requireWrite();
    const id = access.client.id;
    const history = this.histories.get(id) ?? [];
    this.histories.set(id, history);
    const changes = new Changes(access, this.approve, history);
    switch (name) {
      case 'create':
        return changes.create(inputs.create.parse(args));
      case 'edit':
        return changes.edit(inputs.edit.parse(args));
      case 'move':
        return changes.move(inputs.move.parse(args));
      case 'delete':
        return changes.remove(inputs.delete.parse(args));
      case 'undo':
        inputs.undo.parse(args);
        return changes.undo();
      case 'open': {
        const file = access.file(inputs.outline.parse(args).path);
        await this.app.workspace.getLeaf(false).openFile(file);
        return { opened: file.path };
      }
      case 'command':
        inputs.command.parse(args);
        throw new Error('No commands are allowlisted in this test build');
      default:
        throw new Error('Unknown tool');
    }
  }
}
