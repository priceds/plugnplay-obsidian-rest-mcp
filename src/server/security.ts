import type { IncomingMessage } from 'node:http';
import { URL } from 'node:url';
import type { Api, Client } from '../types.js';

// New operations require write permission unless explicitly classified here.
export const READ_TOOLS: ReadonlySet<string> = new Set([
  'search',
  'read',
  'outline',
  'list',
  'links',
  'active',
]);

export function requestPort(serverPort: number, addressPort: number | undefined): number {
  return addressPort ?? serverPort;
}

export function isLoopbackHost(hostHeader: string | undefined, port: number): boolean {
  if (!hostHeader) {
    return false;
  }

  return (
    hostHeader === `localhost:${port}` ||
    hostHeader === `127.0.0.1:${port}` ||
    hostHeader === `[::1]:${port}`
  );
}

export function isAllowedOrigin(origin: string | undefined, port: number): boolean {
  if (origin === undefined) {
    return true;
  }

  try {
    const parsed = new URL(origin);
    return (
      parsed.protocol === 'http:' &&
      isLoopbackHost(parsed.host, port) &&
      parsed.pathname === '/' &&
      parsed.search === '' &&
      parsed.hash === ''
    );
  } catch {
    return false;
  }
}

export function hasAllowedHostAndOrigin(request: IncomingMessage, port: number): boolean {
  return (
    isLoopbackHost(request.headers.host, port) &&
    isAllowedOrigin(request.headers.origin, port)
  );
}

export function bearerToken(request: IncomingMessage): string | undefined {
  const authorization = request.headers.authorization;
  if (!authorization) {
    return undefined;
  }

  const match = /^Bearer ([A-Za-z0-9._~-]{16,512})$/.exec(authorization);
  return match?.[1];
}

export function authenticatedClient(
  request: IncomingMessage,
  api: Api,
): Client | undefined {
  const token = bearerToken(request);
  return token ? api.authenticate(token) : undefined;
}
