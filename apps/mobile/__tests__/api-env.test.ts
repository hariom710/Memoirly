/* eslint-disable @typescript-eslint/no-require-imports */
describe('mobile API URL policy', () => {
  const originalUrl = process.env.EXPO_PUBLIC_API_URL;
  const originalEnv = process.env.EXPO_PUBLIC_ENV;

  afterEach(() => {
    if (originalUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = originalUrl;
    if (originalEnv === undefined) delete process.env.EXPO_PUBLIC_ENV;
    else process.env.EXPO_PUBLIC_ENV = originalEnv;
  });

  it('rejects HTTP outside the development profile', () => {
    process.env.EXPO_PUBLIC_API_URL = 'http://api.example.com';
    process.env.EXPO_PUBLIC_ENV = 'production';
    jest.isolateModules(() => {
      expect(() => require('../src/lib/api.js')).toThrow('must be HTTPS');
    });
  });

  it('allows HTTP only in development', () => {
    process.env.EXPO_PUBLIC_API_URL = 'http://192.168.1.10:3000';
    process.env.EXPO_PUBLIC_ENV = 'development';
    jest.isolateModules(() => {
      expect(() => require('../src/lib/api.js')).not.toThrow();
    });
  });
});
