import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve('dist');
const localRoot = path.resolve('dist-local');

function files(dir) {
  if (!statSync(dir, { throwIfNoEntry: false })) return [];
  return readdirSync(dir, { recursive: true })
    .filter((name) => /\.(js|css|html|wasm)$/.test(String(name)))
    .map((name) => path.join(dir, String(name)));
}

function contents(dir) {
  return files(dir).map((file) => ({ file, text: readFileSync(file, 'utf8') })).filter((entry) => /\.(js|html)$/.test(entry.file));
}

const webSources = contents(root);
const localSources = contents(localRoot);
const webText = webSources.map((entry) => entry.text).join('\n');
const localText = localSources.map((entry) => entry.text).join('\n');

const failures = [];
for (const token of ['memoirly-local', 'LocalDataSource', 'IndexedDbVaultStore', '__TAURI__', 'Memoirly local v1']) {
  if (webText.includes(token)) failures.push(`server bundle contains local/desktop token: ${token}`);
}
for (const token of ['/api/', 'x-csrf-token', 'startLoginRequest', 'OPAQUE', 'If-Match', 'opaque.wasm', 'Sync conflict', 'Keep mine']) {
  if (localText.includes(token)) failures.push(`local bundle contains server token: ${token}`);
}

function size(dir) {
  const all = files(dir);
  const bytes = all.reduce((sum, file) => sum + statSync(file).size, 0);
  return { count: all.length, bytes };
}

const webSize = size(root);
const localSize = size(localRoot);
console.log(`server build: ${webSize.count} files, ${webSize.bytes} bytes`);
console.log(`local build: ${localSize.count} files, ${localSize.bytes} bytes`);
for (const entry of webSources) console.log(`  web  ${path.relative(root, entry.file)} ${statSync(entry.file).size} bytes`);
for (const entry of localSources) console.log(`  local ${path.relative(localRoot, entry.file)} ${statSync(entry.file).size} bytes`);

if (failures.length) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}
console.log('PASS bundle separation');
