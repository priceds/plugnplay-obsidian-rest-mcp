import { Notice, Plugin, type FileSystemAdapter } from 'obsidian';
import { Connections, loadGrants, type Grant } from './connections';
import { safePath } from './paths';
import { startServer } from './server';
import type { Client } from './types';
import { ApprovalDialog, showConnections } from './ui/dialogs';
import { AccessPanel } from './ui/settings';
import { VaultService, tools } from './vault';

export default class PlugNPlay extends Plugin {
  connections!: Connections;
  online = false;
  private active = false;
  private pending?: ApprovalDialog;
  private service!: VaultService;
  private panel!: AccessPanel;

  async onload() {
    const saved: unknown = await this.loadData();
    const clients = loadGrants(saved);
    this.active = true;
    this.connections = new Connections(clients, this.persist.bind(this));
    this.panel = new AccessPanel(this.app, this);
    this.addSettingTab(this.panel);
    this.addCommand({
      id: 'show-access',
      name: 'Show connections',
      callback: () => showConnections(this.app, this.online),
    });
    this.app.workspace.onLayoutReady(() => this.start(!saved));
  }

  private persist(clients: Grant[]) {
    return this.saveData({ clients });
  }

  private start(firstRun: boolean) {
    if (!this.active) {
      return;
    }
    const vault = this.app.vault;
    const root = (vault.adapter as FileSystemAdapter).getBasePath();
    const checkPath = (path: string) => safePath(root, path, vault.configDir);
    this.service = new VaultService(this.app, this.ask.bind(this), checkPath);
    const server = startServer({
      tools,
      pair: this.pair.bind(this),
      authenticate: this.connections.authenticate.bind(this.connections),
      call: this.execute.bind(this),
    });
    server.on('error', this.showServerError.bind(this));
    server.on('listening', () => {
      this.online = true;
      this.panel.refreshConnections();
      if (firstRun) {
        showConnections(this.app, true);
      }
    });
    this.register(() => {
      server.close();
      server.closeAllConnections?.();
    });
  }

  private showServerError() {
    this.online = false;
    this.panel.refreshConnections();
    new Notice('PlugNPlay could not start. Check whether another vault uses port 27491.');
  }

  onunload() {
    this.active = false;
    this.pending?.close();
    for (const client of this.connections.clients) {
      client.write = false;
    }
  }

  private ask(title: string, details: string): Promise<boolean> {
    if (this.pending || !this.active) {
      return Promise.resolve(false);
    }
    return new Promise((resolve) => {
      const finish = (allowed: boolean) => {
        this.pending = undefined;
        resolve(allowed && this.active);
      };
      this.pending = new ApprovalDialog(this.app, title, details, finish);
      this.pending.open();
    });
  }

  async pair(name: string) {
    const vault = this.app.vault.getName();
    const token = await this.connections.pair(name, vault, this.ask.bind(this));
    this.panel.refreshConnections();
    return token;
  }

  private requireConnection(client: Client) {
    if (!this.active || !this.connections.clients.includes(client as Grant)) {
      throw new Error('Connection revoked');
    }
  }

  async execute(client: Client, name: string, args: Record<string, unknown>) {
    this.requireConnection(client);
    const folder = client.folder;
    const result = await this.service.call(client, name, args);
    this.requireConnection(client);
    if (client.folder !== folder) {
      throw new Error('Folder permission changed during the request');
    }
    this.connections.record(client, name, args.path);
    return result;
  }
}
