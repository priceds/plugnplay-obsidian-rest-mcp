import { App, Modal, Setting, requireApiVersion } from 'obsidian';

export class ScriptTokenDialog extends Modal {
  private timer?: number;

  constructor(
    app: App,
    private token: string,
  ) {
    super(app);
  }

  onOpen() {
    this.setTitle('New script token');
    this.contentEl.createEl('p', {
      text: 'Copy the selected token with Ctrl+C or Cmd+C. It disappears in 60 seconds. Keep it private.',
    });
    const field = this.contentEl.createEl('input', {
      cls: 'pnp-token',
      attr: { 'aria-label': 'Script token', autocomplete: 'off', spellcheck: 'false' },
    });
    field.readOnly = true;
    field.value = this.token;
    field.focus();
    field.select();
    this.timer = this.contentEl.win.setTimeout(() => this.close(), 60000);
  }

  onClose() {
    this.contentEl.win.clearTimeout(this.timer);
    this.token = '';
    this.contentEl.empty();
  }
}

export class ApprovalDialog extends Modal {
  private accepted = false;
  private timer?: number;

  constructor(
    app: App,
    private title: string,
    private details: string,
    private finish: (allowed: boolean) => void,
  ) {
    super(app);
  }

  onOpen() {
    this.setTitle(this.title);
    this.contentEl.createEl('pre', { cls: 'pnp-details', text: this.details });
    const actions = new Setting(this.contentEl);
    actions.addButton((button) => {
      button.setButtonText('Deny');
      button.onClick(() => this.close());
    });
    actions.addButton((button) => {
      button.setButtonText('Allow');
      if (requireApiVersion('1.13.0')) {
        button.setDestructive();
      }
      button.onClick(() => this.allow());
    });
    this.timer = this.contentEl.win.setTimeout(() => this.close(), 90000);
  }

  private allow() {
    this.accepted = true;
    this.close();
  }

  onClose() {
    this.contentEl.win.clearTimeout(this.timer);
    this.finish(this.accepted);
  }
}

export function showConnections(app: App, online: boolean) {
  const dialog = new Modal(app);
  dialog.setTitle('Connect to ' + app.vault.getName());
  const status = online ? 'Listening on 127.0.0.1:27491' : 'Local server offline';
  dialog.contentEl.createEl('p', { text: status });
  dialog.contentEl.createEl('p', {
    text: 'Start your configured desktop connection and approve its request in Obsidian. Only approve a request you just started.',
  });
  dialog.contentEl.createEl('p', {
    text: 'Connections start with read access to this vault. In PlugNPlay settings you can narrow the folder, enable changes, generate a script key or revoke access.',
  });
  dialog.open();
}
