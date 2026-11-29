import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import {
  decryptStringWith,
  encryptStringWith,
  fromBase64Url,
  toBase64Url,
  type CryptoProvider,
  type SessionKeys,
} from '@memoirly/crypto';

const DEVICE_KEY = 'memoirly.deviceKey';
const WRAPPED_KEYS = 'memoirly.wrappedKeys';

/** Strongest available SecureStore protection for the device-bound key and wrapped keys. */
const deviceOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  requireAuthentication: true,
  authenticationPrompt: 'Confirm it is you to unlock Memoirly',
};

export async function biometricsEnrolled(): Promise<boolean> {
  const available = await LocalAuthentication.hasHardwareAsync();
  const enrolled = await LocalAuthentication.isEnrolledAsync();
  return available && enrolled && SecureStore.canUseBiometricAuthentication();
}

/** Device-bound key only; the password is never stored and never replaced. */
export async function enableBiometricKeys(
  provider: CryptoProvider,
  keys: SessionKeys | null,
): Promise<void> {
  if (!keys || !(await biometricsEnrolled())) return;
  let raw = await SecureStore.getItemAsync(DEVICE_KEY, deviceOptions);
  if (!raw) {
    raw = toBase64Url(provider.randomBytes(32));
    await SecureStore.setItemAsync(DEVICE_KEY, raw, deviceOptions);
  }
  const key = await provider.importAesGcmKey(fromBase64Url(raw), false);
  const wrapped = await encryptStringWith(provider, key, JSON.stringify(keys));
  await SecureStore.setItemAsync(WRAPPED_KEYS, wrapped, deviceOptions);
}

/**
 * Returns null when biometrics are absent, changed, cancelled, or the stored key is invalid —
 * the caller must then fall back to the password-derived key.
 */
export async function biometricUnlock(
  provider: CryptoProvider,
): Promise<SessionKeys | null> {
  if (!(await biometricsEnrolled())) return null;
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: 'Unlock Memoirly',
    fallbackLabel: 'Use password',
  });
  if (!result.success) return null;
  try {
    const raw = await SecureStore.getItemAsync(DEVICE_KEY, deviceOptions);
    const wrapped = await SecureStore.getItemAsync(WRAPPED_KEYS, deviceOptions);
    if (!raw || !wrapped) return null;
    const key = await provider.importAesGcmKey(fromBase64Url(raw), false);
    return JSON.parse(await decryptStringWith(provider, key, wrapped)) as SessionKeys;
  } catch {
    await SecureStore.deleteItemAsync(WRAPPED_KEYS, deviceOptions);
    await SecureStore.deleteItemAsync(DEVICE_KEY, deviceOptions);
    return null;
  }
}

export async function disableBiometrics(): Promise<void> {
  await SecureStore.deleteItemAsync(WRAPPED_KEYS, deviceOptions);
  await SecureStore.deleteItemAsync(DEVICE_KEY, deviceOptions);
}
