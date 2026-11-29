const appJson = require('./app.json').expo;
const devCleartext = process.env.DEV_CLEARTEXT === '1';

// Web target: expo-screen-capture is a native-only protection and its config plugin
// cannot load under this pnpm layout. Disabled for `--web` only; native builds keep it.
const isWeb = process.argv.includes('--web');
const plugins = (appJson.plugins ?? []).filter(
  (plugin) => !(isWeb && plugin === 'expo-screen-capture'),
);

module.exports = {
  expo: {
    ...appJson,
    plugins,
    ...(devCleartext
      ? {
          android: {
            ...appJson.android,
            networkSecurityConfig: './android/network_security_config.xml',
          },
        }
      : {}),
  },
};
