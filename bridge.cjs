// Local stdio adapter. Only MCP frames belong on stdout.
const { createInterface } = require('node:readline');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const name = process.argv[2];
const clients = [
  'ChatGPT',
  'Codex',
  'Claude',
  'ClaudeCode',
  'Gemini',
  'GeminiCLI',
  'Smoke',
];
if (!clients.includes(name)) {
  throw Error('Unknown PlugNPlay client');
}

const port = Number(process.env.PNP_TEST_PORT ?? 27491);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw Error('Invalid loopback port');
}

const base = 'http://127.0.0.1:' + port;
const directory = path.join(
  process.env.LOCALAPPDATA || os.homedir(),
  '.plugnplay-rest-mcp',
);
const cacheName = port === 27491 ? name : name + '-' + port;
const cache = path.join(directory, cacheName + '.token');

async function post(route, value, token) {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (token) {
    headers.Authorization = 'Bearer ' + token;
  }

  return fetch(base + route, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(120000),
    headers,
    body: JSON.stringify(value),
  });
}

async function readCachedToken() {
  if (name === 'Smoke') {
    return undefined;
  }
  try {
    return await fs.readFile(cache, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
    return undefined;
  }
}

async function pair() {
  const approval = await post('/pair', { name });
  if (!approval.ok) {
    throw Error('Pairing denied or unavailable in Obsidian');
  }
  const { token } = await approval.json();
  if (!token) {
    throw Error('Missing credential');
  }

  if (name !== 'Smoke') {
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    await fs.writeFile(cache, token, { mode: 0o600 });
  }
  return token;
}

async function forwardMessage(message, token) {
  const response = await post('/mcp', message, token);
  if (response.status === 429) {
    console.log(
      JSON.stringify({
        jsonrpc: '2.0',
        id: message.id,
        error: { code: -32029, message: 'Rate limited. Retry in one minute.' },
      }),
    );
    return;
  }
  if (response.status === 401 && name !== 'Smoke') {
    await fs.unlink(cache).catch(() => {});
  }
  if (!response.ok) {
    throw Error(
      'MCP HTTP ' + response.status + ' — check Obsidian and restart this connection',
    );
  }
  const data = await response.text();
  if (data.trim()) {
    console.log(JSON.stringify(JSON.parse(data)));
  }
}

async function run() {
  let token = await readCachedToken();
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of input) {
    if (!line.trim()) {
      continue;
    }
    const message = JSON.parse(line);
    if (!token) {
      token = await pair();
    }
    await forwardMessage(message, token);
  }
}

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
  process.stdin.destroy();
});
