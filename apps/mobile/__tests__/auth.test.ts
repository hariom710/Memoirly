jest.mock('@serenity-kit/opaque', () => ({
  ready: Promise.resolve(),
  client: {
    startRegistration: () => ({ clientRegistrationState: 'state', registrationRequest: 'request' }),
    finishRegistration: () => ({ registrationRecord: 'record' }),
    startLogin: () => ({ clientLoginState: 'state', startLoginRequest: 'request' }),
    finishLogin: () => ({ finishLoginRequest: 'finish' }),
  },
}));

jest.mock('../src/lib/crypto/index.js', () => ({
  createVault: async () => ({ recoveryKey: 'RECOVERY-KEY', envelope: { kdf: {}, wrappedDek: 'x', wrappedDekRecovery: 'y' } }),
  unlockVault: async () => ({ content: 'content-key' }),
  unlockWithRecovery: async () => ({ content: 'recovery-key' }),
}));

jest.mock('../src/lib/api.js', () => ({
  api: {
    registerStart: jest.fn(async () => ({ registrationResponse: 'response' })),
    registerFinish: jest.fn(async () => ({ ok: true })),
    loginStart: jest.fn(async () => ({ loginId: 'id', loginResponse: 'response' })),
    loginFinish: jest.fn(async () => ({ accessToken: 'access', refreshToken: 'refresh', tokenType: 'Bearer', expiresIn: 900 })),
    vault: jest.fn(async () => ({ username: 'user', envelope: {} })),
  },
}));

import { login, register, unlock } from '../src/lib/auth.js';

describe('native auth', () => {
  it('registers and returns the one-time recovery key', async () => {
    expect(await register('user', 'a-long-password-123')).toBe('RECOVERY-KEY');
  });

  it('logs in through OPAQUE and returns bearer tokens', async () => {
    expect(await login('user', 'a-long-password-123')).toMatchObject({ accessToken: 'access' });
  });

  it('unlocks with the password or the recovery key', async () => {
    expect(await unlock('access', 'a-long-password-123')).toEqual({ content: 'content-key' });
    expect(await unlock('access', '', 'RECOVERY-KEY')).toEqual({ content: 'recovery-key' });
  });
});
