import { ready, server } from '@serenity-kit/opaque';

await ready;

process.env.DATABASE_URL ??=
  process.env.TEST_DATABASE_URL ?? 'postgres://memoirly:memoirly@localhost:5432/memoirly';
process.env.OPAQUE_SERVER_SETUP ??= server.createSetup();
process.env.SESSION_SECRET ??= 'x'.repeat(32);
process.env.NODE_ENV = 'test';
