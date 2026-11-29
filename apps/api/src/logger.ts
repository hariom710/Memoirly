import pino from 'pino';

/** Bodies, cookies and tokens never reach the logs. A file destination is used by tests. */
export function createLogger(file?: string) {
  return pino(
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
    file ? pino.destination({ dest: file, sync: true }) : undefined,
  );
}

export const logger = createLogger(process.env.LOG_FILE);
