import { lstatSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';

const reservedDevice = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(\.|$)/i;
const invalidCharacters = /[<>:"\\|?*]/;

function validSegment(name: string, configDir: string) {
  for (const character of name) {
    if (character.charCodeAt(0) < 32) {
      return false;
    }
  }
  if (!name || name.startsWith('.') || name.endsWith('.') || name.endsWith(' ')) {
    return false;
  }
  if (name.toLowerCase() === configDir.toLowerCase()) {
    return false;
  }
  return !reservedDevice.test(name) && !invalidCharacters.test(name);
}

function checkEntry(path: string, allowMissing: boolean) {
  try {
    const info = lstatSync(path);
    if (info.isSymbolicLink() || (info.isFile() && info.nlink !== 1)) {
      return false;
    }
    return realpathSync.native(path) === resolve(path);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return allowMissing && code === 'ENOENT';
  }
}

// Only a new note may be missing. Inspect each existing parent for junctions.
export function safePath(root: string, relative: string, configDir: string) {
  let current: string;
  try {
    current = realpathSync.native(root);
  } catch {
    return false;
  }
  const parts = relative.split('/');
  for (const [index, name] of parts.entries()) {
    if (!validSegment(name, configDir)) {
      return false;
    }
    current = join(current, name);
    const last = index === parts.length - 1;
    if (!checkEntry(current, last)) {
      return false;
    }
  }
  return true;
}
