import type { IncomingMessage, ServerResponse } from 'node:http';

export const MAX_BODY_BYTES = 1024 * 1024;

export interface HttpError extends Error {
  status: number;
}

export function sendJson(response: ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  response.end(body);
}

export function methodNotAllowed(response: ServerResponse, allow: string): void {
  response.writeHead(405, { allow });
  response.end();
}

export function objectValue(value: unknown): Record<string, unknown> | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

export function createHttpError(message: string, status: number): HttpError {
  const error = new Error(message) as HttpError;
  error.status = status;
  return error;
}

export async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const contentLength = Number(request.headers['content-length'] ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    throw createHttpError('Request body too large', 413);
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of request as AsyncIterable<unknown>) {
    if (!(chunk instanceof Uint8Array) && typeof chunk !== 'string') {
      throw createHttpError('Invalid request body', 400);
    }
    const buffer = Buffer.from(chunk);
    totalBytes += buffer.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw createHttpError('Request body too large', 413);
    }
    chunks.push(buffer);
  }

  if (totalBytes === 0) {
    return {};
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw createHttpError('Malformed JSON', 400);
  }
}

export function sendCaughtError(response: ServerResponse, error: unknown): void {
  if (response.headersSent) {
    response.destroy();
    return;
  }

  const status = isHttpError(error) ? error.status : 500;
  const message =
    status < 500 && error instanceof Error ? error.message : 'Internal server error';
  sendJson(response, status, { error: message });
}

function isHttpError(error: unknown): error is HttpError {
  if (error === null || typeof error !== 'object') {
    return false;
  }
  return 'status' in error && typeof (error as HttpError).status === 'number';
}
