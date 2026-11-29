import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import * as opaque from '@serenity-kit/opaque';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { authServerFingerprints } from '../db/schema.js';
import { logger } from '../logger.js';

export const opaqueReady = opaque.ready;

const DUMMY_IDENTIFIER = '__memoirly_dummy__';

let serverSetup: string | undefined;
let dummyRecord: string | undefined;

/** A fake record for unknown usernames, so login timing/response shape never reveals existence. */
export async function initOpaque(setup: string): Promise<void> {
  await opaque.ready;
  serverSetup = setup;
  const password = randomBytes(32).toString('hex');
  const { clientRegistrationState, registrationRequest } = opaque.client.startRegistration({ password });
  const { registrationResponse } = opaque.server.createRegistrationResponse({
    serverSetup: setup,
    userIdentifier: DUMMY_IDENTIFIER,
    registrationRequest,
  });
  const { registrationRecord } = opaque.client.finishRegistration({
    clientRegistrationState,
    registrationResponse,
    password,
  });
  dummyRecord = registrationRecord;
}

export function getServerSetup(): string {
  if (!serverSetup) throw new Error('OPAQUE is not initialized');
  return serverSetup;
}

export function getRegistrationRecord(record: string | undefined): string {
  return record ?? dummyRecord ?? (() => { throw new Error('OPAQUE is not initialized'); })();
}

export function normalizeUsername(username: string): string {
  return username.toLowerCase();
}

const CHANGE_MESSAGE =
  'OPAQUE_SERVER_SETUP changed since last startup. Existing accounts may be unable to log in — restore the previous setup.';

export interface FingerprintState {
  changed: boolean;
  source: 'database' | 'file';
}

/** Database-backed fingerprint survives redeploys; the file is only a fallback. */
export async function verifySetupFingerprint(
  setup: string,
  options: {
    key?: string;
    hasExistingAccounts?: boolean;
    warn?: (message: string) => void;
    file?: string;
    forceFileFallback?: boolean;
  } = {},
): Promise<FingerprintState> {
  const warn = options.warn ?? ((message: string) => logger.error({ event: 'opaque_setup_changed' }, message));
  const current = createHash('sha256').update(setup).digest('hex');

  if (!options.forceFileFallback) {
    try {
      const key = options.key ?? 'opaque_server_setup';
      const [row] = await db
        .select()
        .from(authServerFingerprints)
        .where(eq(authServerFingerprints.key, key))
        .limit(1);
      if (!row) {
        await db
          .insert(authServerFingerprints)
          .values({ key, fingerprint: current, updatedAt: new Date() })
          .onConflictDoNothing();
        return { changed: false, source: 'database' };
      }
      const changed = row.fingerprint !== current;
      if (changed && options.hasExistingAccounts !== false) warn(CHANGE_MESSAGE);
      return { changed, source: 'database' };
    } catch {
      // Database unavailable — fall back to the local file.
    }
  }

  const file =
    options.file ?? process.env.OPAQUE_FINGERPRINT_FILE ?? join(homedir(), 'memoirly-data', 'opaque-setup.sha256');
  let previous = '';
  try {
    previous = readFileSync(file, 'utf8').trim();
  } catch {
    // First start.
  }
  const changed = !!previous && previous !== current;
  if (changed && options.hasExistingAccounts !== false) warn(CHANGE_MESSAGE);
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, current, { mode: 0o600 });
  } catch {
    // Best effort only.
  }
  return { changed, source: 'file' };
}

/** Accept a changed setup deliberately: record the new hash so the next start is clean. */
export async function recordSetupFingerprint(setup: string, key = 'opaque_server_setup'): Promise<void> {
  const current = createHash('sha256').update(setup).digest('hex');
  try {
    await db
      .insert(authServerFingerprints)
      .values({ key, fingerprint: current, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: authServerFingerprints.key,
        set: { fingerprint: current, updatedAt: new Date() },
      });
  } catch {
    const file = process.env.OPAQUE_FINGERPRINT_FILE ?? join(homedir(), 'memoirly-data', 'opaque-setup.sha256');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, current, { mode: 0o600 });
  }
}

export function assertSetupChangeAllowed(
  state: FingerprintState,
  isProduction: boolean,
  allowOverride: boolean,
): void {
  if (state.changed && isProduction && !allowOverride) {
    throw new Error(
      'OPAQUE_SERVER_SETUP changed: all existing accounts would be unable to log in. Restore the previous setup, or set ALLOW_OPAQUE_SETUP_CHANGE=1 to accept that consequence.',
    );
  }
}

/**
 * OPAQUE's startLogin succeeds even with a different server setup, so it cannot
 * detect a regenerated secret by itself. Compare a one-way fingerprint from the
 * last startup instead. Only the hash is stored — never the setup value.
 */
export function checkSetupFingerprint(
  setup: string,
  hasExistingAccounts: boolean,
  file: string = process.env.OPAQUE_FINGERPRINT_FILE ?? join(homedir(), 'memoirly-data', 'opaque-setup.sha256'),
  warn: (message: string) => void = (message) =>
    logger.error({ event: 'opaque_setup_changed' }, message),
): void {
  const current = createHash('sha256').update(setup).digest('hex');
  try {
    const previous = readFileSync(file, 'utf8').trim();
    if (hasExistingAccounts && previous && previous !== current) {
      warn(
        'OPAQUE_SERVER_SETUP changed since last startup. Existing accounts may be unable to log in — restore the previous setup.',
      );
    }
  } catch {
    // First start, or no permission to read: nothing to compare yet.
  }
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, current, { mode: 0o600 });
  } catch {
    // Best effort only; a missing fingerprint file must not block startup.
  }
}

export const opaqueServer = opaque.server;
