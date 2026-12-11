import { config } from './config.js';
import { createPool, ensureDatabaseExists } from './db/pool.js';
import { initDb } from './db/initDb.js';
import { createApp } from './app.js';

async function start() {
  if (!config.databaseUrl) {
    await ensureDatabaseExists();
  }
  const pool = createPool();
  await initDb(pool);

  const app = createApp(pool);
  app.listen(config.port, () => {
    console.log(`CivicFix Node API listening on http://localhost:${config.port} (PostgreSQL: ${config.db.database})`);
  });
}

start().catch((err) => {
  if (err?.code === '28P01') {
    console.error(
      `\nPostgreSQL password authentication failed for user "${config.db.user}".\n` +
      `Please open "c:\\New folder\\DBMS-project\\backend\\.env" and set DB_PASSWORD to your pgAdmin PostgreSQL password.\n`
    );
  } else {
    console.error('Failed to start CivicFix backend:', err);
  }
  process.exit(1);
});
