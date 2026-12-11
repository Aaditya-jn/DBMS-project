import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { requireAdmin, requireAuth, signToken } from '../middleware/auth.js';

function sanitizeUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    department_title: row.department_title || null,
  };
}

export function createAuthRouter(db, options = {}) {
  const router = Router();
  const authoritySetupKey = options.authoritySetupKey || config.authoritySetupKey;

  router.get('/auth/setup-status', async (_req, res, next) => {
    try {
      const { rows } = await db.query("SELECT COUNT(*)::int AS count FROM users WHERE role = 'admin'");
      res.json({ authority_exists: rows[0].count > 0 });
    } catch (err) {
      next(err);
    }
  });

  // Public registration is strictly Citizen-only.
  router.post('/auth/signup', async (req, res, next) => {
    try {
      const { name, email, password, role } = req.body || {};

      if (role && role !== 'citizen') {
        return res.status(403).json({
          detail: 'Public sign-up is restricted to Citizen accounts. Authority accounts must be provisioned by an Authority administrator.',
        });
      }

      if (!name || String(name).trim().length < 2) {
        return res.status(400).json({ detail: 'Name must be at least 2 characters.' });
      }
      if (!email || !String(email).includes('@')) {
        return res.status(400).json({ detail: 'Please provide a valid email address.' });
      }
      if (!password || String(password).length < 8) {
        return res.status(400).json({ detail: 'Password must be at least 8 characters.' });
      }

      const normalizedEmail = String(email).trim().toLowerCase();
      const existing = await db.query('SELECT id FROM users WHERE LOWER(email) = $1', [normalizedEmail]);
      if (existing.rows.length > 0) {
        return res.status(409).json({ detail: 'An account with this email already exists.' });
      }

      const hash = await bcrypt.hash(String(password), 10);
      const { rows } = await db.query(
        `INSERT INTO users (name, email, password_hash, role, department_title)
         VALUES ($1, $2, $3, 'citizen', 'Citizen')
         RETURNING id, name, email, role, department_title`,
        [String(name).trim(), normalizedEmail, hash]
      );

      const user = sanitizeUser(rows[0]);
      res.status(201).json({
        access_token: signToken(user),
        token_type: 'bearer',
        user,
      });
    } catch (err) {
      next(err);
    }
  });

  // One-time bootstrap endpoint for the very first Authority account (locked once 1 admin exists).
  router.post('/auth/setup-authority', async (req, res, next) => {
    try {
      const { name, email, password, department_title, setup_key } = req.body || {};

      const countRes = await db.query("SELECT COUNT(*)::int AS count FROM users WHERE role = 'admin'");
      if (countRes.rows[0].count > 0) {
        return res.status(403).json({
          detail: 'Initial Authority setup is locked because an Authority account already exists.',
        });
      }

      const providedBuf = Buffer.from(String(setup_key || '').trim(), 'utf8');
      const expectedBuf = Buffer.from(String(authoritySetupKey).trim(), 'utf8');
      const validKey =
        providedBuf.length === expectedBuf.length &&
        providedBuf.length > 0 &&
        crypto.timingSafeEqual(providedBuf, expectedBuf);

      if (!validKey) {
        return res.status(403).json({ detail: 'Invalid Authority setup key.' });
      }

      if (!name || String(name).trim().length < 2) {
        return res.status(400).json({ detail: 'Authority officer name is required.' });
      }
      if (!email || !String(email).includes('@')) {
        return res.status(400).json({ detail: 'Please provide a valid email address.' });
      }
      if (!password || String(password).length < 8) {
        return res.status(400).json({ detail: 'Password must be at least 8 characters.' });
      }
      if (!department_title || !String(department_title).trim()) {
        return res.status(400).json({ detail: 'Department / office title is required.' });
      }

      const normalizedEmail = String(email).trim().toLowerCase();
      const existing = await db.query('SELECT id FROM users WHERE LOWER(email) = $1', [normalizedEmail]);
      if (existing.rows.length > 0) {
        return res.status(409).json({ detail: 'An account with this email already exists.' });
      }

      const hash = await bcrypt.hash(String(password), 10);
      const { rows } = await db.query(
        `INSERT INTO users (name, email, password_hash, role, department_title)
         VALUES ($1, $2, $3, 'admin', $4)
         RETURNING id, name, email, role, department_title`,
        [String(name).trim(), normalizedEmail, hash, String(department_title).trim()]
      );

      const user = sanitizeUser(rows[0]);
      res.status(201).json({
        access_token: signToken(user),
        token_type: 'bearer',
        user,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/login', async (req, res, next) => {
    try {
      const { email, password } = req.body || {};
      if (!email || !password) {
        return res.status(400).json({ detail: 'Email and password are required.' });
      }

      const normalizedEmail = String(email).trim().toLowerCase();
      const { rows } = await db.query(
        'SELECT id, name, email, password_hash, role, department_title FROM users WHERE LOWER(email) = $1',
        [normalizedEmail]
      );

      const found = rows[0];
      if (!found || !(await bcrypt.compare(String(password), found.password_hash))) {
        return res.status(401).json({ detail: 'Invalid email or password.' });
      }

      const user = sanitizeUser(found);
      res.json({
        access_token: signToken(user),
        token_type: 'bearer',
        user,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/me', requireAuth(db), (req, res) => {
    res.json(sanitizeUser(req.user));
  });

  // Authority Officers Management (only logged-in Authorities can view/create/remove Authority accounts)
  router.get('/admin/users', requireAuth(db), requireAdmin, async (_req, res, next) => {
    try {
      const { rows } = await db.query(
        "SELECT id, name, email, role, department_title, created_at FROM users WHERE role = 'admin' ORDER BY created_at DESC"
      );
      res.json(rows);
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/users', requireAuth(db), requireAdmin, async (req, res, next) => {
    try {
      const { name, email, password, department_title } = req.body || {};
      if (!name || String(name).trim().length < 2) {
        return res.status(400).json({ detail: 'Officer name must be at least 2 characters.' });
      }
      if (!email || !String(email).includes('@')) {
        return res.status(400).json({ detail: 'Valid email address is required.' });
      }
      if (!password || String(password).length < 8) {
        return res.status(400).json({ detail: 'Password must be at least 8 characters.' });
      }
      if (!department_title || !String(department_title).trim()) {
        return res.status(400).json({ detail: 'Department / office title is required.' });
      }

      const normalizedEmail = String(email).trim().toLowerCase();
      const existing = await db.query('SELECT id FROM users WHERE LOWER(email) = $1', [normalizedEmail]);
      if (existing.rows.length > 0) {
        return res.status(409).json({ detail: 'An account with this email already exists.' });
      }

      const hash = await bcrypt.hash(String(password), 10);
      const { rows } = await db.query(
        `INSERT INTO users (name, email, password_hash, role, department_title)
         VALUES ($1, $2, $3, 'admin', $4)
         RETURNING id, name, email, role, department_title, created_at`,
        [String(name).trim(), normalizedEmail, hash, String(department_title).trim()]
      );
      res.status(201).json(rows[0]);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/admin/users/:id', requireAuth(db), requireAdmin, async (req, res, next) => {
    try {
      const targetId = Number(req.params.id);
      if (targetId === req.user.id) {
        return res.status(400).json({ detail: 'You cannot delete your own active Authority account.' });
      }
      const { rows } = await db.query("DELETE FROM users WHERE id = $1 AND role = 'admin' RETURNING id", [targetId]);
      if (rows.length === 0) {
        return res.status(404).json({ detail: 'Authority account not found.' });
      }
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
