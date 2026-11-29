import { randomUUID } from 'node:crypto';
import * as opaque from '@serenity-kit/opaque';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { makeClient, registerUser } from './helpers.js';

type App = Awaited<ReturnType<typeof buildApp>>;
const password = 'throttle-test-password-123';
const previousDisableRateLimit = process.env.DISABLE_RATE_LIMIT;

const headers = { 'x-client-type': 'native' };

async function attempt(app: App, username: string, ip: string, secret: string) {
  const login = opaque.client.startLogin({ password: secret });
  const start = await app.inject({
    method: 'POST',
    url: '/api/auth/login/start',
    remoteAddress: ip,
    headers,
    payload: { username, startLoginRequest: login.startLoginRequest, clientType: 'native' },
  });
  if (start.statusCode !== 200) return start;
  const result = opaque.client.finishLogin({
    clientLoginState: login.clientLoginState,
    loginResponse: start.json().loginResponse,
    password: secret,
  });
  // Always POST the finish step: the server must see the failure, even when the
  // client-side OPAQUE verification returns null for a wrong password.
  const finishRequest = result?.finishLoginRequest ?? 'bogus';
  return app.inject({
    method: 'POST',
    url: '/api/auth/login/finish',
    remoteAddress: ip,
    headers,
    payload: { loginId: start.json().loginId, finishLoginRequest: finishRequest },
  });
}

const bad = (app: App, username: string, ip: string) =>
  attempt(app, username, ip, 'definitely-wrong-password');
const good = (app: App, username: string, ip: string) => attempt(app, username, ip, password);

describe('account + client throttling', () => {
  let app: App;

  beforeAll(async () => {
    // Isolate the account/IP throttle from the per-IP request limiter.
    process.env.DISABLE_RATE_LIMIT = '1';
    app = await buildApp(loadConfig());
    await app.ready();
    await opaque.ready;
  });

  afterAll(async () => {
    await app.close();
    if (previousDisableRateLimit === undefined) delete process.env.DISABLE_RATE_LIMIT;
    else process.env.DISABLE_RATE_LIMIT = previousDisableRateLimit;
  });

  it('throttles one attacker IP without blocking the owner from another IP', async () => {
    const client = makeClient(app);
    const { username } = await registerUser(client, password);
    expect((await bad(app, username, '10.1.0.1')).statusCode).toBe(401);
    const blocked = await bad(app, username, '10.1.0.1');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toEqual({ error: 'Too many attempts — try again later' });
    expect(blocked.headers['retry-after']).toBeDefined();
    expect((await good(app, username, '10.2.0.2')).statusCode).toBe(200);
  });

  it('lets the owner back in after the backoff expires', async () => {
    const client = makeClient(app);
    const { username } = await registerUser(client, password);
    expect((await bad(app, username, '10.3.0.3')).statusCode).toBe(401);
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    expect((await good(app, username, '10.3.0.3')).statusCode).toBe(200);
  });

  it('treats an unknown username exactly like a known one', async () => {
    const unknown = `ghost${randomUUID().slice(0, 8)}`;
    const client = makeClient(app);
    const { username } = await registerUser(client, password);
    for (const name of [username, unknown]) {
      expect((await bad(app, name, `10.4.0.${name === username ? 1 : 2}`)).statusCode).toBe(401);
      const blocked = await bad(app, name, `10.4.0.${name === username ? 1 : 2}`);
      expect(blocked.statusCode).toBe(429);
      expect(blocked.json()).toEqual({ error: 'Too many attempts — try again later' });
      expect(blocked.headers['retry-after']).toBeDefined();
    }
  });
});
