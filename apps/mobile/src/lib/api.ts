import type { VaultEnvelope } from '@memoirly/crypto';
import type { TokenPair } from '@memoirly/shared';

const base = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';
const environment = process.env.EXPO_PUBLIC_ENV ?? 'development';
if (environment !== 'development' && !base.startsWith('https://')) {
  throw new Error('EXPO_PUBLIC_API_URL must be HTTPS outside development');
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  token?: string;
  nativeAuth?: boolean;
  ifMatch?: string;
}

export async function request<T>(path: string, options: Options = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.nativeAuth) headers['x-client-type'] = 'native';
  if (options.ifMatch) headers['if-match'] = options.ifMatch;
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: 'Request failed' })) as { error?: string };
    throw new ApiError(response.status, body.error ?? `Request failed (${response.status})`);
  }
  return response.status === 204 ? (undefined as T) : response.json() as Promise<T>;
}

export interface Entry {
  date: string;
  contentCt: string;
  foodCt: string | null;
  formatVersion: number;
  version: number;
  updatedAt: string;
}

export const api = {
  registerStart: (username: string, registrationRequest: string, kind: 'password' | 'recovery') =>
    request<{ registrationResponse: string }>('/api/auth/register/start', {
      method: 'POST',
      nativeAuth: true,
      body: { username, registrationRequest, kind, clientType: 'native' },
    }),
  registerFinish: (
    username: string,
    registrationRecord: string,
    recoveryRecord: string,
    envelope: VaultEnvelope,
  ) =>
    request<{ ok: true }>('/api/auth/register/finish', {
      method: 'POST',
      nativeAuth: true,
      body: { username, registrationRecord, recoveryRecord, envelope, clientType: 'native' },
    }),
  loginStart: (username: string, startLoginRequest: string, kind: 'password' | 'recovery') =>
    request<{ loginId: string; loginResponse: string }>('/api/auth/login/start', {
      method: 'POST',
      nativeAuth: true,
      body: { username, startLoginRequest, kind, clientType: 'native' },
    }),
  loginFinish: (loginId: string, finishLoginRequest: string) =>
    request<TokenPair>('/api/auth/login/finish', {
      method: 'POST',
      nativeAuth: true,
      body: { loginId, finishLoginRequest },
    }),
  refresh: (refreshToken: string) =>
    request<TokenPair>('/api/auth/refresh', { method: 'POST', body: { refreshToken } }),
  logout: (accessToken: string) =>
    request<{ ok: true }>('/api/auth/logout', { method: 'POST', token: accessToken }),
  vault: (token: string) =>
    request<{ username: string; envelope: VaultEnvelope }>('/api/account/vault', { token }),
  dates: (token: string) => request<{ dates: string[] }>('/api/entries', { token }),
  entry: (token: string, date: string) => request<Entry>(`/api/entries/${date}`, { token }),
  putEntry: (token: string, date: string, body: Omit<Entry, 'date' | 'version' | 'updatedAt'>, version?: number) =>
    request<Entry>(`/api/entries/${date}`, {
      method: 'PUT',
      token,
      body,
      ifMatch: version ? `"${version}"` : undefined,
    }),
  deleteEntry: (token: string, date: string) =>
    request<void>(`/api/entries/${date}`, { method: 'DELETE', token }),
  authRecordStart: (token: string, registrationRequest: string, kind: 'password' | 'recovery') =>
    request<{ registrationResponse: string }>('/api/account/auth-record/start', {
      method: 'POST',
      token,
      body: { registrationRequest, kind },
    }),
  authRecord: (token: string, registrationRecord: string, kind: 'password' | 'recovery') =>
    request<{ ok: true }>('/api/account/auth-record', {
      method: 'PUT',
      token,
      body: { registrationRecord, kind },
    }),
  changePassword: (token: string, wrappedDek: string, envelope: VaultEnvelope) =>
    request<{ ok: true }>('/api/account/password', {
      method: 'PUT',
      token,
      body: { wrappedDek, envelope },
    }),
  export: (token: string) =>
    request<{ username: string; envelope: VaultEnvelope; entries: Entry[] }>('/api/account/export', { token }),
};
