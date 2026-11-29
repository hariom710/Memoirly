import * as opaque from '@serenity-kit/opaque';
import { rewrapVault } from '@memoirly/crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig, type Config } from '../src/config.js';
import { logger, createLogger } from '../src/logger.js';
import { checkSetupFingerprint } from '../src/lib/opaque.js';
import type { TokenPair } from '../src/lib/tokens.js';
import { loginUser, makeClient, registerUser } from './helpers.js';

type App = Awaited<ReturnType<typeof buildApp>>;
const server = opaque.server;
const date = '2026-11-29';
const password = 'security-test-password-123';

const baseEnv = () => ({
  DATABASE_URL: 'postgres://memoirly:memoirly@127.0.0.1:5433/memoirly',
  OPAQUE_SERVER_SETUP: server.createSetup(),
  SESSION_SECRET: 's'.repeat(40),
  NODE_ENV: 'production',
});
const env = baseEnv();
const config: Config = {
  databaseUrl: env.DATABASE_URL,
  opaqueServerSetup: env.OPAQUE_SERVER_SETUP,
  sessionSecret: env.SESSION_SECRET,
  port: 3000,
  isProduction: false,
  rateLimitEnabled: true,
  stateStore: 'memory',
  redisUrl: 'redis://localhost:6379',
  webDist: '',
};

async function nativeLogin(app: App, username: string): Promise<TokenPair> {
  const login = opaque.client.startLogin({ password });
  const start = await app.inject({
    method: 'POST',
    url: '/api/auth/login/start',
    headers: { 'x-client-type': 'native' },
    payload: { username, startLoginRequest: login.startLoginRequest, clientType: 'native' },
  });
  expect(start.statusCode).toBe(200);
  const result = opaque.client.finishLogin({
    clientLoginState: login.clientLoginState,
    loginResponse: start.json().loginResponse,
    password,
  });
  if (!result) throw new Error('OPAQUE login failed');
  const finish = await app.inject({
    method: 'POST',
    url: '/api/auth/login/finish',
    headers: { 'x-client-type': 'native' },
    payload: { loginId: start.json().loginId, finishLoginRequest: result.finishLoginRequest },
  });
  expect(finish.statusCode).toBe(200);
  return finish.json<TokenPair>();
}

describe('OPAQUE setup fingerprint', () => {
  it('warns when the setup changes and accounts exist, without printing the value', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'memoirly-fp-')), 'fingerprint');
    const warnings: string[] = [];
    const warn = (message: string) => warnings.push(message);
    checkSetupFingerprint('probe-setup-one', true, file, warn);
    expect(warnings).toHaveLength(0);
    checkSetupFingerprint('probe-setup-two', true, file, warn);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('OPAQUE_SERVER_SETUP changed');
    expect(warnings[0]).not.toContain('probe-setup-one');
    expect(warnings[0]).not.toContain('probe-setup-two');
    expect(readFileSync(file, 'utf8').trim()).toHaveLength(64);
  });
  it('real logger writes the warning to a hermetic destination without secret values', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'memoirly-real-log-'));
    const logFile = join(dir, 'api.log');
    const realLogger = createLogger(logFile);
    const file = join(dir, 'fingerprint');
    const warn = (message: string) => realLogger.error({ event: 'opaque_setup_changed' }, message);
    checkSetupFingerprint('SECRET_SETUP_ONE', true, file, warn);
    checkSetupFingerprint('SECRET_SETUP_TWO', true, file, warn);
    await new Promise<void>((resolve) => realLogger.flush(() => resolve()));
    let text = readFileSync(logFile, 'utf8');
    for (let i = 0; i < 20 && !text.includes('OPAQUE_SERVER_SETUP changed'); i += 1) {
      await new Promise<void>((resolve) => setImmediate(resolve));
      text = readFileSync(logFile, 'utf8');
    }
    expect(text).toContain('OPAQUE_SERVER_SETUP changed');
    expect(text).not.toContain('SECRET_SETUP_ONE');
    expect(text).not.toContain('SECRET_SETUP_TWO');
  });
});

