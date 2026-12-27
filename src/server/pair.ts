import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Api } from '../types.js';
import { objectValue, readJsonBody, sendJson } from './http.js';

const JSON_CONTENT_TYPE = /^application\/json(?:\s*;|$)/i;

export async function handlePair(
  request: IncomingMessage,
  response: ServerResponse,
  api: Api,
): Promise<void> {
  if (request.method !== 'POST') {
    sendJson(response, 405, { error: 'Method not allowed' });
    return;
  }

  if (request.headers.origin !== undefined) {
    sendJson(response, 403, { error: 'Browser pairing is not allowed' });
    return;
  }

  if (!JSON_CONTENT_TYPE.test(request.headers['content-type'] ?? '')) {
    sendJson(response, 415, { error: 'Content-Type must be application/json' });
    return;
  }

  const body = objectValue(await readJsonBody(request));
  if (!body || Object.keys(body).some((key) => key !== 'name')) {
    sendJson(response, 400, { error: 'Expected only a name field' });
    return;
  }

  const name = body.name;
  if (typeof name !== 'string' || !name.trim() || name.length > 100) {
    sendJson(response, 400, {
      error: 'name must be a non-empty string of at most 100 characters',
    });
    return;
  }

  const token = await api.pair(name.trim());
  sendJson(response, 200, { token });
}
