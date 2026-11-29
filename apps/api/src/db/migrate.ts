import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { loadConfig } from '../config.js';

const { databaseUrl } = loadConfig();
const client = postgres(databaseUrl, { max: 1 });
const drizzleClient = drizzle(client);

await migrate(drizzleClient, { migrationsFolder: 'drizzle' });
await client.end();
