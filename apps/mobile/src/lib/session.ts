import * as SecureStore from 'expo-secure-store';

const REFRESH_KEY = 'memoirly.refresh';

/** Only the rotating refresh token is persisted, in Keychain/Keystore. */
export const sessionStore = {
  saveRefresh: (token: string) => SecureStore.setItemAsync(REFRESH_KEY, token),
  loadRefresh: () => SecureStore.getItemAsync(REFRESH_KEY),
  clearRefresh: () => SecureStore.deleteItemAsync(REFRESH_KEY),
};
