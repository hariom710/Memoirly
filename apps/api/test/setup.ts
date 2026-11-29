import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ready, server } from '@serenity-kit/opaque';
import { setDefaultCryptoProvider } from '@memoirly/crypto';
import { createNodeProvider } from '@memoirly/crypto/node-provider';

setDefaultCryptoProvider(createNodeProvider());

await ready;

process.env.DATABASE_URL ??=
  process.env.TEST_DATABASE_URL ?? 'postgres://memoirly:memoirly@localhost:5432/memoirly';
process.env.OPAQUE_SERVER_SETUP ??= server.createSetup();
process.env.SESSION_SECRET ??= 'x'.repeat(32);
process.env.NODE_ENV = 'test';
// Tests create many app instances; memory state keeps each one isolated.
process.env.STATE_STORE ??= 'memory';
process.env.OPAQUE_FINGERPRINT_FILE ??= join(tmpdir(), `memoirly-test-opaque-${randomUUID()}`);
process.env.LOG_FILE ??= join(tmpdir(), `memoirly-test-${randomUUID()}.log`);
