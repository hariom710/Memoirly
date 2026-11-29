import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import {
  decryptStringWith,
  encryptStringWith,
  fromBase64Url,
  toBase64Url,
  type CryptoProvider,
} from '@memoirly/crypto';
import type { SessionKeys } from '@memoirly/crypto';

const DEVICE_KEY = 'memoirly.deviceKey';
const WRAPPED_KEYS = 'memoirly.wrappedKeys';

const options = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export async function biometricsEnrolled(): Promise<boolean> {
  const available = await LocalAuthentication.hasHardwareAsync();
  const enrolled = await LocalAuthentication.isEnrolledAsync();
  return available && enrolled;
}

/** Device-bound key only; the password is never stored and never replaced. */
export async function enableBiometricKeys(
  provider: CryptoProvider,
  keys: SessionKeys | null,
): Promise<void> {
  if (!keys || !(await biometricsEnrolled())) return;
  let raw = await SecureStore.getItemAsync(DEVICE_KEY, options);
  if (!raw) {
    raw = toBase64Url(provider.randomBytes(32));
    await SecureStore.setItemAsync(DEVICE_KEY, raw, options);
  }
  const key = await provider.importAesGcmKey(fromBase64Url(raw), false);
  const wrapped = await encryptStringWith(provider, key, JSON.stringify(keys));
  await SecureStore.setItemAsync(WRAPPED_KEYS, wrapped, options);
}

/** Returns null when biometrics are absent, changed, or cancelled — caller falls back to password. */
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
    const raw = await SecureStore.getItemAsync(DEVICE_KEY, options);
    const wrapped = await SecureStore.getItemAsync(WRAPPED_KEYS, options);
    if (!raw || !wrapped) return null;
    const key = await provider.importAesGcmKey(fromBase64Url(raw), false);
    return JSON.parse(await decryptStringWith(provider, key, wrapped)) as SessionKeys;
  } catch {
    await SecureStore.deleteItemAsync(WRAPPED_KEYS, options);
    return null;
  }
}

export async function disableBiometrics(): Promise<void> {
  await SecureStore.deleteItemAsync(WRAPPED_KEYS, options);
  await SecureStore.deleteItemAsync(DEVICE_KEY, options);
}
