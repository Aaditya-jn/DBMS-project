import pg from 'pg';
import { config } from '../config.js';

const { Pool, Client } = pg;

export function createPool() {
  if (config.databaseUrl) {
    return new Pool({ connectionString: config.databaseUrl });
  }

  return new Pool({
    host: config.db.host,
    port: config.db.port,
    database: config.db.database,
    user: config.db.user,
    password: config.db.password,
  });
}

export async function ensureDatabaseExists() {
  const safeDbName = config.db.database.replace(/[^a-zA-Z0-9_]/g, '');
  if (!safeDbName) {
    throw new Error('Invalid DB_NAME in backend/.env');
  }

  const adminClient = new Client({
    host: config.db.host,
    port: config.db.port,
    database: 'postgres',
    user: config.db.user,
    password: config.db.password,
  });

  await adminClient.connect();
  try {
    const res = await adminClient.query('SELECT 1 FROM pg_database WHERE datname = $1', [safeDbName]);
    if (res.rows.length === 0) {
      await adminClient.query(`CREATE DATABASE "${safeDbName}"`);
      console.log(`Created PostgreSQL database "${safeDbName}".`);
    }
  } finally {
    await adminClient.end();
  }
}
