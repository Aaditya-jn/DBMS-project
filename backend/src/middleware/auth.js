import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export function signToken(user) {
  return jwt.sign(
    { sub: String(user.id), email: user.email, role: user.role, name: user.name },
    config.jwtSecret,
    { expiresIn: '24h' }
  );
}

export function attachOptionalUser(db) {
  return async (req, _res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next();
    }
    const token = authHeader.slice(7);
    try {
      const payload = jwt.verify(token, config.jwtSecret);
      const { rows } = await db.query(
        'SELECT id, name, email, role, department_title FROM users WHERE id = $1',
        [Number(payload.sub)]
      );
      if (rows[0]) {
        req.user = rows[0];
      }
    } catch {
      // Ignore invalid token on optional auth routes
    }
    next();
  };
}

export function requireAuth(db) {
  return async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ detail: 'Authentication required. Please sign in.' });
    }
    const token = authHeader.slice(7);
    try {
      const payload = jwt.verify(token, config.jwtSecret);
      const { rows } = await db.query(
        'SELECT id, name, email, role, department_title FROM users WHERE id = $1',
        [Number(payload.sub)]
      );
      if (!rows[0]) {
        return res.status(401).json({ detail: 'Session invalid or user no longer exists.' });
      }
      req.user = rows[0];
      next();
    } catch {
      return res.status(401).json({ detail: 'Invalid or expired session token.' });
    }
  };
}

export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ detail: 'Authority access required for this action.' });
  }
  next();
}
