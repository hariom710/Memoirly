const appJson = require('./app.json').expo;
const devCleartext = process.env.DEV_CLEARTEXT === '1';

module.exports = {
  expo: {
    ...appJson,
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
