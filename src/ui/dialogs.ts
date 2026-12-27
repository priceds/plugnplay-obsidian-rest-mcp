import { App, Modal, Setting } from 'obsidian';

export class ApprovalDialog extends Modal {
  private accepted = false;
  private timer?: ReturnType<typeof setTimeout>;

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
      button.setWarning();
      button.onClick(() => this.allow());
    });
    this.timer = setTimeout(() => this.close(), 90000);
  }

  private allow() {
    this.accepted = true;
    this.close();
  }

  onClose() {
    clearTimeout(this.timer);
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
