import type { IncomingMessage, ServerResponse } from 'node:http';
import { URL } from 'node:url';
import type { Api, Client, Tool } from '../types.js';
import { methodNotAllowed, objectValue, readJsonBody, sendJson } from './http.js';
import { RateLimiter } from './rate-limit.js';

import { READ_TOOLS } from './security';
const REST_TO_TOOL: Record<string, string> = {
  '/vault': 'list',
  '/active': 'active',
  '/search': 'search',
  '/commands': 'command',
  '/tags': 'list',
  '/open': 'open',
};

export async function handleRest(
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  api: Api,
  client: Client,
  writeLimiter: RateLimiter,
): Promise<void> {
  const route = resolveRoute(url.pathname, api.tools);
  if (!route) {
    sendJson(response, 404, { error: 'Not found' });
    return;
  }

  if (request.method !== 'GET' && request.method !== 'POST') {
    methodNotAllowed(response, 'GET, POST');
    return;
  }

  const args =
    request.method === 'GET' ? queryArgs(url) : objectValue(await readJsonBody(request));
  if (!args) {
    sendJson(response, 400, { error: 'JSON body must be an object' });
    return;
  }

  applyRouteArguments(route, args);
  if (request.method === 'GET' && !READ_TOOLS.has(route.toolName)) {
    sendJson(response, 405, { error: 'GET is only available for read operations' });
    return;
  }

  if (!client.write && !READ_TOOLS.has(route.toolName)) {
    sendJson(response, 403, { error: 'Client is read-only' });
    return;
  }

  if (!READ_TOOLS.has(route.toolName) && !writeLimiter.allow(client.id)) {
    sendJson(response, 429, { error: 'Write rate limit exceeded' });
    return;
  }

  const result = await api.call(client, route.toolName, args);
  sendJson(response, 200, result);
}

interface Route {
  toolName: string;
  path?: string;
  alias?: string;
}

function resolveRoute(pathname: string, tools: Tool[]): Route | undefined {
  if (pathname.startsWith('/tools/')) {
    const toolName = decodeToolName(pathname.slice('/tools/'.length));
    if (!toolName || !tools.some((tool) => tool.name === toolName)) {
      return undefined;
    }
    return { toolName };
  }

  if (pathname === '/vault/') {
    return { toolName: 'list' };
  }
  if (pathname.startsWith('/vault/')) {
    const path = decodeVaultPath(pathname.slice('/vault/'.length));
    return path === undefined ? undefined : { toolName: 'read', path };
  }

  const toolName = REST_TO_TOOL[pathname];
  if (!toolName) {
    return undefined;
  }
  return { toolName, alias: pathname };
}

function decodeToolName(encodedName: string): string | undefined {
  try {
    const name = decodeURIComponent(encodedName);
    return name && !name.includes('/') ? name : undefined;
  } catch {
    return undefined;
  }
}

function decodeVaultPath(encodedPath: string): string | undefined {
  try {
    return decodeURIComponent(encodedPath);
  } catch {
    return undefined;
  }
}

function queryArgs(url: URL): Record<string, unknown> {
  const args: Record<string, unknown> = {};
  for (const [key, value] of url.searchParams) {
    const current = args[key];
    if (current === undefined) {
      args[key] = value;
    } else if (Array.isArray(current)) {
      current.push(value);
    } else {
      args[key] = [current, value];
    }
  }
  return args;
}

function applyRouteArguments(route: Route, args: Record<string, unknown>): void {
  if (route.path !== undefined) {
    args.path = route.path;
  }
  if (route.alias === '/open' && args.path === undefined) {
    args.path = args.file;
    delete args.file;
  }
  if (route.alias === '/active') {
    for (const key of Object.keys(args)) {
      delete args[key];
    }
  }
  if (route.alias === '/tags') {
    args.kind = 'tags';
  }
}
