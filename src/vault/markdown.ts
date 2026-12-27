import { createHash } from 'node:crypto';

export function versionOf(content: string) {
  return createHash('sha256').update(content).digest('hex');
}

export function section(content: string, title: string) {
  const lines = content.split(/\r?\n/);
  const target = title
    .replace(/^#+\s*/, '')
    .trim()
    .toLowerCase();
  let start = -1;
  let level = 0;
  for (const [index, line] of lines.entries()) {
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (!heading) {
      continue;
    }
    const depth = heading[1].length;
    if (start >= 0 && depth <= level) {
      return lines.slice(start, index).join('\n');
    }
    if (start < 0 && heading[2].trim().toLowerCase() === target) {
      start = index;
      level = depth;
    }
  }
  if (start < 0) {
    throw new Error('Heading not found');
  }
  return lines.slice(start).join('\n');
}

export function outline(path: string, content: string) {
  const headings = [];
  const blocks = [];
  const frontmatterKeys = [];
  for (const match of content.matchAll(/^(#{1,6})[ \t]+(.+)$/gm)) {
    headings.push({ level: match[1].length, text: match[2] });
  }
  for (const match of content.matchAll(/(?:^|\s)\^([\w-]+)\s*$/gm)) {
    blocks.push(match[1]);
  }
  const metadata = content.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (metadata) {
    for (const match of metadata[1].matchAll(/^([\w.-]+):/gm)) {
      frontmatterKeys.push(match[1]);
    }
  }
  return { path, headings, blocks, frontmatterKeys };
}

export function needsReview(content: string) {
  const templateOrScript = /<%|\b(?:dataviewjs|templater)\b/i;
  const html = /<[^>]+>/;
  const embeddedContent = /!\[/;
  return (
    templateOrScript.test(content) || html.test(content) || embeddedContent.test(content)
  );
}
