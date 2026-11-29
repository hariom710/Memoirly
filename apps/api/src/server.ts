import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { logger } from './logger.js';

const config = loadConfig();
const app = await buildApp(config);

try {
  await app.listen({ port: config.port, host: '0.0.0.0' });
} catch (error) {
  logger.fatal({ err: error }, 'failed to start');
  process.exit(1);
}
