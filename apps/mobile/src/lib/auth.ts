import * as opaque from '@serenity-kit/opaque';
import {
  createVault,
  rewrapVault,
  unlockVault,
  unlockWithRecovery,
  type SessionKeys,
} from './crypto/index.js';
import { api } from './api.js';
import type { TokenPair } from '@memoirly/shared';

export async function register(username: string, password: string): Promise<string> {
  await opaque.ready;
  const vault = await createVault(password);

  const passwordReg = opaque.client.startRegistration({ password });
  const passwordStart = await api.registerStart(username, passwordReg.registrationRequest, 'password');
  const passwordRecord = opaque.client.finishRegistration({
    clientRegistrationState: passwordReg.clientRegistrationState,
    registrationResponse: passwordStart.registrationResponse,
    password,
  });

  const recoveryReg = opaque.client.startRegistration({ password: vault.recoveryKey });
  const recoveryStart = await api.registerStart(username, recoveryReg.registrationRequest, 'recovery');
  const recoveryRecord = opaque.client.finishRegistration({
    clientRegistrationState: recoveryReg.clientRegistrationState,
    registrationResponse: recoveryStart.registrationResponse,
    password: vault.recoveryKey,
  });

  await api.registerFinish(
    username,
    passwordRecord.registrationRecord,
    recoveryRecord.registrationRecord,
    vault.envelope,
  );
  return vault.recoveryKey;
}

export async function login(
  username: string,
  password: string,
  recoveryKey?: string,
): Promise<TokenPair> {
  await opaque.ready;
  const secret = recoveryKey ?? password;
  const start = opaque.client.startLogin({ password: secret });
  const first = await api.loginStart(username, start.startLoginRequest, recoveryKey ? 'recovery' : 'password');
  const result = opaque.client.finishLogin({
    clientLoginState: start.clientLoginState,
    loginResponse: first.loginResponse,
    password: secret,
  });
  if (!result) throw new Error('Invalid credentials');
  return api.loginFinish(first.loginId, result.finishLoginRequest);
}

export async function unlock(
  token: string,
  password: string,
  recoveryKey?: string,
): Promise<SessionKeys> {
  const vault = await api.vault(token);
  return recoveryKey
    ? unlockWithRecovery(recoveryKey, vault.envelope)
    : unlockVault(password, vault.envelope);
}

async function rotateAuthRecord(
  token: string,
  secret: string,
  kind: 'password' | 'recovery',
): Promise<void> {
  const registration = opaque.client.startRegistration({ password: secret });
  const { registrationResponse } = await api.authRecordStart(
    token,
    registration.registrationRequest,
    kind,
  );
  const { registrationRecord } = opaque.client.finishRegistration({
    clientRegistrationState: registration.clientRegistrationState,
    registrationResponse,
    password: secret,
  });
  await api.authRecord(token, registrationRecord, kind);
}

export async function changePassword(
  token: string,
  currentPassword: string,
  nextPassword: string,
): Promise<SessionKeys> {
  const vault = await api.vault(token);
  const result = await rewrapVault(currentPassword, nextPassword, vault.envelope);
  await api.changePassword(token, result.envelope.wrappedDek, result.envelope);
  await rotateAuthRecord(token, nextPassword, 'password');
  return result.keys;
}
