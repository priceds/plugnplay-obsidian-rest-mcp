// Read public metadata only. No package code, vault contents or credentials are sent.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const input = readFileSync('package-lock.json');
const lockHash = createHash('sha256').update(input).digest('hex');
const lock = JSON.parse(input);
const direct = lock.packages[''];
const rows = [];
for (const [path, item] of Object.entries(lock.packages)) {
  if (!path) {
    continue;
  }
  const name = path.split('node_modules/').at(-1);
  if (
    !item.resolved?.startsWith('https://registry.npmjs.org/') ||
    !item.integrity?.startsWith('sha512-')
  ) {
    throw new Error('Unexpected source or missing hash for ' + name);
  }
  rows.push({
    name,
    version: item.version,
    integrity: item.integrity,
    direct: Boolean(direct.dependencies[name] || direct.devDependencies[name]),
    development: Boolean(item.dev),
    installScript: Boolean(item.hasInstallScript),
  });
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    throw new Error('HTTP ' + response.status);
  }
  return response.json();
}

async function checkAdvisories() {
  const queries = rows.map(({ name, version }) => ({
    package: { ecosystem: 'npm', name },
    version,
  }));
  const response = await request('https://api.osv.dev/v1/querybatch', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ queries }),
  });
  if (response.results.length !== rows.length) {
    throw new Error('Incomplete OSV response');
  }
  for (const [index, result] of response.results.entries()) {
    rows[index].advisories = (result.vulns ?? []).map((item) => item.id);
    if (result.next_page_token) {
      throw new Error('More OSV results available for ' + rows[index].name);
    }
  }
}

async function checkRegistry(row) {
  const url = 'https://registry.npmjs.org/' + encodeURIComponent(row.name);
  const info = await request(url);
  const release = info.versions[row.version];
  if (!release) {
    throw new Error('Version unavailable');
  }
  row.matchesRegistry = release.dist.integrity === row.integrity;
  row.published = info.time[row.version];
  row.firstPublished = info.time.created;
  row.repository = release.repository?.url ?? release.repository;
  row.publisher = release._npmUser?.name;
  row.approver = release._npmUser?.approver?.name;
  row.maintainers = info.maintainers?.map((user) => user.name);
  row.provenanceListed = Boolean(release.dist.attestations?.provenance);
  row.deprecated = release.deprecated;
  if (!row.publisher || !row.repository || !row.maintainers?.length) {
    throw new Error('Missing ownership metadata');
  }
}

const work = [...rows];
async function worker() {
  while (work.length) {
    const row = work.shift();
    try {
      await checkRegistry(row);
    } catch (error) {
      row.error = error.cause?.code ?? error.message;
    }
  }
}

let advisoryError;
try {
  await checkAdvisories();
} catch (error) {
  advisoryError = error.cause?.code ?? error.message;
  console.error('OSV unavailable:', advisoryError);
}
await Promise.all(Array.from({ length: 5 }, worker));
mkdirSync('dist', { recursive: true });
writeFileSync(
  'dist/supply-chain.json',
  JSON.stringify({ checked: new Date(), lockHash, advisoryError, rows }, null, 2) + '\n',
);
const alerts = rows.filter(
  (row) => row.error || !row.matchesRegistry || row.deprecated || row.advisories?.length,
);
const sevenDays = 7 * 24 * 60 * 60 * 1000;
const recent = rows.filter((row) => Date.now() - Date.parse(row.published) < sevenDays);
console.log('Published within seven days. Review before shipping:');
for (const row of recent) {
  console.log(row.name, row.version, row.published);
}
console.log('Checked', rows.length, 'entries. Alerts:', alerts.length);
for (const row of alerts) {
  console.log(row.name, row.version, row.error, row.deprecated, row.advisories);
}
if (alerts.length || advisoryError) {
  process.exitCode = 1;
}
