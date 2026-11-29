import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { loadDotEnv } from '../src/lib/load-dotenv.js';

loadDotEnv();

const EXAMPLE_PATH = fileURLToPath(new URL('../../../.env.example', import.meta.url));
const results: Array<{ name: string; ok: boolean; detail: string }> = [];

function record(name: string, ok: boolean, detail: string): void {
  results.push({ name, ok, detail });
}

async function main(): Promise<void> {
  // Every uncommented key in .env.example must be present and not a placeholder.
  const example = existsSync(EXAMPLE_PATH) ? readFileSync(EXAMPLE_PATH, 'utf8') : '';
  const keys = example
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^[A-Z0-9_]+=/.test(line))
    .map((line) => line.split('=')[0]!);
  for (const key of keys) {
    const value = process.env[key];
    const ok = Boolean(value) && !/^replace-with|^ci-only/.test(value);
    record(`env:${key}`, ok, ok ? 'set' : 'missing or placeholder');
  }

  const setup = process.env.OPAQUE_SERVER_SETUP;
  record(
    'OPAQUE_SERVER_SETUP',
    Boolean(setup) && !/^replace-with/.test(setup),
    'present and non-placeholder (value never printed)',
  );

  if (process.env.DATABASE_URL) {
    const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 5 });
    try {
      await sql.unsafe('select 1');
      record('DB reachable', true, 'select 1 succeeded');
      const tables = await sql.unsafe(
        "select table_name from information_schema.tables where table_schema='public' and table_name in ('users','entries','sessions')",
      );
      const migrations = await sql.unsafe('select count(*)::int as n from drizzle.__drizzle_migrations');
      const applied = (tables as Array<{ table_name: string }>).length === 3 && (migrations[0]?.n ?? 0) > 0;
      record('Migrations applied', applied, `${(tables as Array<{ table_name: string }>).length}/3 tables, ${migrations[0]?.n ?? 0} migrations`);
    } catch (error) {
      record('DB reachable', false, error instanceof Error ? error.message.split('\n')[0] : 'unknown');
      record('Migrations applied', false, 'DB unreachable');
    } finally {
      await sql.end();
    }
  } else {
    record('DB reachable', false, 'DATABASE_URL missing');
    record('Migrations applied', false, 'DATABASE_URL missing');
  }

  for (const [name, url] of [
    ['API /health', 'http://localhost:3000/health'],
    ['web reachable', 'http://localhost:5173/'],
  ] as const) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      record(name, response.ok, `HTTP ${response.status}`);
    } catch (error) {
      record(name, false, error instanceof Error ? error.message : 'unreachable');
    }
  }
}

await main();
for (const result of results) {
  console.log(`${result.ok ? 'PASS' : 'FAIL'} ${result.name}: ${result.detail}`);
}
if (results.some((result) => !result.ok)) process.exit(1);
