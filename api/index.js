import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { createPool } from '../server/db/pool.js';
import { createRepository } from '../server/db/repository.js';

let cachedApp = null;

function getApp() {
  if (cachedApp) return cachedApp;

  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  const PgSession = connectPgSimple(session);
  const sessionStore = new PgSession({
    pool,
    tableName: 'http_sessions',
    createTableIfMissing: true,
    pruneSessionInterval: false,
  });

  cachedApp = createApp({
    repository: createRepository(pool),
    sessionStore,
    config,
  });
  return cachedApp;
}

export default function handler(req, res) {
  return getApp()(req, res);
}