describe('production configuration guards', () => {
  it('refuses DISABLE_RATE_LIMIT in production and keeps limits on by default', () => {
    expect(() => loadConfig({ ...baseEnv(), DISABLE_RATE_LIMIT: '1' })).toThrow(
      /DISABLE_RATE_LIMIT cannot be used/,
    );
    expect(loadConfig(baseEnv()).rateLimitEnabled).toBe(true);
    // Test/dev mode keeps the documented escape hatch.
    expect(loadConfig({ ...baseEnv(), NODE_ENV: 'test', DISABLE_RATE_LIMIT: '1' }).rateLimitEnabled).toBe(false);
  });

  it('defaults to the Postgres state store and refuses memory in production', () => {
    expect(loadConfig(baseEnv()).stateStore).toBe('postgres');
    expect(() => loadConfig({ ...baseEnv(), STATE_STORE: 'memory' })).toThrow(/STATE_STORE=memory is not allowed/);
    expect(
      loadConfig({ ...baseEnv(), STATE_STORE: 'memory', ALLOW_MEMORY_STATE_STORE_IN_PRODUCTION: '1' }).stateStore,
    ).toBe('memory');
    expect(() => loadConfig({ ...baseEnv(), STATE_STORE: 'redis' })).toThrow(/REDIS_URL must be set/);
  });

  it('refuses the E2E test flag in production', () => {
    expect(() => loadConfig({ ...baseEnv(), MEMOIRLY_E2E_TEST_MODE: '1' })).toThrow(
      /MEMOIRLY_E2E_TEST_MODE cannot be used when NODE_ENV=production/,
    );
    expect(loadConfig({ ...baseEnv(), NODE_ENV: 'test', MEMOIRLY_E2E_TEST_MODE: '1' }).rateLimitEnabled).toBe(true);
  });

  it('reports missing/placeholder secrets with clear messages', () => {
    expect(() => loadConfig({ ...baseEnv(), OPAQUE_SERVER_SETUP: '' })).toThrow(/Invalid environment configuration/);
    expect(() => loadConfig({ ...baseEnv(), SESSION_SECRET: 'replace-with-32-plus-random-characters' })).toThrow(
      /SESSION_SECRET is still a placeholder/,
    );
    expect(() => loadConfig({ ...baseEnv(), OPAQUE_SERVER_SETUP: 'example-setup' })).toThrow(
      /OPAQUE_SERVER_SETUP is still a placeholder/,
    );
  });
});

