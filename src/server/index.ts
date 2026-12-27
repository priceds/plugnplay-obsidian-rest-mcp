import http, { type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { URL } from 'node:url';
import type { Api } from '../types.js';
import { sendCaughtError, sendJson } from './http.js';
import { handleMcp } from './mcp.js';
import { handlePair } from './pair.js';
import { RateLimiter } from './rate-limit.js';
import { handleRest } from './rest.js';
import { authenticatedClient, hasAllowedHostAndOrigin, requestPort } from './security.js';

const MAX_REQUESTS_PER_WINDOW = 120;
const MAX_WRITES_PER_WINDOW = 20;

interface ServerContext {
  api: Api;
  configuredPort: number;
  requestLimiter: RateLimiter;
  writeLimiter: RateLimiter;
  server?: Server;
}

export function startServer(api: Api, port = 27491): Server {
  const context: ServerContext = {
    api,
    configuredPort: port,
    requestLimiter: new RateLimiter(MAX_REQUESTS_PER_WINDOW),
    writeLimiter: new RateLimiter(MAX_WRITES_PER_WINDOW),
  };
  const server = http.createServer(createRequestHandler(context));
  context.server = server;
  server.listen(port, '127.0.0.1');
  return server;
}

function createRequestHandler(context: ServerContext) {
  return (request: IncomingMessage, response: ServerResponse): void => {
    void handleRequest(request, response, context).catch(
      handleRequestError.bind(null, response),
    );
  };
}

function handleRequestError(response: ServerResponse, error: unknown): void {
  sendCaughtError(response, error);
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  context: ServerContext,
): Promise<void> {
  const port = currentPort(context);
  const url = new URL(request.url ?? '/', `http://127.0.0.1:${port}`);
  if (!hasAllowedHostAndOrigin(request, port)) {
    sendJson(response, 403, { error: 'Forbidden host or origin' });
    return;
  }

  const remoteAddress = request.socket.remoteAddress ?? 'unknown';
  if (!context.requestLimiter.allow(remoteAddress)) {
    sendJson(response, 429, { error: 'Rate limit exceeded' });
    return;
  }

  if (url.pathname === '/pair') {
    await handlePair(request, response, context.api);
    return;
  }

  const client = authenticatedClient(request, context.api);
  if (!client) {
    sendJson(response, 401, { error: 'Unauthorized' });
    return;
  }

  if (url.pathname === '/mcp') {
    await handleMcp(request, response, context.api, client, context.writeLimiter);
    return;
  }

  await handleRest(request, response, url, context.api, client, context.writeLimiter);
}

function currentPort(context: ServerContext): number {
  const address = context.server?.address();
  const addressPort = address && typeof address === 'object' ? address.port : undefined;
  return requestPort(context.configuredPort, addressPort);
}
