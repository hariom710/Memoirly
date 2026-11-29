import * as opaque from '@serenity-kit/opaque';
import {
  decryptString,
  encryptString,
  rewrapVault,
  unlockVault,
  unlockWithRecovery,
} from '@memoirly/crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { fromBase64Url, toBase64Url } from '@memoirly/crypto/encoding';
import { loginUser, makeClient, registerUser } from './helpers.js';

const config = loadConfig();
const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

describe('authenticated flows', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    app = await buildApp(config);
    await app.ready();
    await opaque.ready;
  });

  it('recovers an existing entry with the recovery key on a fresh session', async () => {
    const password = 'recovery-flow-password-123';
    const secret = 'an entry written before recovery';
    const client = makeClient(app);
    const { username, vault } = await registerUser(client, password);
    expect((await loginUser(client, username, password)).status).toBe(200);

    const vaultResponse = await client.request<{ envelope: typeof vault.envelope }>(
      'GET',
      '/api/account/vault',
    );
    const keys = await unlockVault(password, vaultResponse.body.envelope);
    const date = day(-1);
    const blob = await encryptString(keys.content, secret);
    await client.request('PUT', `/api/entries/${date}`, {
      contentCt: blob,
      foodCt: null,
      formatVersion: 1,
    });

    const fresh = makeClient(app);
    expect((await loginUser(fresh, username, vault.recoveryKey, 'recovery')).status).toBe(200);
    const freshVault = await fresh.request<{ envelope: typeof vault.envelope }>(
      'GET',
      '/api/account/vault',
    );
    const recoveredKeys = await unlockWithRecovery(vault.recoveryKey, freshVault.body.envelope);
    const entry = await fresh.request<{ contentCt: string }>('GET', `/api/entries/${date}`);
    expect(await decryptString(recoveredKeys.content, entry.body.contentCt)).toBe(secret);
  });

  it('changes password without re-encrypting entries', async () => {
    const password = 'old-flow-password-12345';
    const next = 'new-flow-password-12345';
    const secret = 'survives a password change';
    const client = makeClient(app);
    const { username, vault } = await registerUser(client, password);
    expect((await loginUser(client, username, password)).status).toBe(200);

    const date = day(-2);
    const original = await encryptString(
      (await unlockVault(password, vault.envelope)).content,
      secret,
    );
    await client.request('PUT', `/api/entries/${date}`, {
      contentCt: original,
      foodCt: null,
      formatVersion: 1,
    });

    const { envelope: newEnvelope } = await rewrapVault(password, next, vault.envelope);
    expect((await client.request('PUT', '/api/account/password', {
      wrappedDek: newEnvelope.wrappedDek,
      envelope: newEnvelope,
    })).status).toBe(200);

    const registration = opaque.client.startRegistration({ password: next });
    const start = await client.request<{ registrationResponse: string }>(
      'POST',
      '/api/account/auth-record/start',
      { registrationRequest: registration.registrationRequest, kind: 'password' },
    );
    const record = opaque.client.finishRegistration({
      clientRegistrationState: registration.clientRegistrationState,
      registrationResponse: start.body.registrationResponse,
      password: next,
    });
    await client.request('PUT', '/api/account/auth-record', {
      registrationRecord: record.registrationRecord,
      kind: 'password',
    });

    expect((await loginUser(makeClient(app), username, password)).status).toBe(401);
    const fresh = makeClient(app);
    expect((await loginUser(fresh, username, next)).status).toBe(200);
    const stored = await fresh.request<{ contentCt: string }>('GET', `/api/entries/${date}`);
    expect(stored.body.contentCt).toBe(original);
    const freshVault = await fresh.request<{ envelope: typeof vault.envelope }>(
      'GET',
      '/api/account/vault',
    );
    const keys = await unlockVault(next, freshVault.body.envelope);
    expect(await decryptString(keys.content, stored.body.contentCt)).toBe(secret);
  });

  it('rejects a wrong password and tampered ciphertext', async () => {
    const password = 'tamper-flow-password-123';
    const client = makeClient(app);
    const { username } = await registerUser(client, password);
    expect((await loginUser(client, username, password)).status).toBe(200);
    const response = await client.request<{ envelope: Parameters<typeof unlockVault>[1] }>(
      'GET',
      '/api/account/vault',
    );
    await expect(unlockVault('definitely-wrong', response.body.envelope)).rejects.toThrow();

    const keys = await unlockVault(password, response.body.envelope);
    const blob = await encryptString(keys.content, 'do not tamper');
    const bytes = fromBase64Url(blob);
    bytes[bytes.length - 1]! ^= 1;
    await expect(decryptString(keys.content, toBase64Url(bytes))).rejects.toThrow();
  });

  it('detects a stale If-Match and returns 409', async () => {
    const password = 'version-flow-password-123';
    const client = makeClient(app);
    const { username } = await registerUser(client, password);
    expect((await loginUser(client, username, password)).status).toBe(200);
    const date = day(-3);
    const body = {
      contentCt: await encryptString((await unlockVault(password, (await client.request<{
        envelope: Parameters<typeof unlockVault>[1];
      }>('GET', '/api/account/vault')).body.envelope)).content, 'versioned'),
      foodCt: null,
      formatVersion: 1,
    };

    const first = await client.request<{ version: number }>('PUT', `/api/entries/${date}`, body);
    expect(first.status).toBe(200);
    expect(first.body.version).toBe(1);
    const second = await client.request<{ version: number }>(
      'PUT',
      `/api/entries/${date}`,
      body,
      { 'If-Match': '"1"' },
    );
    expect(second.status).toBe(200);
    expect(second.body.version).toBe(2);
    const stale = await client.request<{ error: string }>('PUT', `/api/entries/${date}`, body, {
      'If-Match': '"1"',
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error.toLowerCase()).toContain('changed since it was loaded');
  });

  it('rate limits and locks out repeated login failures', async () => {
    const password = 'lockout-flow-password-123';
    const client = makeClient(app);
    const { username } = await registerUser(client, password);

    await client.init();
    let rateLimited = false;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const request = opaque.client.startLogin({ password: 'wrong-password' });
      const result = await client.request('POST', '/api/auth/login/start', {
        username,
        startLoginRequest: request.startLoginRequest,
        kind: 'password',
      });
      if (result.status === 429) rateLimited = true;
    }
    expect(rateLimited).toBe(true);
  });
});
