import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import {
  DEFAULT_KDF,
  argon2Kat,
  decryptStringWith,
  encryptStringWith,
  fromHex,
  toBase64Url,
  toHex,
  unlockVaultWith,
  vector,
  type CryptoProvider,
} from '@memoirly/crypto';
import { concatBytes } from '@memoirly/crypto/encoding';
import { localDb } from './db.js';
import { dateKey } from './date.js';

export interface DiagnosticResult {
  name: string;
  status: 'PASS' | 'FAIL' | 'STOP';
  detail: string;
}

const encoder = new TextEncoder();
const plaintext = new TextDecoder().decode(fromHex(vector.plaintext));

function check(
  name: string,
  actual: string,
  expected: string,
): DiagnosticResult {
  return actual === expected
    ? { name, status: 'PASS', detail: actual }
    : { name, status: 'FAIL', detail: `expected ${expected}, got ${actual}` };
}

async function secureStoreAudit(password: string, keyHex: string[]): Promise<DiagnosticResult> {
  const keys = ['memoirly.refresh', 'memoirly.deviceKey', 'memoirly.wrappedKeys'];
  const values = await Promise.all(keys.map((key) => SecureStore.getItemAsync(key)));
  const combined = JSON.stringify(values);
  const forbidden = [password, plaintext, ...keyHex].filter((value) => value.length > 0);
  const leaked = forbidden.find((value) => combined.includes(value));
  return leaked
    ? { name: 'SECURE_STORE', status: 'FAIL', detail: 'contains a forbidden value' }
    : { name: 'SECURE_STORE', status: 'PASS', detail: 'no plaintext, password or raw key' };
}

/** Runs entirely on the device. Never logs password or key material. */
export async function runDiagnostics(
  provider: CryptoProvider,
  passwordForAudit: string,
): Promise<DiagnosticResult[]> {
  const results: DiagnosticResult[] = [];

  const argon2 = await provider.argon2id(argon2Kat.password, fromHex(argon2Kat.salt), argon2Kat.kdf);
  results.push(check('ARGON2ID_KAT', toHex(argon2), argon2Kat.expected));

  const hkdf = await provider.hkdfSha256(
    fromHex(vector.dek),
    new Uint8Array(0),
    encoder.encode('memoirly/content/v1'),
    32,
  );
  results.push(check('HKDF_KAT', toHex(hkdf), vector.contentKey));

  const key = await provider.importAesGcmKey(fromHex(vector.contentKey), false);
  const decrypted = await provider.decrypt(key, fromHex(vector.iv), fromHex(vector.ciphertext));
  results.push(check('AES_GCM_KAT', toHex(decrypted), vector.plaintext));
  const encrypted = await provider.encrypt(key, fromHex(vector.iv), fromHex(vector.plaintext));
  results.push(check('AES_GCM_ENCRYPT_KAT', toHex(encrypted), vector.ciphertext));

  // Ciphertext produced by the web provider, wrapped in the v1 blob format.
  const wrappedDekBlob = toBase64Url(
    concatBytes(new Uint8Array([1]), fromHex(vector.iv), fromHex(vector.wrappedDek)),
  );
  const envelope = {
    kdf: { ...vector.kdf, salt: toBase64Url(fromHex(vector.salt)) },
    wrappedDek: wrappedDekBlob,
    wrappedDekRecovery: wrappedDekBlob,
  };
  const keys = await unlockVaultWith(provider, vector.password, envelope);
  const blob = toBase64Url(
    concatBytes(new Uint8Array([1]), fromHex(vector.iv), fromHex(vector.ciphertext)),
  );
  const webPlain = await decryptStringWith(provider, keys.content, blob);
  results.push(check('WEB_FIXTURE_DECRYPT', webPlain, plaintext));

  const timings: number[] = [];
  try {
    for (let i = 0; i < 3; i += 1) {
      const started = Date.now();
      await provider.argon2id('benchmark-password', fromHex(vector.salt), DEFAULT_KDF);
      timings.push(Date.now() - started);
    }
    const sorted = [...timings].sort((a, b) => a - b);
    const median = sorted[1]!;
    results.push({
      name: 'ARGON2ID_BENCHMARK',
      status: median > 3000 ? 'STOP' : 'PASS',
      detail: `min=${sorted[0]}ms median=${median}ms max=${sorted[2]}ms params=${DEFAULT_KDF.m}KiB/t${DEFAULT_KDF.t}/p${DEFAULT_KDF.p}`,
    });
    if (median > 3000) {
      results.push({
        name: 'BENCHMARK_ACTION',
        status: 'STOP',
        detail: 'median exceeded 3s. Options: (1) keep parameters and accept slow unlock; (2) change KDF params with a versioned migration that re-wraps every DEK — existing accounts need a password re-entry; (3) use a device with more RAM. No parameters were changed automatically.',
      });
    }
  } catch (error) {
    results.push({
      name: 'ARGON2ID_BENCHMARK',
      status: 'STOP',
      detail: `crashed: ${error instanceof Error ? error.message : 'unknown error'}. No parameters were lowered.`,
    });
  }

  try {
    const fresh = await encryptStringWith(provider, keys.content, 'sqlite round trip');
    const date = dateKey(new Date());
    localDb.saveEntry({
      date,
      contentCt: fresh,
      foodCt: null,
      formatVersion: 1,
      version: 1,
    });
    const stored = localDb.entry(date);
    const roundTrip = stored ? await decryptStringWith(provider, keys.content, stored.contentCt) : '';
    results.push(check('SQLITE_ROUNDTRIP', roundTrip, 'sqlite round trip'));
  } catch (error) {
    results.push({
      name: 'SQLITE_ROUNDTRIP',
      status: 'FAIL',
      detail: error instanceof Error ? error.message : 'unknown error',
    });
  }

  const keyHex = [keys.content, keys.food, keys.metadata].map((value) =>
    value instanceof Uint8Array ? toHex(value) : '',
  );
  results.push(await secureStoreAudit(passwordForAudit, keyHex));

  results.push({
    name: 'DEVICE',
    status: 'PASS',
    detail: `${Device.modelName ?? 'unknown'} / ${Device.osName ?? 'unknown'} ${Device.osVersion ?? 'unknown'}`,
  });

  return results;
}

export function formatDiagnostics(results: DiagnosticResult[]): string {
  const header = `Memoirly diagnostics ${new Date().toISOString()}\n`;
  return header + results.map((result) => `${result.name}=${result.status}: ${result.detail}`).join('\n');
}
