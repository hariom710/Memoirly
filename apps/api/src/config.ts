import { cleanEnv, num, str, url } from 'envalid';
import { fileURLToPath } from 'node:url';
import { loadDotEnv } from './lib/load-dotenv.js';

loadDotEnv();

export interface Config {
  databaseUrl: string;
  opaqueServerSetup: string;
  sessionSecret: string;
  port: number;
  isProduction: boolean;
  rateLimitEnabled: boolean;
  stateStore: 'memory' | 'postgres' | 'redis';
  redisUrl: string;
  webDist: string;
  trustProxyHops: number;
  trustedProxies: string[];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = cleanEnv(
    env,
    {
      DATABASE_URL: url(),
      OPAQUE_SERVER_SETUP: str(),
      SESSION_SECRET: str(),
      PORT: num({ default: 3000 }),
      NODE_ENV: str({ choices: ['development', 'production', 'test'], default: 'development' }),
    },
    {
      reporter(options) {
        const errors = Object.values(options.errors);
        if (errors.length === 0) return;
        throw new Error(
          `Invalid environment configuration: ${errors.map((error) => `${error.name}: ${error.message}`).join('; ')}`,
        );
      },
    },
  );

  if (parsed.SESSION_SECRET.length < 32) {
    throw new Error('SESSION_SECRET must be at least 32 characters');
  }
  if (parsed.NODE_ENV === 'production' && /replace-with|example|changeme/i.test(parsed.SESSION_SECRET)) {
    throw new Error('SESSION_SECRET is still a placeholder value');
  }
  if (parsed.NODE_ENV === 'production' && /replace-with|example|changeme/i.test(parsed.OPAQUE_SERVER_SETUP)) {
    throw new Error('OPAQUE_SERVER_SETUP is still a placeholder value');
  }
  if (parsed.OPAQUE_SERVER_SETUP.trim().length === 0) {
    throw new Error('OPAQUE_SERVER_SETUP must be set to a non-empty server setup string');
  }

  const isProduction = parsed.NODE_ENV === 'production';
  // A test-only mode can never be combined with a real production environment.
  if (isProduction && env.MEMOIRLY_E2E_TEST_MODE === '1') {
    throw new Error('MEMOIRLY_E2E_TEST_MODE cannot be used when NODE_ENV=production');
  }
  // Test-only escape hatch; it must never weaken a real production deployment.
  if (isProduction && env.DISABLE_RATE_LIMIT === '1') {
    throw new Error('DISABLE_RATE_LIMIT cannot be used when NODE_ENV=production');
  }
  const stateStore =
    env.STATE_STORE === 'memory' || env.STATE_STORE === 'redis' ? env.STATE_STORE : 'postgres';
  if (isProduction && stateStore === 'memory' && env.ALLOW_MEMORY_STATE_STORE_IN_PRODUCTION !== '1') {
    throw new Error(
      'STATE_STORE=memory is not allowed when NODE_ENV=production; use the default postgres store',
    );
  }
  if (isProduction && stateStore === 'redis' && !env.REDIS_URL) {
    throw new Error('REDIS_URL must be set explicitly when STATE_STORE=redis in production');
  }

  // Explicit proxy trust: 0 means ignore X-Forwarded-For entirely.
  const proxySetting = (env.TRUST_PROXY_HOPS ?? '0').trim();
  const trustProxyHops = /^\d+$/.test(proxySetting) ? Number(proxySetting) : 0;
  const trustedProxies = /^\d+$/.test(proxySetting)
    ? []
    : proxySetting.split(',').map((part) => part.trim()).filter(Boolean);
  if (!Number.isFinite(trustProxyHops) || trustProxyHops < 0) {
    throw new Error('TRUST_PROXY_HOPS must be a non-negative number or a comma-separated address list');
  }

  return {
    databaseUrl: parsed.DATABASE_URL,
    opaqueServerSetup: parsed.OPAQUE_SERVER_SETUP,
    sessionSecret: parsed.SESSION_SECRET,
    port: parsed.PORT,
    isProduction,
    // Belt and braces: even if the env guard is bypassed, production always has limits on.
    rateLimitEnabled: isProduction || env.DISABLE_RATE_LIMIT !== '1',
    stateStore,
    redisUrl: env.REDIS_URL ?? 'redis://localhost:6379',
    webDist: env.WEB_DIST ?? fileURLToPath(new URL('../../web/dist', import.meta.url)),
    trustProxyHops,
    trustedProxies,
  };
}
