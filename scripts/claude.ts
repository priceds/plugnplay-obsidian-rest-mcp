import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { zipSync, strToU8 } from 'fflate';

const plugin = JSON.parse(readFileSync('manifest.json', 'utf8'));
const manifest = {
  manifest_version: '0.3',
  name: plugin.id,
  display_name: 'PlugNPlay for Obsidian',
  description:
    'Connect Claude Desktop to the running PlugNPlay plugin. Approve read access in Obsidian.',
  author: { name: plugin.author },
  version: plugin.version,
  server: {
    type: 'node',
    entry_point: 'server/bridge.cjs',
    mcp_config: {
      command: 'node',
      args: ['${__dirname}/server/bridge.cjs', 'Claude'],
    },
  },
};

// Include only the adapter and manifest. Never package the vault or user settings.
const files = {
  'manifest.json': strToU8(JSON.stringify(manifest, null, 2)),
  'server/bridge.cjs': readFileSync('bridge.cjs'),
};
mkdirSync('dist', { recursive: true });
writeFileSync(
  'dist/plugnplay-claude.mcpb',
  zipSync(files, { mtime: new Date(2020, 0, 1) }),
);
