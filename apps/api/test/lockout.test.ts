import * as opaque from '@serenity-kit/opaque';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { loginUser, makeClient, registerUser } from './helpers.js';

describe('account lockout', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    // Isolate lockout from the per-IP limiter so the two controls can be tested separately.
    process.env.DISABLE_RATE_LIMIT = '1';
    const cfg = loadConfig();
    app = await buildApp(cfg);
    await app.ready();
    await opaque.ready;
  });

  it('locks the account after three failed logins', async () => {
    const client = makeClient(app);
    const { username } = await registerUser(client, 'lockout-password-12345');

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await client.init();
      const login = opaque.client.startLogin({ password: 'wrong-password' });
      const start = await client.request<{ loginId: string; loginResponse: string }>(
        'POST',
        '/api/auth/login/start',
        { username, startLoginRequest: login.startLoginRequest, kind: 'password' },
      );
      await client.request('POST', '/api/auth/login/finish', {
        loginId: start.body.loginId,
        finishLoginRequest: 'bogus',
      });
    }

    await client.init();
    const locked = await client.request<{ error: string }>(
      'POST',
      '/api/auth/login/start',
      { username, startLoginRequest: 'x', kind: 'password' },
    );
    expect(locked.status).toBe(429);
    expect(locked.body.error).toContain('Too many failed logins');

    // A different account is unaffected by the lockout.
    const other = makeClient(app);
    const { username: otherUser } = await registerUser(other, 'other-password-12345');
    expect((await loginUser(other, otherUser, 'other-password-12345')).status).toBe(200);
  });
});
