import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const pluginId = 'plugnplay-rest-mcp';
const files = ['main.js', 'styles.css', 'THIRD-PARTY-NOTICES.txt', 'manifest.json'];

function requireFolder(path) {
  const info = lstatSync(path);
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw new Error('Expected a local directory without links: ' + path);
  }
}

function localFolder(parent, name) {
  const path = join(parent, name);
  if (!existsSync(path)) {
    mkdirSync(path);
  }
  requireFolder(path);
  return path;
}

function requireFile(path) {
  const info = lstatSync(path);
  if (!info.isFile() || info.nlink !== 1) {
    throw new Error('Expected a regular file without links: ' + path);
  }
}

function checkManifest(directory) {
  const file = join(directory, 'manifest.json');
  requireFile(file);
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  if (manifest.id !== pluginId) {
    throw new Error('Unexpected plugin ID. No files were replaced.');
  }
}

function copyVerified(source, destination) {
  const temp = destination + '.' + randomUUID() + '.tmp';
  try {
    copyFileSync(source, temp);
    if (!readFileSync(source).equals(readFileSync(temp))) {
      throw new Error('Copy verification failed: ' + source);
    }
    renameSync(temp, destination);
  } finally {
    if (existsSync(temp)) {
      unlinkSync(temp);
    }
  }
}

function install() {
  const [vault, option, ...extra] = process.argv.slice(2);
  if (!vault || extra.length || (option !== undefined && option !== '--update')) {
    throw new Error('Usage: node scripts/install.mjs "<existing vault>" [--update]');
  }
  const config = join(realpathSync(resolve(vault)), '.obsidian');
  requireFolder(config);
  checkManifest(root);
  for (const name of files) {
    requireFile(join(root, name));
  }
  const plugins = localFolder(config, 'plugins');
  const destination = join(plugins, pluginId);
  if (existsSync(destination)) {
    requireFolder(destination);
    if (option !== '--update') {
      throw new Error(
        'Plugin folder already exists. Use --update to replace plugin files.',
      );
    }
    checkManifest(destination);
  }
  localFolder(plugins, pluginId);
  for (const name of files) {
    const target = join(destination, name);
    if (existsSync(target)) {
      requireFile(target);
    }
  }
  for (const name of files) {
    copyVerified(join(root, name), join(destination, name));
  }
  console.log('Installed and verified:', destination);
  console.log('Enable PlugNPlay REST API and MCP in Obsidian Community plugins.');
}

try {
  install();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
