import { randomBytes } from 'node:crypto';
import * as opaque from '@serenity-kit/opaque';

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

export const opaqueServer = opaque.server;
