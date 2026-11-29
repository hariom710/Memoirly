import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { server } from '@serenity-kit/opaque';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashSessionId } from '../src/lib/session.js';
import type { Config } from '../src/config.js';

const config: Config = {
  databaseUrl: process.env.DATABASE_URL ?? '',
  opaqueServerSetup: server.createSetup(),
  sessionSecret: 'x'.repeat(32),
  port: 3000,
  isProduction: false,
  rateLimitEnabled: true,
  stateStore: 'memory',
  redisUrl: 'redis://localhost:6379',
  webDist: '',
  trustProxyHops: 0,
  trustedProxies: [],
};

describe('API routing', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    app = await buildApp(config);
    await app.ready();
  });

  it('serves a health check outside the API prefix', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
  });

  it('issues a CSRF token and cookie under /api', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/csrf' });
    expect(response.statusCode).toBe(200);
    expect(response.json().token).toBeTypeOf('string');
    expect(response.cookies.some((cookie) => cookie.name === 'csrf')).toBe(true);
  });

  it('rejects invalid registration input before touching the database', async () => {
    const tokenResponse = await app.inject({ method: 'GET', url: '/api/csrf' });
    const token = tokenResponse.json().token as string;
    const cookie = tokenResponse.cookies.find((entry) => entry.name === 'csrf')!.value;
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register/start',
      headers: { 'x-csrf-token': token, cookie: `csrf=${cookie}` },
      payload: { username: 'x', registrationRequest: '' },
    });
    expect(response.statusCode).toBe(400);
  });

  it('requires a CSRF token for writes', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
    });
    expect([400, 403]).toContain(response.statusCode);
  });

  it('returns JSON 404 for unknown API routes', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/does-not-exist' });
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.json()).toEqual({ error: 'Not found' });
  });
});

describe('session secrets', () => {
  it('uses SESSION_SECRET as an HMAC key, not a bare hash', () => {
    const id = 'a-random-session-id';
    expect(hashSessionId(id)).toBe(hashSessionId(id));
    expect(hashSessionId(id)).not.toBe(createHash('sha256').update(id).digest('hex'));
  });
});

describe('production static hosting', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  const dist = mkdtempSync(join(tmpdir(), 'memoirly-web-'));

  beforeAll(async () => {
    mkdirSync(join(dist, 'assets'), { recursive: true });
    writeFileSync(join(dist, 'index.html'), '<html><body><div id="root"></div></body></html>');
    writeFileSync(join(dist, 'sw.js'), '// service worker fixture');
    writeFileSync(join(dist, 'assets', 'index-test.js'), '// hashed asset fixture');
    app = await buildApp({ ...config, isProduction: true, webDist: dist });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    rmSync(dist, { recursive: true, force: true });
  });

  it('serves the SPA with no-cache on / and deep links', async () => {
    for (const url of ['/', '/settings', '/recovery']) {
      const response = await app.inject({ method: 'GET', url });
      expect(response.statusCode).toBe(200);
      expect(response.body).toContain('<div id="root"></div>');
      expect(response.headers['cache-control']).toBe('no-cache');
    }
  });

  it('serves hashed assets with immutable caching', async () => {
    const file = readdirSync(join(dist, 'assets')).find(
      (name) => name.startsWith('index-') && name.endsWith('.js'),
    );
    expect(file).toBeDefined();
    const response = await app.inject({ method: 'GET', url: `/assets/${file}` });
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('does not cache the service worker', async () => {
    const response = await app.inject({ method: 'GET', url: '/sw.js' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-cache');
  });

  it('keeps a strict CSP that permits WASM and workers but no inline scripts', async () => {
    const csp = (await app.inject({ method: 'GET', url: '/' })).headers['content-security-policy'] as string;
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(csp).toContain("worker-src 'self'");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('emits HSTS and Strict+Secure cookies in production', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.headers['strict-transport-security']).toBeDefined();
    const csrf = await app.inject({ method: 'GET', url: '/api/csrf' });
    expect(csrf.headers['set-cookie']).toContain('SameSite=Strict');
    expect(csrf.headers['set-cookie']).toContain('Secure');
  });
});
