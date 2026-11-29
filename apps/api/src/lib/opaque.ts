import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import * as opaque from '@serenity-kit/opaque';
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
