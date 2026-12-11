import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { config } from './config.js';
import { createAuthRouter } from './routes/auth.js';
import { createUploadsRouter } from './routes/uploads.js';
import { createIssuesRouter } from './routes/issues.js';
import { createOrganizationsRouter } from './routes/organizations.js';
import { createAssignmentsRouter } from './routes/assignments.js';

export function createApp(db, options = {}) {
  const app = express();

  app.use(
    cors({
      origin: config.corsOrigins,
      credentials: true,
    })
  );
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'CivicFix Node + PostgreSQL Backend' });
  });

  app.use(createAuthRouter(db, options));
  app.use(createUploadsRouter(db));
  app.use(createIssuesRouter(db));
  app.use(createOrganizationsRouter(db));
  app.use(createAssignmentsRouter(db));

  // Global error handler
  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ detail: 'Uploaded image must be 10 MB or smaller.' });
      }
      return res.status(400).json({ detail: err.message });
    }
    const status = err.status || 500;
    const message = err.message || 'Internal server error';
    res.status(status).json({ detail: message });
  });

  return app;
}
