import { z } from 'zod';
import type { Tool } from '../types';

export const noteLimit = 100_000;
const path = z.string().min(1).max(1024);
const content = z.string().max(noteLimit);
const version = z.string().length(64).describe('Version returned when reading the note');
const folder = path.optional();
const limit = z.number().int().min(1).max(100).optional();
const note = z.strictObject({ path });
const empty = z.strictObject({});

export const inputs = {
  search: z.strictObject({
    query: z.string().max(2000),
    folder,
    limit,
    tags: z.array(z.string().max(128)).max(30).optional(),
  }),
  read: z.strictObject({ path, section: z.string().max(512).optional() }),
  outline: note,
  list: z.strictObject({
    folder,
    limit,
    kind: z.enum(['files', 'folders', 'tags']).optional(),
  }),
  links: note,
  create: z.strictObject({ path, content }),
  edit: z.strictObject({
    path,
    version,
    operation: z.enum(['append', 'replace']),
    content,
  }),
  move: z.strictObject({ path, to: path, version }),
  delete: z.strictObject({ path, version }),
  undo: empty,
  command: z.strictObject({ id: z.string().min(1).max(256) }),
};

export type Input<Name extends keyof typeof inputs> = z.infer<(typeof inputs)[Name]>;

const descriptions: Record<keyof typeof inputs, string> = {
  search: 'Find text in accessible notes and optionally filter by tags.',
  read: 'Read a note or heading section and get the whole-note version.',
  outline: 'List headings, block identifiers and frontmatter keys.',
  list: 'List accessible files, folders or tags.',
  links: 'List accessible incoming and outgoing links.',
  create: 'Create a Markdown note without overwriting an existing file.',
  edit: 'Append to or replace a note using its latest version.',
  move: 'Rename a note using Obsidian link updates.',
  delete: 'Request approval to send a note to trash.',
  undo: 'Reverse the last unchanged operation for this connection.',
  command: 'Reserved for future use. Commands are disabled in this build.',
};

function describeTool(name: keyof typeof inputs): Tool {
  const inputSchema = z.toJSONSchema(inputs[name]);
  return { name, description: descriptions[name], inputSchema };
}

const names = Object.keys(inputs) as (keyof typeof inputs)[];
export const tools = names.map(describeTool);
