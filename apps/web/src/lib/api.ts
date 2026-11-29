const base = import.meta.env.VITE_API_URL ?? '/api';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let csrfToken: string | null = null;

async function getCsrf(): Promise<string> {
  if (csrfToken) return csrfToken;
  const response = await fetch(`${base}/csrf`, { credentials: 'include' });
  if (!response.ok) throw new ApiError(response.status, 'Could not start a secure session');
  csrfToken = (await response.json() as { token: string }).token;
  return csrfToken;
}

async function request<T>(path: string, init: RequestInit): Promise<{ data: T; etag?: string }> {
  const method = init.method ?? 'GET';
  const headers = new Headers(init.headers);
  if (method !== 'GET' && method !== 'HEAD') {
    headers.set('x-csrf-token', await getCsrf());
  }
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${base}${path}`, {
    ...init,
    method,
    headers,
    credentials: 'include',
  });
  if (!response.ok) {
    if (response.status === 403) csrfToken = null;
    const body = await response.json().catch(() => ({ error: 'Request failed' })) as { error?: string };
    throw new ApiError(response.status, body.error ?? `Request failed (${response.status})`);
  }
  const data = response.status === 204 ? (undefined as T) : await response.json() as T;
  return { data, etag: response.headers.get('etag') ?? undefined };
}

export const api = <T>(path: string, init: RequestInit = {}): Promise<T> =>
  request<T>(path, init).then((result) => result.data);

export const apiWithMeta = <T>(path: string, init: RequestInit = {}) => request<T>(path, init);

export const post = <T>(path: string, body: unknown) =>
  api<T>(path, { method: 'POST', body: JSON.stringify(body) });

export const put = <T>(path: string, body: unknown, ifMatch?: string) =>
  apiWithMeta<T>(path, {
    method: 'PUT',
    headers: ifMatch ? { 'If-Match': ifMatch } : undefined,
    body: JSON.stringify(body),
  });
