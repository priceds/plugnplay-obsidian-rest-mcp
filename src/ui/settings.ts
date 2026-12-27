import { App, Notice, PluginSettingTab, Setting, TFolder } from 'obsidian';
import type PlugNPlay from '../main';
import type { Grant } from '../connections';

export class AccessPanel extends PluginSettingTab {
  constructor(
    app: App,
    private owner: PlugNPlay,
  ) {
    super(app, owner);
  }

  display() {
    const panel = this.containerEl;
    const connections = this.owner.connections;
    panel.empty();
    const online = this.owner.online;
    panel.createEl('p', {
      cls: online ? 'pnp-live' : 'pnp-state',
      text: online ? 'Listening on http://127.0.0.1:27491' : 'Server offline',
    });
    const scripts = new Setting(panel);
    scripts.setName('Script access');
    scripts.setDesc('Copy a new read-only bearer token. Keep it private.');
    scripts.addButton((button) => {
      button.setButtonText('Create and copy');
      button.onClick(() => this.copyToken());
    });
    for (const client of connections.clients) {
      this.showClient(client);
    }
    new Setting(panel).setName('Recent changes this session').setHeading();
    for (const line of connections.log) {
      panel.createDiv({ text: line });
    }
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

  private showClient(client: Grant) {
    const row = this.containerEl.createDiv({ cls: 'pnp-client' });
    const connections = this.owner.connections;
    const status = new Setting(row);
    status.setName(client.name + ' · ' + client.id.slice(0, 6));
    status.setDesc(
      connections.seen.has(client.id)
        ? 'Connected this session'
        : 'Waiting for first call',
    );
    status.addButton((button) => {
      button.setButtonText('Revoke');
      button.setWarning();
      button.onClick(async () => {
        await connections.revoke(client);
        this.display();
      });
    });
    this.showFolders(row, client);
    const changes = new Setting(row).setName('Allow changes');
    changes.addToggle((toggle) => {
      toggle.setValue(client.write);
      toggle.onChange(async (enabled) => {
        client.write = enabled;
        await connections.save();
        this.display();
      });
    });
    if (client.write) {
      changes.addButton((button) => {
        button.setButtonText('Undo last change');
        button.onClick(() => this.undo(client));
      });
    }
  }

  private showFolders(row: HTMLElement, client: Grant) {
    const folder = new Setting(row).setName('Allowed folder');
    const vault = this.app.vault;
    folder.addDropdown((menu) => {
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
      this.display();
      new Notice('Change undone');
    } catch {
      new Notice('Undo unavailable, denied or note changed');
    }
  }
}
