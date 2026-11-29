global.__DEV__ = true;

const { setDefaultCryptoProvider } = require('@memoirly/crypto');
const { createNodeProvider } = require('@memoirly/crypto/node-provider');
setDefaultCryptoProvider(createNodeProvider());

jest.mock('react-native-libsodium', () => ({
  crypto_pwhash_SALTBYTES: 16,
  crypto_pwhash_ALG_ARGON2ID13: 2,
  crypto_pwhash: jest.fn(() => new Uint8Array(32)),
  randombytes_buf: (length) => new Uint8Array(length),
}));

jest.mock('react-native-quick-crypto', () => ({
  __esModule: true,
  default: {
    getRandomValues: (array) => array.fill(7),
    createCipheriv: () => ({ setAAD() {}, update: (v) => v, final: () => new Uint8Array(), getAuthTag: () => new Uint8Array(16) }),
    createDecipheriv: () => ({ setAAD() {}, setAuthTag() {}, update: (v) => v, final: () => new Uint8Array() }),
    hkdfSync: (_d, _i, _s, _info, length) => new ArrayBuffer(length),
  },
}));

jest.mock('expo-secure-store', () => {
  const values = new Map();
  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device',
    canUseBiometricAuthentication: () => false,
    setItemAsync: async (key, value) => { values.set(key, value); },
    getItemAsync: async (key) => values.get(key) ?? null,
    deleteItemAsync: async (key) => { values.delete(key); },
  };
});

jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: async () => false,
  isEnrolledAsync: async () => false,
  authenticateAsync: async () => ({ success: false }),
}));

jest.mock('expo-screen-capture', () => ({
  preventScreenCaptureAsync: async () => {},
  allowScreenCaptureAsync: async () => {},
}));

jest.mock('expo-notifications', () => ({
  requestPermissionsAsync: async () => ({ granted: false }),
  cancelAllScheduledNotificationsAsync: async () => {},
  scheduleNotificationAsync: async () => {},
  SchedulableNotificationTrigger: { CALENDAR: 'calendar' },
}));

jest.mock('expo-sqlite', () => {
  const tables = { entries: new Map(), outbox: new Map() };
  global.__memoirlyTables = tables;
  return {
    openDatabaseSync: () => ({
      execSync: () => {},
      runSync: (sql, ...args) => {
        const row = { date: args[0], contentCt: args[1], foodCt: args[2], formatVersion: args[3], version: args[4] };
        if (sql.includes('INSERT INTO outbox')) tables.outbox.set(row.date, row);
        if (sql.includes('INSERT INTO entries')) tables.entries.set(row.date, row);
        if (sql.includes('DELETE FROM outbox')) tables.outbox.delete(args[0]);
      },
      getAllSync: () => [...tables.outbox.values()],
      getFirstSync: (_sql, date) => tables.entries.get(date) ?? null,
    }),
  };
});

jest.mock('expo-device', () => ({
  modelName: 'Test Device',
  osName: 'Android',
  osVersion: '14',
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: async () => {},
}));

jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache/' },
  File: class File {
    constructor(directory, name) { this.uri = `${directory}${name}`; }
    async write() {}
  },
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: async () => false,
  shareAsync: async () => {},
}));
