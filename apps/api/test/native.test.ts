import { createHash } from 'node:crypto';
import * as opaque from '@serenity-kit/opaque';
import { encryptString } from '@memoirly/crypto';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { db } from '../src/db/index.js';
import { accessTokens } from '../src/db/schema.js';
import type { TokenPair } from '../src/lib/tokens.js';
import { loginUser, makeClient, registerUser } from './helpers.js';

type App = Awaited<ReturnType<typeof buildApp>>;
const config = loadConfig();
const password = 'native-session-password-123';
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

async function nativeLogin(app: App, username: string): Promise<TokenPair> {
  await opaque.ready;
  const client = makeClient(app);
  const login = opaque.client.startLogin({ password });
  const start = await client.request<{ loginId: string; loginResponse: string }>(
    'POST',
    '/api/auth/login/start',
    { username, startLoginRequest: login.startLoginRequest, clientType: 'native' },
    { 'x-client-type': 'native' },
  );
  expect(start.status).toBe(200);
  expect(start.body).not.toHaveProperty('accessToken');
  const result = opaque.client.finishLogin({
    clientLoginState: login.clientLoginState,
    loginResponse: start.body.loginResponse,
    password,
  });
  if (!result) throw new Error('OPAQUE login failed');
  const finish = await client.request<TokenPair>(
    'POST',
    '/api/auth/login/finish',
    { loginId: start.body.loginId, finishLoginRequest: result.finishLoginRequest },
    { 'x-client-type': 'native' },
  );
  expect(finish.status).toBe(200);
  return finish.body;
}

async function bearer(
  app: App,
  token: string,
  method: 'GET' | 'PUT' | 'POST' | 'DELETE',
  url: string,
  body?: unknown,
) {
  return app.inject({
    method,
    url,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    payload: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe('native bearer sessions', () => {
  let app: App;

  beforeAll(async () => {
    app = await buildApp(config);
    await app.ready();
  });

  it('works on /entries without CSRF and leaves the web cookie flow unchanged', async () => {
    const web = makeClient(app);
    const { username } = await registerUser(web, password);
    const webLogin = await loginUser(web, username, password);
    expect(webLogin.status).toBe(200);
    expect(webLogin.body).toEqual({ ok: true });
    expect([...web.jar.keys()]).toContain('sid');

    const tokens = await nativeLogin(app, username);
    expect(tokens.tokenType).toBe('Bearer');
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
      'encrypt',
      'decrypt',
    ]);
    const blob = await encryptString(key, 'native entry');
    const date = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    expect((await bearer(app, tokens.accessToken, 'PUT', `/api/entries/${date}`, {
      contentCt: blob,
      foodCt: null,
      formatVersion: 1,
    })).statusCode).toBe(200);
    const loaded = await bearer(app, tokens.accessToken, 'GET', `/api/entries/${date}`);
    expect(loaded.statusCode).toBe(200);
    expect(loaded.json().contentCt).toBe(blob);
  });

  it('rejects a missing or expired access token', async () => {
    const web = makeClient(app);
    const { username } = await registerUser(web, password);
    expect((await app.inject({ method: 'GET', url: '/api/entries' })).statusCode).toBe(401);

    const tokens = await nativeLogin(app, username);
    await db
      .update(accessTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(accessTokens.tokenHash, hashToken(tokens.accessToken)));
    expect((await bearer(app, tokens.accessToken, 'GET', '/api/entries')).statusCode).toBe(401);
  });

  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const web = makeClient(app);
    const { username } = await registerUser(web, password);
    const first = await nativeLogin(app, username);
    const client = makeClient(app);

    const rotated = await client.request<TokenPair>('POST', '/api/auth/refresh', {
      refreshToken: first.refreshToken,
    });
    expect(rotated.status).toBe(200);
    expect(rotated.body.refreshToken).not.toBe(first.refreshToken);
    expect((await bearer(app, first.accessToken, 'GET', '/api/entries')).statusCode).toBe(401);
    expect((await bearer(app, rotated.body.accessToken, 'GET', '/api/entries')).statusCode).toBe(200);

    const reuse = await client.request<{ error: string }>('POST', '/api/auth/refresh', {
      refreshToken: first.refreshToken,
    });
    expect(reuse.status).toBe(401);
    expect(reuse.body.error).toContain('reuse');
    expect((await bearer(app, rotated.body.accessToken, 'GET', '/api/entries')).statusCode).toBe(401);
  });

  it('revokes both tokens on logout', async () => {
    const web = makeClient(app);
    const { username } = await registerUser(web, password);
    const tokens = await nativeLogin(app, username);
    const client = makeClient(app);
    const logout = await client.request<{ ok: boolean }>(
      'POST',
      '/api/auth/logout',
      undefined,
      { authorization: `Bearer ${tokens.accessToken}` },
    );
    expect(logout.status).toBe(200);
    expect((await bearer(app, tokens.accessToken, 'GET', '/api/entries')).statusCode).toBe(401);
    expect((await client.request('POST', '/api/auth/refresh', {
      refreshToken: tokens.refreshToken,
    })).status).toBe(401);
  });
});
