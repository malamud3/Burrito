import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import dotenv from 'dotenv';
import { loadConfig } from '../config.js';
import { transaction } from './transaction.js';
import { createPool } from './pool.js';

const migrationsDirectory = fileURLToPath(new URL('./migrations/', import.meta.url));

export async function runMigrations(pool, directory = migrationsDirectory) {
  const migrations = (await readdir(directory))
    .filter(name => name.endsWith('.sql'))
    .sort();

  await transaction(pool, async client => {
    // Multiple server processes can start together on a new database.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('burrito:schema_migrations'))");
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    const applied = await client.query('SELECT version FROM schema_migrations');
    const versions = new Set(applied.rows.map(row => row.version));
    for (const filename of migrations) {
      if (versions.has(filename)) continue;
      try {
        const sql = await readFile(path.join(directory, filename), 'utf8');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [filename]);
      } catch (error) {
        throw new Error(`Database migration ${filename} failed`, { cause: error });
      }
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  dotenv.config();
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  try {
    await runMigrations(pool);
    console.info('Database migrations completed.');
  } finally {
    await pool.end();
  }
}
