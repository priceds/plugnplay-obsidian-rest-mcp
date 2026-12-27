import type { TFile } from 'obsidian';
import type { VaultAccess } from './access';
import { noteLimit, type Input } from './schemas';

function normalizeTag(tag: string) {
  if (tag.startsWith('#')) {
    return tag;
  }
  return '#' + tag;
}

function noteTags(access: VaultAccess, file: TFile) {
  const cache = access.app.metadataCache.getFileCache(file);
  const tags = new Set<string>();
  for (const item of cache?.tags ?? []) {
    tags.add(item.tag);
  }
  const property = cache?.frontmatter?.tags;
  const values = Array.isArray(property) ? property : [property];
  for (const tag of values) {
    if (typeof tag === 'string') {
      tags.add(normalizeTag(tag));
    }
  }
  return [...tags];
}

function* visibleFiles(access: VaultAccess, folder?: string, foldersOnly = false) {
  if (folder) {
    access.requirePath(folder);
  }
  const vault = access.app.vault;
  const entries = foldersOnly ? vault.getAllFolders(false) : vault.getMarkdownFiles();
  for (const entry of entries) {
    if (folder && !entry.path.startsWith(folder + '/')) {
      continue;
    }
    if (access.allows(entry.path)) {
      yield entry;
    }
  }
}

export function list(access: VaultAccess, args: Input<'list'>) {
  const results = new Set<string>();
  const limit = args.limit ?? 100;
  for (const entry of visibleFiles(access, args.folder, args.kind === 'folders')) {
    if (args.kind === 'tags') {
      for (const tag of noteTags(access, entry as TFile)) {
        results.add(tag);
      }
    } else {
      results.add(entry.path);
    }
    if (results.size >= limit) {
      break;
    }
  }
  return [...results].sort().slice(0, limit);
}

export async function search(access: VaultAccess, args: Input<'search'>) {
  const query = args.query.toLowerCase();
  const requiredTags = (args.tags ?? []).map(normalizeTag);
  const matches = [];
  for (const entry of visibleFiles(access, args.folder)) {
    const file = entry as TFile;
    const content = await access.app.vault.cachedRead(file);
    if (content.length > noteLimit) {
      continue;
    }
    const position = content.toLowerCase().indexOf(query);
    if (position < 0 && !file.basename.toLowerCase().includes(query)) {
      continue;
    }
    const tags = noteTags(access, file);
    if (!requiredTags.every((tag) => tags.includes(tag))) {
      continue;
    }
    const start = Math.max(0, position);
    const excerpt = content.slice(start, start + 500);
    matches.push({ path: file.path, excerpt, tags });
    if (matches.length >= (args.limit ?? 20)) {
      break;
    }
  }
  return matches;
}

export function links(access: VaultAccess, path: string) {
  access.file(path);
  const graph = access.app.metadataCache.resolvedLinks;
  const incoming = [];
  const outgoing = [];
  for (const target of Object.keys(graph[path] ?? {})) {
    if (access.allows(target)) {
      outgoing.push(target);
    }
  }
  for (const [source, targets] of Object.entries(graph)) {
    if (targets[path] && access.allows(source)) {
      incoming.push(source);
    }
  }
  return { path, incoming, outgoing };
}
