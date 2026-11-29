import { cleanEnv, num, str, url } from 'envalid';

export interface Config {
  databaseUrl: string;
  opaqueServerSetup: string;
  sessionSecret: string;
  port: number;
  isProduction: boolean;
  rateLimitEnabled: boolean;
  stateStore: 'memory' | 'postgres';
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
    stateStore: env.STATE_STORE === 'postgres' ? 'postgres' : 'memory',
  };
}
