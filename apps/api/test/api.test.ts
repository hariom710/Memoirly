import { beforeAll, describe, expect, it } from 'vitest';
import { server } from '@serenity-kit/opaque';
import { buildApp } from '../src/app.js';
import type { Config } from '../src/config.js';

const config: Config = {
  databaseUrl: 'postgres://postgres:postgres@localhost:5432/memoirly',
  opaqueServerSetup: server.createSetup(),
  sessionSecret: 'x'.repeat(32),
  corsOrigin: 'http://localhost:5173',
  port: 3000,
  isProduction: false,
};

describe('API', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    app = await buildApp(config);
    await app.ready();
  });

  it('serves a health check', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
  });

  it('issues a CSRF token and cookie', async () => {
    const response = await app.inject({ method: 'GET', url: '/csrf' });
    expect(response.statusCode).toBe(200);
    expect(response.json().token).toBeTypeOf('string');
    expect(response.cookies.some((cookie) => cookie.name === 'csrf')).toBe(true);
  });

  it('rejects invalid registration input before touching the database', async () => {
    const tokenResponse = await app.inject({ method: 'GET', url: '/csrf' });
    const token = tokenResponse.json().token as string;
    const cookie = tokenResponse.cookies.find((entry) => entry.name === 'csrf')!.value;
    const response = await app.inject({
      method: 'POST',
      url: '/auth/register/start',
      headers: { 'x-csrf-token': token, cookie: `csrf=${cookie}` },
      payload: { username: 'x', registrationRequest: '' },
    });
    expect(response.statusCode).toBe(400);
  });

  it('requires a CSRF token for writes', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/logout',
    });
    expect([400, 403]).toContain(response.statusCode);
  });
});
