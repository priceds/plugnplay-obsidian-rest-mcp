import type { App, TFile } from 'obsidian';
import type { Client } from '../types';
import { noteLimit } from './schemas';

export type PathCheck = (path: string) => boolean;

function validatePath(path: string) {
  const parts = path.split('/');
  for (const part of parts) {
    if (!part || part.startsWith('.') || /[:\\\0]/.test(part)) {
      throw new Error('Expected a relative vault path without hidden folders');
    }
  }
}

export class VaultAccess {
  constructor(
    readonly app: App,
    readonly client: Client,
    private checkDisk: PathCheck,
  ) {}

  allows(path: string) {
    const folder = this.client.folder;
    if (folder && path !== folder && !path.startsWith(folder + '/')) {
      return false;
    }
    return this.checkDisk(path);
  }

  requirePath(path: string) {
    validatePath(path);
    if (!this.allows(path)) {
      throw new Error("Path is outside this client's allowed folder");
    }
  }

  requireWrite() {
    if (!this.client.write) {
      throw new Error('This connection is read-only');
    }
  }

  file(path: string) {
    this.requirePath(path);
    const file = this.app.vault.getAbstractFileByPath(path);
    if (
      !file ||
      !('extension' in file) ||
      typeof file.extension !== 'string' ||
      file.extension.toLowerCase() !== 'md' ||
      file.path !== path
    ) {
      throw new Error('Markdown note not found');
    }
    return file as TFile;
  }

  destination(path: string) {
    this.requireWrite();
    this.requirePath(path);
    if (!path.toLowerCase().endsWith('.md')) {
      throw new Error('Only Markdown notes are supported');
    }
    if (this.app.vault.getAbstractFileByPath(path)) {
      throw new Error('Destination already exists');
    }
  }

  async read(path: string) {
    const file = this.file(path);
    const content = await this.app.vault.read(file);
    if (content.length > noteLimit) {
      throw new Error('Note exceeds size limit');
    }
    return content;
  }
}
