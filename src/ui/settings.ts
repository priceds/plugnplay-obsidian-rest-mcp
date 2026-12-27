import {
  App,
  Notice,
  PluginSettingTab,
  Setting,
  TFolder,
  requireApiVersion,
} from 'obsidian';
import type PlugNPlay from '../main';
import type { Grant } from '../connections';

interface Row {
  name: string;
  desc?: string;
  render: (setting: Setting) => void;
}

export class AccessPanel extends PluginSettingTab {
  constructor(
    app: App,
    private owner: PlugNPlay,
  ) {
    super(app, owner);
  }

  getSettingDefinitions(): Row[] {
    const connections = this.owner.connections;
    const rows: Row[] = [
      {
        name: 'Local server',
        desc: this.owner.online
          ? 'Listening on http://127.0.0.1:27491'
          : 'Server offline',
        render: (row) => {
          row.settingEl.addClass(this.owner.online ? 'pnp-live' : 'pnp-state');
        },
      },
      {
        name: 'Script access',
        desc: 'Copy a new read-only bearer token. Keep it private.',
        render: this.scriptButton.bind(this),
      },
    ];

    for (const client of connections.clients) {
      rows.push(...this.clientRows(client));
    }

    rows.push({
      name: 'Recent changes this session',
      desc: connections.log.join('\n') || 'No changes yet.',
      render: (row) => {
        row.descEl.addClass('pnp-history');
      },
    });
    return rows;
  }

  refreshConnections() {
    if (requireApiVersion('1.13.0')) {
      this.update();
    } else if (this.containerEl.isConnected) {
      this.renderLegacy();
    }
  }

  // Obsidian 1.8–1.12 calls this fallback instead of reading definitions.
  display() {
    this.renderLegacy();
  }

  private renderLegacy() {
    this.containerEl.empty();
    for (const definition of this.getSettingDefinitions()) {
      const row = new Setting(this.containerEl);
      row.setName(definition.name);
      if (definition.desc) {
        row.setDesc(definition.desc);
      }
      definition.render(row);
    }
  }

  private scriptButton(row: Setting) {
    row.addButton((button) => {
      button.setButtonText('Create and copy');
      button.onClick(() => this.copyToken());
    });
  }

  private async copyToken() {
    try {
      const token = await this.owner.pair('Script');
      await navigator.clipboard.writeText(token);
      new Notice('Token copied. Clear the clipboard after use.');
    } catch {
      new Notice('Token creation or copy failed. Check connections before retrying.');
    }
  }

  private clientRows(client: Grant): Row[] {
    const label = client.name + ' · ' + client.id.slice(0, 6);
    const connected = this.owner.connections.seen.has(client.id);
    return [
      {
        name: label,
        desc: connected ? 'Connected this session' : 'Waiting for first call',
        render: (row) => this.revokeButton(row, client),
      },
      {
        name: 'Allowed folder for ' + label,
        render: (row) => this.folderMenu(row, client),
      },
      {
        name: 'Allow changes for ' + label,
        render: (row) => this.writeControls(row, client),
      },
    ];
  }

  private revokeButton(row: Setting, client: Grant) {
    row.settingEl.addClass('pnp-client');
    row.addButton((button) => {
      button.setButtonText('Revoke');
      if (requireApiVersion('1.13.0')) {
        button.setDestructive();
      }
      button.onClick(async () => {
        await this.owner.connections.revoke(client);
        this.refreshConnections();
      });
    });
  }

  private writeControls(row: Setting, client: Grant) {
    row.addToggle((toggle) => {
      toggle.setValue(client.write);
      toggle.onChange(async (enabled) => {
        client.write = enabled;
        await this.owner.connections.save();
        this.refreshConnections();
      });
    });
    if (client.write) {
      row.addButton((button) => {
        button.setButtonText('Undo last change');
        button.onClick(() => this.undo(client));
      });
    }
  }

  private folderMenu(row: Setting, client: Grant) {
    const vault = this.app.vault;
    row.addDropdown((menu) => {
      menu.addOption('', 'Entire vault');
      for (const entry of vault.getAllLoadedFiles()) {
        if (entry instanceof TFolder && !entry.isRoot()) {
          menu.addOption(entry.path, entry.path);
        }
      }
      if (client.folder && !vault.getFolderByPath(client.folder)) {
        menu.addOption(client.folder, 'Missing folder (blocked)');
      }
      menu.setValue(client.folder);
      menu.onChange(async (value) => {
        client.folder = value;
        await this.owner.connections.save();
      });
    });
  }

  private async undo(client: Grant) {
    try {
      await this.owner.execute(client, 'undo', {});
      this.refreshConnections();
      new Notice('Change undone');
    } catch {
      new Notice('Undo unavailable, denied or note changed');
    }
  }
}