describe('web security on the real API', () => {
  let app: App;

  beforeAll(async () => {
    app = await buildApp(config);
    app.get('/_explode', () => {
      throw new Error('SECRET SQL SELECT * FROM users');
    });
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  it('requires CSRF when a cookie is present even if a Bearer header is sent', async () => {
    const client = makeClient(app);
    const { username } = await registerUser(client, password);
    const cookie = [...client.jar].map(([name, value]) => `${name}=${value}`).join('; ');
    const response = await app.inject({
      method: 'PUT',
      url: `/api/entries/${date}`,
      headers: { cookie, authorization: 'Bearer invalid-token' },
      payload: { contentCt: 'YQ', foodCt: null, formatVersion: 1 },
    });
    expect(response.statusCode).toBe(403);
    expect(username).toMatch(/^flow/);
  });

  it('allows bearer requests with no cookie and rejects an invalid bearer', async () => {
    const client = makeClient(app);
    const { username } = await registerUser(client, password);
    const tokens = await nativeLogin(app, username);
    const ok = await app.inject({
      method: 'PUT',
      url: `/api/entries/${date}`,
      headers: { authorization: `Bearer ${tokens.accessToken}` },
      payload: { contentCt: 'YQ', foodCt: null, formatVersion: 1 },
    });
    expect(ok.statusCode).toBe(200);
    const bad = await app.inject({
      method: 'GET',
      url: `/api/entries/${date}`,
      headers: { authorization: 'Bearer invalid-token' },
    });
    expect(bad.statusCode).toBe(401);
  });

  it('enforces date validity, field caps and the JSON body limit', async () => {
    const client = makeClient(app);
    const { username } = await registerUser(client, password);
    await loginUser(client, username, password);
    const contentCt = 'YQ';
    expect(
      (await client.request('PUT', '/api/entries/2026-99-99', { contentCt, foodCt: null, formatVersion: 1 })).status,
    ).toBe(400);
    expect(
      (await client.request('PUT', `/api/entries/${date}`, {
        contentCt, foodCt: 'a'.repeat(65_537), formatVersion: 1,
      })).status,
    ).toBe(400);
    const huge = await app.inject({
      method: 'PUT',
      url: `/api/entries/${date}`,
      headers: { cookie: [...client.jar].map(([n, v]) => `${n}=${v}`).join('; ') },
      payload: { contentCt: 'a'.repeat(1024 * 1024 + 10), foodCt: null, formatVersion: 1 },
    });
    expect(huge.statusCode).toBeGreaterThanOrEqual(400);
  });

  it('never leaks stack traces or SQL in error responses', async () => {
    const response = await app.inject({ method: 'GET', url: '/_explode' });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: 'Internal server error' });
    expect(response.body).not.toContain('SELECT');
    expect(response.body).not.toContain('at ');
  });

  it('password change revokes other cookie and bearer sessions, keeping the current login', async () => {
    const client = makeClient(app);
    const { username, vault } = await registerUser(client, password);
    await loginUser(client, username, password);
    const other = makeClient(app);
    await loginUser(other, username, password);
    const tokens = await nativeLogin(app, username);
    expect((await app.inject({
      method: 'GET', url: '/api/account/vault', headers: { authorization: `Bearer ${tokens.accessToken}` },
    })).statusCode).toBe(200);

    const next = 'security-next-password-456';
    const { envelope } = await rewrapVault(password, next, vault.envelope);
    expect((await client.request('PUT', '/api/account/password', {
      wrappedDek: envelope.wrappedDek, envelope,
    })).status).toBe(200);
    expect((await client.request('GET', '/api/account/vault')).status).toBe(200);
    expect((await other.request('GET', '/api/account/vault')).status).toBe(401);
    expect((await app.inject({
      method: 'GET', url: '/api/account/vault', headers: { authorization: `Bearer ${tokens.accessToken}` },
    })).statusCode).toBe(401);
  });

  it('logs no passwords, tokens, wrapped keys or ciphertext during a full run', async () => {
    const logFile = process.env.LOG_FILE!;
    const offset = readFileSync(logFile, 'utf8').length;
    logger.info({
      password: 'SCAN_PASSWORD_XYZ',
      token: 'SCAN_TOKEN_XYZ',
      accessToken: 'SCAN_ACCESS_XYZ',
      wrappedDek: 'SCAN_DEK_XYZ',
      body: { contentCt: 'SCAN_CT_XYZ' },
    }, 'log scan');
    const client = makeClient(app);
    const { username } = await registerUser(client, password);
    await loginUser(client, username, password);
    const contentCt = 'U0NBTl9DVF94';
    await client.request('PUT', `/api/entries/${date}`, { contentCt, foodCt: null, formatVersion: 1 });
    await new Promise<void>((resolve) => logger.flush(() => resolve()));
    const logs = readFileSync(logFile, 'utf8').slice(offset);
    expect(logs).toContain('log scan'); // prove the capture actually contains this run's logs
    for (const secret of ['SCAN_PASSWORD_XYZ', 'SCAN_TOKEN_XYZ', 'SCAN_ACCESS_XYZ', 'SCAN_DEK_XYZ', 'SCAN_CT_XYZ', 'U0NBTl9DVF94']) {
      expect(logs).not.toContain(secret);
    }
  });
});

describe('security headers everywhere', () => {
  let app: App;
  const webDist = fileURLToPath(new URL('../../web/dist', import.meta.url));

  beforeAll(async () => {
    app = await buildApp({ ...config, isProduction: true, webDist });
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  it.each(['/health', '/api/does-not-exist', '/'])('applies headers to %s', async (url) => {
    const response = await app.inject({ method: 'GET', url });
    expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(response.headers['referrer-policy']).toBe('no-referrer');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['strict-transport-security']).toContain('max-age=');
  });

  it('E2E test mode serves the SPA with the same headers as production', async () => {
    process.env.MEMOIRLY_E2E_TEST_MODE = '1';
    let e2eApp: App | undefined;
    try {
      e2eApp = await buildApp({ ...config, webDist });
      await e2eApp.ready();
      for (const url of ['/health', '/api/does-not-exist', '/']) {
        const actual = await e2eApp.inject({ method: 'GET', url });
        const expected = await app.inject({ method: 'GET', url });
        expect(actual.statusCode).toBe(expected.statusCode);
        for (const header of [
          'content-security-policy',
          'strict-transport-security',
          'referrer-policy',
          'x-content-type-options',
          'x-frame-options',
        ]) {
          expect(`${header}: ${actual.headers[header]}`).toBe(`${header}: ${expected.headers[header]}`);
        }
      }
    } finally {
      await e2eApp?.close();
      delete process.env.MEMOIRLY_E2E_TEST_MODE;
    }
  });
});
