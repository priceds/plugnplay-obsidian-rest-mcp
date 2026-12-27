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
  const property: unknown = cache?.frontmatter?.tags;
  const values: unknown[] = Array.isArray(property) ? property : [property];
  for (const tag of values) {
    if (typeof tag === 'string') {
      tags.add(normalizeTag(tag));
    }
  }
  return [...tags];
}

function* visibleFiles<T extends { path: string }>(
  access: VaultAccess,
  entries: T[],
  folder?: string,
) {
  if (folder) {
    access.requirePath(folder);
  }
  for (const entry of entries) {
    if (folder && !entry.path.startsWith(folder + '/')) {
      continue;
    }
    if (access.allows(entry.path)) {
      yield entry;
    }
  }
}

function* listValues(access: VaultAccess, args: Input<'list'>) {
  const vault = access.app.vault;
  if (args.kind === 'folders') {
    const folders = visibleFiles(access, vault.getAllFolders(false), args.folder);
    for (const folder of folders) {
      yield folder.path;
    }
    return;
  }
  for (const entry of visibleFiles(access, vault.getMarkdownFiles(), args.folder)) {
    if (args.kind === 'tags') {
      yield* noteTags(access, entry);
    } else {
      yield entry.path;
    }
  }
}

export function list(access: VaultAccess, args: Input<'list'>) {
  const results = new Set<string>();
  const limit = args.limit ?? 100;
  for (const value of listValues(access, args)) {
    results.add(value);
    if (results.size >= limit) {
      break;
    }
  }
  return [...results].sort();
}

export async function search(access: VaultAccess, args: Input<'search'>) {
  const query = args.query.toLowerCase();
  const requiredTags = (args.tags ?? []).map(normalizeTag);
  const matches = [];
  const notes = access.app.vault.getMarkdownFiles();
  for (const file of visibleFiles(access, notes, args.folder)) {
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
