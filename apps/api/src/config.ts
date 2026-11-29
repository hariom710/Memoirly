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
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = cleanEnv(env, {
    DATABASE_URL: url(),
    OPAQUE_SERVER_SETUP: str(),
    SESSION_SECRET: str(),
    PORT: num({ default: 3000 }),
    NODE_ENV: str({ choices: ['development', 'production', 'test'], default: 'development' }),
  });

  if (parsed.SESSION_SECRET.length < 32) {
    throw new Error('SESSION_SECRET must be at least 32 characters');
  }

  return {
    databaseUrl: parsed.DATABASE_URL,
    opaqueServerSetup: parsed.OPAQUE_SERVER_SETUP,
    sessionSecret: parsed.SESSION_SECRET,
    port: parsed.PORT,
    isProduction: parsed.NODE_ENV === 'production',
    rateLimitEnabled: env.DISABLE_RATE_LIMIT !== '1',
    stateStore:
      env.STATE_STORE === 'memory' || env.STATE_STORE === 'redis'
        ? env.STATE_STORE
        : 'postgres',
    redisUrl: env.REDIS_URL ?? 'redis://localhost:6379',
    webDist: env.WEB_DIST ?? fileURLToPath(new URL('../../web/dist', import.meta.url)),
  };
}
