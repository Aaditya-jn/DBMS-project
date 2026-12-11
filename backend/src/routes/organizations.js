import { Router } from 'express';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

export function createOrganizationsRouter(db) {
  const router = Router();

  router.get('/organizations', async (req, res, next) => {
    try {
      const activeOnly = req.query.activeOnly === 'true';
      const whereClause = activeOnly ? 'WHERE active = TRUE' : '';
      const { rows } = await db.query(`SELECT * FROM government_organizations ${whereClause} ORDER BY name ASC`);

      const enriched = await Promise.all(
        rows.map(async (org) => {
          const [activeRes, totalRes] = await Promise.all([
            db.query(
              "SELECT COUNT(*)::int AS count FROM task_assignments WHERE organization_id = $1 AND task_status <> 'Completed'",
              [org.id]
            ),
            db.query('SELECT COUNT(*)::int AS count FROM task_assignments WHERE organization_id = $1', [org.id]),
          ]);
          return {
            ...org,
            active_tasks_count: activeRes.rows[0].count,
            total_tasks_count: totalRes.rows[0].count,
          };
        })
      );

      res.json(enriched);
    } catch (err) {
      next(err);
    }
  });

  router.post('/organizations', requireAuth(db), requireAdmin, async (req, res, next) => {
    try {
      const { name, code, category_specialty, contact_email, contact_phone, head_officer, zone, active } = req.body || {};
      if (!name || !code || !category_specialty || !contact_email || !contact_phone || !head_officer || !zone) {
        return res.status(400).json({ detail: 'All government organization fields are required.' });
      }

      const normCode = String(code).trim().toUpperCase();
      const normName = String(name).trim();

      const dup = await db.query(
        'SELECT id FROM government_organizations WHERE UPPER(code) = $1 OR LOWER(name) = $2',
        [normCode, normName.toLowerCase()]
      );
      if (dup.rows.length > 0) {
        return res.status(409).json({ detail: 'An organization with that name or code already exists.' });
      }

      const { rows } = await db.query(
        `INSERT INTO government_organizations
          (name, code, category_specialty, contact_email, contact_phone, head_officer, zone, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          normName,
          normCode,
          String(category_specialty).trim(),
          String(contact_email).trim(),
          String(contact_phone).trim(),
          String(head_officer).trim(),
          String(zone).trim(),
          active !== false,
        ]
      );

      res.status(201).json({ ...rows[0], active_tasks_count: 0, total_tasks_count: 0 });
    } catch (err) {
      next(err);
    }
  });

  router.put('/organizations/:id', requireAuth(db), requireAdmin, async (req, res, next) => {
    try {
      const orgId = Number(req.params.id);
      const existing = await db.query('SELECT * FROM government_organizations WHERE id = $1', [orgId]);
      if (!existing.rows[0]) {
        return res.status(404).json({ detail: 'Government organization not found.' });
      }

      const { name, code, category_specialty, contact_email, contact_phone, head_officer, zone, active } = req.body || {};
      if (!name || !code || !category_specialty || !contact_email || !contact_phone || !head_officer || !zone) {
        return res.status(400).json({ detail: 'All government organization fields are required.' });
      }

      const normCode = String(code).trim().toUpperCase();
      const normName = String(name).trim();

      const dup = await db.query(
        'SELECT id FROM government_organizations WHERE (UPPER(code) = $1 OR LOWER(name) = $2) AND id <> $3',
        [normCode, normName.toLowerCase(), orgId]
      );
      if (dup.rows.length > 0) {
        return res.status(409).json({ detail: 'Another organization already uses that name or code.' });
      }

      const { rows } = await db.query(
        `UPDATE government_organizations
         SET name = $1, code = $2, category_specialty = $3, contact_email = $4, contact_phone = $5,
             head_officer = $6, zone = $7, active = $8
         WHERE id = $9
         RETURNING *`,
        [
          normName,
          normCode,
          String(category_specialty).trim(),
          String(contact_email).trim(),
          String(contact_phone).trim(),
          String(head_officer).trim(),
          String(zone).trim(),
          active !== false,
          orgId,
        ]
      );

      res.json(rows[0]);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/organizations/:id', requireAuth(db), requireAdmin, async (req, res, next) => {
    try {
      const orgId = Number(req.params.id);
      const existing = await db.query('SELECT id FROM government_organizations WHERE id = $1', [orgId]);
      if (!existing.rows[0]) {
        return res.status(404).json({ detail: 'Government organization not found.' });
      }

      const taskRes = await db.query('SELECT COUNT(*)::int AS count FROM task_assignments WHERE organization_id = $1', [orgId]);
      if (taskRes.rows[0].count > 0) {
        return res.status(400).json({
          detail: `Cannot delete organization with ${taskRes.rows[0].count} existing task assignments. Mark it inactive instead.`,
        });
      }

      await db.query('DELETE FROM government_organizations WHERE id = $1', [orgId]);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
