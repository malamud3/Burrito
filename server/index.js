import dotenv from 'dotenv';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { runMigrations } from './db/migrate.js';
import { createPool } from './db/pool.js';
import { createRepository } from './db/repository.js';

dotenv.config();

const config = loadConfig();
const pool = createPool(config.databaseUrl);

try {
  await runMigrations(pool);
  const PgSession = connectPgSimple(session);
  const sessionStore = new PgSession({
    pool,
    tableName: 'http_sessions',
    createTableIfMissing: true,
  });
  const app = createApp({
    repository: createRepository(pool),
    sessionStore,
    config,
  });
  const server = app.listen(config.port, '127.0.0.1', () => {
    console.info(`Burrito API listening on http://127.0.0.1:${config.port}`);
  });

  const shutdown = () => {
    server.close(async () => {
      sessionStore.close();
      await pool.end();
      process.exit(0);
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
} catch (error) {
  await pool.end();
  throw error;
}
