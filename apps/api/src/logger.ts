import pino from 'pino';

/** Bodies, cookies and tokens never reach the logs. LOG_FILE is mainly for tests. */
export const logger = pino(
  {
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
  },
  process.env.LOG_FILE ? pino.destination(process.env.LOG_FILE) : undefined,
);
