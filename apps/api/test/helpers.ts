import { randomUUID } from 'node:crypto';
import * as opaque from '@serenity-kit/opaque';
import { createVault, type CreatedVault } from '@memoirly/crypto';
import type { FastifyInstance } from 'fastify';

type Result<T> = { status: number; body: T; headers: Record<string, unknown> };

export function makeClient(app: FastifyInstance) {
  let csrf = '';
  const jar = new Map<string, string>();

  async function request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    body?: unknown,
    extra: Record<string, string> = {},
  ): Promise<Result<T>> {
    const headers: Record<string, string> = { ...extra };
    if (method !== 'GET') headers['x-csrf-token'] = csrf;
    if (jar.size > 0) {
      headers.cookie = [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    }
    if (body !== undefined) headers['content-type'] = 'application/json';

    const response = await app.inject({
      method,
      url,
      headers,
      payload: body === undefined ? undefined : JSON.stringify(body),
    });
    const rawCookies = response.headers['set-cookie'];
    const cookies = Array.isArray(rawCookies)
      ? rawCookies.map(String)
      : rawCookies
        ? [String(rawCookies)]
        : [];
    for (const raw of cookies) {
      const pair = raw.split(';')[0] ?? '';
      const separator = pair.indexOf('=');
      if (separator > 0) jar.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
    return {
      status: response.statusCode,
      body: response.body ? response.json<T>() : (undefined as T),
      headers: response.headers,
    };
  }

  async function init(): Promise<void> {
    const response = await request<{ token: string }>('GET', '/api/csrf');
    csrf = response.body.token;
  }

  return { request, init, jar };
}

export type Client = ReturnType<typeof makeClient>;

export async function registerUser(
  client: Client,
  password: string,
): Promise<{ username: string; vault: CreatedVault }> {
  await client.init();
  const username = `flow${randomUUID().slice(0, 8)}`;
  const vault = await createVault(password);
  const passwordReg = opaque.client.startRegistration({ password });
  const passwordStart = await client.request<{ registrationResponse: string }>(
    'POST',
    '/api/auth/register/start',
    { username, registrationRequest: passwordReg.registrationRequest },
  );
  const passwordRecord = opaque.client.finishRegistration({
    clientRegistrationState: passwordReg.clientRegistrationState,
    registrationResponse: passwordStart.body.registrationResponse,
    password,
  });
  const recoveryReg = opaque.client.startRegistration({ password: vault.recoveryKey });
  const recoveryStart = await client.request<{ registrationResponse: string }>(
    'POST',
    '/api/auth/register/start',
    { username, registrationRequest: recoveryReg.registrationRequest, kind: 'recovery' },
  );
  const recoveryRecord = opaque.client.finishRegistration({
    clientRegistrationState: recoveryReg.clientRegistrationState,
    registrationResponse: recoveryStart.body.registrationResponse,
    password: vault.recoveryKey,
  });

  const done = await client.request('POST', '/api/auth/register/finish', {
    username,
    registrationRecord: passwordRecord.registrationRecord,
    recoveryRecord: recoveryRecord.registrationRecord,
    envelope: vault.envelope,
  });
  if (done.status !== 200) throw new Error(`register failed: ${done.status}`);
  return { username, vault };
}

export async function loginUser(
  client: Client,
  username: string,
  password: string,
  kind: 'password' | 'recovery' = 'password',
): Promise<Result<{ ok?: boolean; error?: string }>> {
  await client.init();
  const start = opaque.client.startLogin({ password });
  const first = await client.request<{ loginId: string; loginResponse: string }>(
    'POST',
    '/api/auth/login/start',
    { username, startLoginRequest: start.startLoginRequest, kind },
  );
  if (first.status !== 200) {
    return { status: first.status, body: first.body as unknown as { error?: string }, headers: first.headers };
  }
  const result = opaque.client.finishLogin({
    clientLoginState: start.clientLoginState,
    loginResponse: first.body.loginResponse,
    password,
  });
  if (!result) return { status: 401, body: { error: 'Invalid credentials' }, headers: {} };
  return client.request('POST', '/api/auth/login/finish', {
    loginId: first.body.loginId,
    finishLoginRequest: result.finishLoginRequest,
  });
}
