import * as opaque from '@serenity-kit/opaque';
import {
  decryptStringWith,
  encryptStringWith,
  setDefaultCryptoProvider,
  unlockVaultWith,
  type VaultEnvelope,
} from '@memoirly/crypto';
import { createNodeProvider } from '@memoirly/crypto/node-provider';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const username = process.env.DRILL_USERNAME ?? 'backupdrill';
const password = process.env.DRILL_PASSWORD ?? 'backup-drill-password-123';
const plaintext = 'backup drill entry';
const provider = createNodeProvider();
setDefaultCryptoProvider(provider);

async function nativeLogin(app: Awaited<ReturnType<typeof buildApp>>) {
  const start = opaque.client.startLogin({ password });
  const first = await app.inject({
    method: 'POST',
    url: '/api/auth/login/start',
    headers: { 'x-client-type': 'native' },
    payload: { username, startLoginRequest: start.startLoginRequest, clientType: 'native' },
  });
  if (first.statusCode !== 200) throw new Error(`login start failed: ${first.body}`);
  const result = opaque.client.finishLogin({
    clientLoginState: start.clientLoginState,
    loginResponse: first.json().loginResponse,
    password,
  });
  if (!result) throw new Error('OPAQUE login failed');
  const finish = await app.inject({
    method: 'POST',
    url: '/api/auth/login/finish',
    headers: { 'x-client-type': 'native' },
    payload: { loginId: first.json().loginId, finishLoginRequest: result.finishLoginRequest },
  });
  if (finish.statusCode !== 200) throw new Error(`login finish failed: ${finish.body}`);
  return finish.json<{ accessToken: string }>().accessToken;
}

async function main() {
  await opaque.ready;
  const app = await buildApp(loadConfig());
  const mode = process.argv[2];

  if (mode === 'prepare') {
    const vault = await import('@memoirly/crypto').then((m) => m.createVaultWith(provider, password));
    const passwordReg = opaque.client.startRegistration({ password });
    const passwordStart = await app.inject({
      method: 'POST',
      url: '/api/auth/register/start',
      headers: { 'x-client-type': 'native' },
      payload: { username, registrationRequest: passwordReg.registrationRequest, clientType: 'native' },
    });
    if (passwordStart.statusCode === 409) {
      throw new Error(
        `Username "${username}" already exists. Use a fresh DRILL_USERNAME for prepare, or run verify against the existing drill user.`,
      );
    }
    if (passwordStart.statusCode !== 200) {
      throw new Error(`register/start failed (${passwordStart.statusCode}): ${passwordStart.body}`);
    }
    const passwordRecord = opaque.client.finishRegistration({
      clientRegistrationState: passwordReg.clientRegistrationState,
      registrationResponse: passwordStart.json().registrationResponse,
      password,
    });
    const recoveryReg = opaque.client.startRegistration({ password: vault.recoveryKey });
    const recoveryStart = await app.inject({
      method: 'POST',
      url: '/api/auth/register/start',
      headers: { 'x-client-type': 'native' },
      payload: { username, registrationRequest: recoveryReg.registrationRequest, kind: 'recovery', clientType: 'native' },
    });
    const recoveryRecord = opaque.client.finishRegistration({
      clientRegistrationState: recoveryReg.clientRegistrationState,
      registrationResponse: recoveryStart.json().registrationResponse,
      password: vault.recoveryKey,
    });
    const done = await app.inject({
      method: 'POST',
      url: '/api/auth/register/finish',
      headers: { 'x-client-type': 'native' },
      payload: {
        username,
        registrationRecord: passwordRecord.registrationRecord,
        recoveryRecord: recoveryRecord.registrationRecord,
        envelope: vault.envelope,
      },
    });
    if (done.statusCode !== 200) throw new Error(`register failed: ${done.body}`);
  }

  const token = await nativeLogin(app);

  if (mode === 'prepare') {
    const vault = await app.inject({
      method: 'GET',
      url: '/api/account/vault',
      headers: { authorization: `Bearer ${token}` },
    });
    const keys = await unlockVaultWith(provider, password, vault.json<{ envelope: VaultEnvelope }>().envelope);
    const contentCt = await encryptStringWith(provider, keys.content, plaintext);
    const date = '2026-11-29';
    const saved = await app.inject({
      method: 'PUT',
      url: `/api/entries/${date}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { contentCt, foodCt: null, formatVersion: 1 },
    });
    if (saved.statusCode !== 200) throw new Error(`save failed: ${saved.body}`);
    console.log(`PREPARED user=${username} date=${date}`);
  } else if (mode === 'verify') {
    const vault = await app.inject({
      method: 'GET',
      url: '/api/account/vault',
      headers: { authorization: `Bearer ${token}` },
    });
    const keys = await unlockVaultWith(provider, password, vault.json<{ envelope: VaultEnvelope }>().envelope);
    const entry = await app.inject({
      method: 'GET',
      url: '/api/entries/2026-11-29',
      headers: { authorization: `Bearer ${token}` },
    });
    const decrypted = await decryptStringWith(provider, keys.content, entry.json<{ contentCt: string }>().contentCt);
    console.log(`RESTORED_LOGIN=PASS DECRYPT=${decrypted === plaintext ? 'PASS' : 'FAIL'}`);
  } else {
    throw new Error('usage: backup-drill.ts prepare|verify');
  }
}

try {
  await main();
  process.exit(0);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
