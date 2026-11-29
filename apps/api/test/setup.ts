import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ready, server } from '@serenity-kit/opaque';
import { setDefaultCryptoProvider } from '@memoirly/crypto';
import { createNodeProvider } from '@memoirly/crypto/node-provider';

setDefaultCryptoProvider(createNodeProvider());

await ready;

process.env.DATABASE_URL ??=
  process.env.TEST_DATABASE_URL ?? 'postgres://memoirly:memoirly@127.0.0.1:5433/memoirly';
process.env.OPAQUE_SERVER_SETUP ??= server.createSetup();
process.env.SESSION_SECRET ??= 'x'.repeat(32);
process.env.NODE_ENV = 'test';
// Tests create many app instances; memory state keeps each one isolated.
process.env.STATE_STORE ??= 'memory';
process.env.OPAQUE_FINGERPRINT_FILE ??= join(tmpdir(), `memoirly-test-opaque-${randomUUID()}`);
// Keep test apps away from the production fingerprint row.
process.env.OPAQUE_FINGERPRINT_KEY ??= `test-${randomUUID()}`;
// Tests build production-mode apps with varying setups; allow that explicitly.
process.env.ALLOW_OPAQUE_SETUP_CHANGE ??= '1';
process.env.LOG_FILE ??= join(tmpdir(), `memoirly-test-${randomUUID()}.log`);
