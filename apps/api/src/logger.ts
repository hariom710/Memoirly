import pino from 'pino';

/** Bodies, cookies and tokens never reach the logs. */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  redact: [
    'req.headers.cookie',
    'req.headers.authorization',
    'req.body',
    'body',
    'password',
    '*.password',
    'token',
    'accessToken',
    'refreshToken',
    '*.token',
    '*.accessToken',
    '*.refreshToken',
    'wrappedDek',
    'wrappedDekRecovery',
    'sessionKey',
  ],
});
