import { cleanEnv, num, str, url } from 'envalid';

export interface Config {
  databaseUrl: string;
  opaqueServerSetup: string;
  sessionSecret: string;
  corsOrigin: string;
  port: number;
  isProduction: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = cleanEnv(env, {
    DATABASE_URL: url(),
    OPAQUE_SERVER_SETUP: str(),
    SESSION_SECRET: str(),
    CORS_ORIGIN: str({ default: 'http://localhost:5173' }),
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
    corsOrigin: parsed.CORS_ORIGIN,
    port: parsed.PORT,
    isProduction: parsed.NODE_ENV === 'production',
  };
}
