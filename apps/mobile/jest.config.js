module.exports = {
  testEnvironment: 'node',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  transform: {
    '^.+\\.(ts|tsx|js|jsx)$': ['babel-jest', { presets: ['babel-preset-expo'] }],
  },
  transformIgnorePatterns: [],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
    '^@memoirly/shared$': '<rootDir>/../../packages/shared/src/index.ts',
    '^@memoirly/crypto$': '<rootDir>/../../packages/crypto/src/index.ts',
    '^@memoirly/crypto/encoding$': '<rootDir>/../../packages/crypto/src/encoding.ts',
    '^@memoirly/crypto/node-provider$': '<rootDir>/../../packages/crypto/src/node-provider.ts',
  },
};
