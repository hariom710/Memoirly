import { readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve('..', '..');
const npm = JSON.parse(readFileSync(path.join(root, 'apps/desktop/package.json'), 'utf8'));
const manifest = readFileSync(path.join(root, 'apps/desktop/src-tauri/Cargo.toml'), 'utf8');
const lock = readFileSync(path.join(root, 'apps/desktop/src-tauri/Cargo.lock'), 'utf8');

const npmVersions = {
  api: npm.dependencies['@tauri-apps/api'],
  cli: npm.devDependencies['@tauri-apps/cli'],
  dialog: npm.dependencies['@tauri-apps/plugin-dialog'],
};

function manifestVersion(crate) {
  const inline = new RegExp(`^${crate}\\s*=\\s*\\{[^}]*version\\s*=\\s*"([^"]+)"`, 'm').exec(manifest);
  const plain = new RegExp(`^${crate}\\s*=\\s*"([^"]+)"`, 'm').exec(manifest);
  return inline?.[1] ?? plain?.[1] ?? null;
}
function lockedVersion(crate) {
  for (const block of lock.split('[[package]]').slice(1)) {
    const name = /^name\s*=\s*"([^"]+)"/m.exec(block)?.[1];
    if (name === crate) return /^version\s*=\s*"([^"]+)"/m.exec(block)?.[1] ?? null;
  }
  return null;
}
const manifestVersions = {
  tauri: manifestVersion('tauri'),
  tauriBuild: manifestVersion('tauri-build'),
  dialog: manifestVersion('tauri-plugin-dialog'),
  singleInstance: manifestVersion('tauri-plugin-single-instance'),
};
const crateNames = {
  tauri: 'tauri',
  tauriBuild: 'tauri-build',
  dialog: 'tauri-plugin-dialog',
  singleInstance: 'tauri-plugin-single-instance',
};
const rustVersions = Object.fromEntries(
  Object.entries(manifestVersions).map(([key, value]) => [crateNames[key], value]),
);

const errors = [];
for (const [name, value] of Object.entries(npmVersions)) {
  if (!value || /^[=~^><\s]|-[a-z]/.test(value)) errors.push(`npm ${name} must be pinned exactly, got ${value}`);
}
for (const [crate, value] of Object.entries(rustVersions)) {
  if (!value || !value.startsWith('=')) errors.push(`Rust ${crate} must be pinned exactly, got ${value}`);
  if (value && lockedVersion(crate) !== value.slice(1)) {
    errors.push(`Rust ${crate}: Cargo.toml ${value} but Cargo.lock ${lockedVersion(crate)}`);
  }
}
const strip = (value) => (value ?? '').replace(/^[=~^]/, '');
const mm = (value) => strip(value).split('.').slice(0, 2).join('.');
for (const [npmName, crate] of [['api', 'tauri'], ['dialog', 'tauri-plugin-dialog']]) {
  if (mm(npmVersions[npmName]) !== mm(rustVersions[crate])) {
    errors.push(`${npmName} (npm ${npmVersions[npmName]}) and ${crate} (Rust ${rustVersions[crate]}) differ in major/minor`);
  }
}
if (mm(npmVersions.api) !== mm(npmVersions.cli)) {
  errors.push(`@tauri-apps/api ${npmVersions.api} and @tauri-apps/cli ${npmVersions.cli} differ in major/minor`);
}

for (const [key, value] of Object.entries({ ...npmVersions, ...rustVersions })) {
  console.log(`${key}: ${value}`);
}
if (errors.length) {
  for (const error of errors) console.error(`FAIL ${error}`);
  process.exit(1);
}
console.log('PASS Tauri npm/Rust versions consistent');
