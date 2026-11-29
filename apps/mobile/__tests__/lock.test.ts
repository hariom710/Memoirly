import { getCryptoProvider } from '@memoirly/crypto';
import { biometricsEnrolled, biometricUnlock } from '../src/lib/biometric.js';
import { useSession } from '../src/lib/store.js';

describe('lock and unlock', () => {
  it('clears keys and access token from memory on lock', () => {
    useSession.getState().setSession('user', 'access', { content: 'k', food: 'f', metadata: 'm' });
    expect(useSession.getState().keys).not.toBeNull();
    useSession.getState().lock();
    expect(useSession.getState().keys).toBeNull();
    expect(useSession.getState().accessToken).toBeNull();
  });

  it('falls back to password when biometrics are not enrolled', async () => {
    expect(await biometricsEnrolled()).toBe(false);
    expect(await biometricUnlock(getCryptoProvider())).toBeNull();
  });
});
