import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import { attachOptionalUser, requireAdmin, requireAuth } from '../middleware/auth.js';

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_TYPES.has((file.mimetype || '').toLowerCase())) {
      cb(new Error('Only JPG, PNG, WEBP, or GIF images are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const VALID_STATUSES = new Set(['Pending', 'In Progress', 'Resolved']);
const VALID_PRIORITIES = new Set(['Low', 'Medium', 'High', 'Critical']);

async function saveUploadedPhoto(db, file) {
  if (!file) return null;
  const id = crypto.randomUUID();
  const safeName = (file.originalname || 'issue-photo').slice(0, 255);
  await db.query(
    `INSERT INTO uploaded_images (id, file_name, content_type, file_size, data)
     VALUES ($1, $2, $3, $4, $5)`,
    [id, safeName, file.mimetype.toLowerCase(), file.size, file.buffer]
  );
  return `/uploads/${id}`;
}

async function recordHistory(db, issueId, user, action, details) {
  await db.query(
    `INSERT INTO issue_history (issue_id, actor_name, actor_role, action, details)
     VALUES ($1, $2, $3, $4, $5)`,
    [issueId, user.name, user.role, action, details]
  );
}

async function hydrateIssue(db, issueRow, currentUserId) {
  const [upvoteCountRes, userUpvotedRes, reporterRes, taskRes] = await Promise.all([
    db.query('SELECT COUNT(*)::int AS count FROM issue_upvotes WHERE issue_id = $1', [issueRow.id]),
    currentUserId
      ? db.query('SELECT 1 FROM issue_upvotes WHERE issue_id = $1 AND user_id = $2', [issueRow.id, currentUserId])
      : Promise.resolve({ rows: [] }),
    db.query('SELECT name FROM users WHERE id = $1', [issueRow.reporter_id]),
    db.query(
      `SELECT ta.task_status, ta.progress_percent, go.name AS organization_name
       FROM task_assignments ta
       JOIN government_organizations go ON ta.organization_id = go.id
       WHERE ta.issue_id = $1
       ORDER BY ta.assigned_at DESC
       LIMIT 1`,
      [issueRow.id]
    ),
  ]);

  const latestTask = taskRes.rows[0] || null;
  return {
    id: issueRow.id,
    title: issueRow.title,
    description: issueRow.description,
    category: issueRow.category,
    location: issueRow.location,
    latitude: issueRow.latitude !== null && issueRow.latitude !== undefined ? Number(issueRow.latitude) : null,
    longitude: issueRow.longitude !== null && issueRow.longitude !== undefined ? Number(issueRow.longitude) : null,
    image_url: issueRow.image_url || null,
    status: issueRow.status,
    priority: issueRow.priority || 'Medium',
    reporter_id: issueRow.reporter_id,
    reporter_name: reporterRes.rows[0]?.name || 'Community Member',
    created_at: issueRow.created_at,
    updated_at: issueRow.updated_at,
    upvote_count: upvoteCountRes.rows[0].count,
    has_upvoted: userUpvotedRes.rows.length > 0,
    assigned_organization_name: latestTask ? latestTask.organization_name : null,
    latest_task_status: latestTask ? latestTask.task_status : null,
    latest_progress_percent: latestTask ? latestTask.progress_percent : null,
  };
}

export function createIssuesRouter(db) {
  const router = Router();

  router.get('/issues', attachOptionalUser(db), async (req, res, next) => {
    try {
      const { category, status, sort, mine, search } = req.query;
      const conditions = [];
      const params = [];

      if (category && category !== 'All issues') {
        params.push(category);
        conditions.push(`category = $${params.length}`);
      }
      if (status && status !== 'All statuses') {
        params.push(status);
        conditions.push(`status = $${params.length}`);
      }
      if (mine === 'true') {
        if (!req.user) {
          return res.status(401).json({ detail: 'Sign in to view your reports.' });
        }
        params.push(req.user.id);
        conditions.push(`reporter_id = $${params.length}`);
      }
      if (search && String(search).trim()) {
        params.push(`%${String(search).trim().toLowerCase()}%`);
        const p = `$${params.length}`;
        conditions.push(`(LOWER(title) LIKE ${p} OR LOWER(description) LIKE ${p} OR LOWER(location) LIKE ${p})`);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const { rows } = await db.query(
        `SELECT * FROM issues ${whereClause} ORDER BY created_at DESC`,
        params
      );

      const currentUserId = req.user?.id || null;
      let items = await Promise.all(rows.map((r) => hydrateIssue(db, r, currentUserId)));

      if (sort === 'upvoted') {
        items.sort((a, b) => b.upvote_count - a.upvote_count || new Date(b.created_at) - new Date(a.created_at));
      }

      res.json({ items, total: items.length });
    } catch (err) {
      next(err);
    }
  });

  router.get('/issues/:id', attachOptionalUser(db), async (req, res, next) => {
    try {
      const issueId = Number(req.params.id);
      if (!Number.isInteger(issueId)) {
        return res.status(400).json({ detail: 'Invalid issue ID.' });
      }
      const { rows } = await db.query('SELECT * FROM issues WHERE id = $1', [issueId]);
      if (!rows[0]) {
        return res.status(404).json({ detail: 'Civic issue not found.' });
      }

      const [issue, assignmentsRes, historyRes] = await Promise.all([
        hydrateIssue(db, rows[0], req.user?.id || null),
        db.query(
          `SELECT ta.*, go.name AS organization_name, go.code AS organization_code, u.name AS assigned_by_name
           FROM task_assignments ta
           JOIN government_organizations go ON ta.organization_id = go.id
           JOIN users u ON ta.assigned_by_id = u.id
           WHERE ta.issue_id = $1
           ORDER BY ta.assigned_at DESC`,
          [issueId]
        ),
        db.query(
          'SELECT * FROM issue_history WHERE issue_id = $1 ORDER BY created_at DESC',
          [issueId]
        ),
      ]);

      res.json({
        ...issue,
        assignments: assignmentsRes.rows,
        history: historyRes.rows,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/issues', requireAuth(db), upload.single('photo'), async (req, res, next) => {
    try {
      const { title, description, category, location, latitude, longitude, priority } = req.body || {};

      if (!title || String(title).trim().length < 3) {
        return res.status(400).json({ detail: 'Issue title must be at least 3 characters.' });
      }
      if (!description || String(description).trim().length < 10) {
        return res.status(400).json({ detail: 'Description must be at least 10 characters.' });
      }
      if (!category || !String(category).trim()) {
        return res.status(400).json({ detail: 'Category is required.' });
      }
      if (!location || !String(location).trim()) {
        return res.status(400).json({ detail: 'Location is required.' });
      }

      const normalizedPriority = VALID_PRIORITIES.has(priority) ? priority : 'Medium';
      const lat = latitude !== undefined && latitude !== '' && latitude !== null ? Number(latitude) : null;
      const lng = longitude !== undefined && longitude !== '' && longitude !== null ? Number(longitude) : null;
      const imageUrl = await saveUploadedPhoto(db, req.file);

      const { rows } = await db.query(
        `INSERT INTO issues (title, description, category, location, latitude, longitude, image_url, status, priority, reporter_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'Pending', $8, $9)
         RETURNING *`,
        [
          String(title).trim(),
          String(description).trim(),
          String(category).trim(),
          String(location).trim(),
          Number.isFinite(lat) ? lat : null,
          Number.isFinite(lng) ? lng : null,
          imageUrl,
          normalizedPriority,
          req.user.id,
        ]
      );

      const created = rows[0];
      await recordHistory(
        db,
        created.id,
        req.user,
        'ISSUE_REPORTED',
        `Reported issue "${created.title}" at ${created.location}.`
      );

      res.status(201).json(await hydrateIssue(db, created, req.user.id));
    } catch (err) {
      next(err);
    }
  });

  router.put('/issues/:id', requireAuth(db), upload.single('photo'), async (req, res, next) => {
    try {
      const issueId = Number(req.params.id);
      const { rows } = await db.query('SELECT * FROM issues WHERE id = $1', [issueId]);
      const existing = rows[0];
      if (!existing) {
        return res.status(404).json({ detail: 'Civic issue not found.' });
      }

      const isAdmin = req.user.role === 'admin';
      const isOwner = existing.reporter_id === req.user.id;
      if (!isAdmin && !isOwner) {
        return res.status(403).json({ detail: 'You can only edit issues that you reported.' });
      }
      if (!isAdmin && existing.status !== 'Pending') {
        return res.status(400).json({ detail: 'Citizens can only edit issues while status is Pending.' });
      }

      const { title, description, category, location, priority, remove_photo } = req.body || {};
      if (!title || String(title).trim().length < 3) {
        return res.status(400).json({ detail: 'Issue title must be at least 3 characters.' });
      }
      if (!description || String(description).trim().length < 10) {
        return res.status(400).json({ detail: 'Description must be at least 10 characters.' });
      }
      if (!category || !String(category).trim()) {
        return res.status(400).json({ detail: 'Category is required.' });
      }
      if (!location || !String(location).trim()) {
        return res.status(400).json({ detail: 'Location is required.' });
      }

      let nextImageUrl = existing.image_url;
      if (req.file) {
        nextImageUrl = await saveUploadedPhoto(db, req.file);
      } else if (remove_photo === 'true' || remove_photo === true) {
        nextImageUrl = null;
      }

      const nextPriority = VALID_PRIORITIES.has(priority) ? priority : existing.priority;

      const updatedRes = await db.query(
        `UPDATE issues
         SET title = $1, description = $2, category = $3, location = $4, priority = $5, image_url = $6, updated_at = CURRENT_TIMESTAMP
         WHERE id = $7
         RETURNING *`,
        [
          String(title).trim(),
          String(description).trim(),
          String(category).trim(),
          String(location).trim(),
          nextPriority,
          nextImageUrl,
          issueId,
        ]
      );

      await recordHistory(db, issueId, req.user, 'ISSUE_UPDATED', `Updated issue details (${title.trim()}).`);
      res.json(await hydrateIssue(db, updatedRes.rows[0], req.user.id));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/issues/:id', requireAuth(db), async (req, res, next) => {
    try {
      const issueId = Number(req.params.id);
      const { rows } = await db.query('SELECT * FROM issues WHERE id = $1', [issueId]);
      const existing = rows[0];
      if (!existing) {
        return res.status(404).json({ detail: 'Civic issue not found.' });
      }

      const isAdmin = req.user.role === 'admin';
      const isOwner = existing.reporter_id === req.user.id;
      if (!isAdmin && !isOwner) {
        return res.status(403).json({ detail: 'You can only delete issues that you reported.' });
      }

      await db.query('DELETE FROM issues WHERE id = $1', [issueId]);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.post('/issues/:id/upvote', requireAuth(db), async (req, res, next) => {
    try {
      const issueId = Number(req.params.id);
      const { rows } = await db.query('SELECT * FROM issues WHERE id = $1', [issueId]);
      if (!rows[0]) {
        return res.status(404).json({ detail: 'Civic issue not found.' });
      }

      const existingVote = await db.query(
        'SELECT 1 FROM issue_upvotes WHERE issue_id = $1 AND user_id = $2',
        [issueId, req.user.id]
      );

      if (existingVote.rows.length > 0) {
        await db.query('DELETE FROM issue_upvotes WHERE issue_id = $1 AND user_id = $2', [issueId, req.user.id]);
      } else {
        await db.query('INSERT INTO issue_upvotes (issue_id, user_id) VALUES ($1, $2)', [issueId, req.user.id]);
      }

      res.json(await hydrateIssue(db, rows[0], req.user.id));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/issues/:id/status', requireAuth(db), requireAdmin, async (req, res, next) => {
    try {
      const issueId = Number(req.params.id);
      const { status, note } = req.body || {};
      if (!VALID_STATUSES.has(status)) {
        return res.status(400).json({ detail: 'Status must be Pending, In Progress, or Resolved.' });
      }

      const existing = await db.query('SELECT * FROM issues WHERE id = $1', [issueId]);
      if (!existing.rows[0]) {
        return res.status(404).json({ detail: 'Civic issue not found.' });
      }

      const prevStatus = existing.rows[0].status;
      const updated = await db.query(
        'UPDATE issues SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
        [status, issueId]
      );

      const remark = note && String(note).trim() ? ` — ${String(note).trim()}` : '';
      await recordHistory(
        db,
        issueId,
        req.user,
        'STATUS_CHANGED',
        `Status changed from ${prevStatus} to ${status}${remark}`
      );

      res.json(await hydrateIssue(db, updated.rows[0], req.user.id));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
