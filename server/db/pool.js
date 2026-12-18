import pg from 'pg';

const { Pool } = pg;

export function createPool(connectionString) {
  const pool = new Pool({
    connectionString,
    max: process.env.VERCEL ? 3 : 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  pool.on('error', error => console.error('Idle PostgreSQL connection failed', error.code || error.name));
  return pool;
}
