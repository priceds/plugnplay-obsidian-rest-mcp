import { App, Notice, PluginSettingTab, Setting, requireApiVersion } from 'obsidian';
import type PlugNPlay from '../main';
import type { Grant } from '../connections';
import { ScriptTokenDialog } from './dialogs';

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
        desc: 'Show a new read-only bearer token once. Copy it manually.',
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
      button.setButtonText('Create token');
      button.onClick(() => this.showToken());
    });
  }

  private async showToken() {
    try {
      const token = await this.owner.pair('Script');
      new ScriptTokenDialog(this.app, token).open();
    } catch {
      new Notice('Token creation cancelled or unavailable.');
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
        desc: 'Enter an existing folder path or / for the entire vault. Select Apply to save.',
        render: (row) => this.folderControls(row, client),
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

  private folderControls(row: Setting, client: Grant) {
    let path = client.folder || '/';
    row.addText((input) => {
      input.setValue(path);
      input.onChange((value) => {
        path = value;
      });
    });
    row.addButton((button) => {
      button.setButtonText('Apply');
      button.onClick(() => this.saveFolder(client, path));
    });
  }

  private async saveFolder(client: Grant, path: string) {
    const folder = this.app.vault.getFolderByPath(path);
    if (path !== '/' && (!path || !folder || folder.path !== path)) {
      new Notice('Enter an existing vault folder path.');
      return;
    }
    client.folder = path === '/' ? '' : path;
    await this.owner.connections.save();
    this.refreshConnections();
    new Notice('Folder permission saved.');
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
