import { Router } from 'express';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const VALID_TASK_STATUSES = new Set(['Assigned', 'Accepted', 'In Progress', 'Completed', 'Blocked']);

export function createAssignmentsRouter(db) {
  const router = Router();

  router.get('/assignments', async (req, res, next) => {
    try {
      const { organization_id, issue_id } = req.query;
      const conditions = [];
      const params = [];

      if (organization_id) {
        params.push(Number(organization_id));
        conditions.push(`ta.organization_id = $${params.length}`);
      }
      if (issue_id) {
        params.push(Number(issue_id));
        conditions.push(`ta.issue_id = $${params.length}`);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const { rows } = await db.query(
        `SELECT ta.*,
                i.title AS issue_title,
                i.location AS issue_location,
                i.status AS issue_status,
                i.image_url AS issue_image_url,
                go.name AS organization_name,
                go.code AS organization_code,
                u.name AS assigned_by_name
         FROM task_assignments ta
         JOIN issues i ON ta.issue_id = i.id
         JOIN government_organizations go ON ta.organization_id = go.id
         JOIN users u ON ta.assigned_by_id = u.id
         ${whereClause}
         ORDER BY ta.assigned_at DESC`,
        params
      );

      res.json(rows);
    } catch (err) {
      next(err);
    }
  });

  router.post('/assignments', requireAuth(db), requireAdmin, async (req, res, next) => {
    try {
      const { issue_id, organization_id, task_title, instructions, due_date } = req.body || {};
      if (!issue_id || !organization_id || !task_title || !instructions) {
        return res.status(400).json({ detail: 'Issue, organization, task title, and instructions are required.' });
      }

      const issueRes = await db.query('SELECT * FROM issues WHERE id = $1', [Number(issue_id)]);
      if (!issueRes.rows[0]) {
        return res.status(404).json({ detail: 'Civic issue not found.' });
      }

      const orgRes = await db.query('SELECT * FROM government_organizations WHERE id = $1', [Number(organization_id)]);
      if (!orgRes.rows[0]) {
        return res.status(404).json({ detail: 'Government organization not found.' });
      }

      const { rows } = await db.query(
        `INSERT INTO task_assignments
          (issue_id, organization_id, assigned_by_id, task_title, instructions, task_status, progress_percent, due_date)
         VALUES ($1, $2, $3, $4, $5, 'Assigned', 10, $6)
         RETURNING *`,
        [
          Number(issue_id),
          Number(organization_id),
          req.user.id,
          String(task_title).trim(),
          String(instructions).trim(),
          due_date || null,
        ]
      );

      if (issueRes.rows[0].status === 'Pending') {
        await db.query("UPDATE issues SET status = 'In Progress', updated_at = CURRENT_TIMESTAMP WHERE id = $1", [
          Number(issue_id),
        ]);
      }

      const org = orgRes.rows[0];
      await db.query(
        `INSERT INTO issue_history (issue_id, actor_name, actor_role, action, details)
         VALUES ($1, $2, $3, 'TASK_ASSIGNED', $4)`,
        [
          Number(issue_id),
          req.user.name,
          req.user.role,
          `Assigned task "${String(task_title).trim()}" to ${org.name} (${org.code}).`,
        ]
      );

      res.status(201).json({
        ...rows[0],
        organization_name: org.name,
        organization_code: org.code,
        assigned_by_name: req.user.name,
      });
    } catch (err) {
      next(err);
    }
  });

  router.put('/assignments/:id', requireAuth(db), requireAdmin, async (req, res, next) => {
    try {
      const taskId = Number(req.params.id);
      const existingRes = await db.query('SELECT * FROM task_assignments WHERE id = $1', [taskId]);
      const existing = existingRes.rows[0];
      if (!existing) {
        return res.status(404).json({ detail: 'Task assignment not found.' });
      }

      const {
        organization_id,
        task_title,
        instructions,
        task_status,
        progress_percent,
        due_date,
        resolution_notes,
      } = req.body || {};

      if (!task_title || !instructions || !VALID_TASK_STATUSES.has(task_status)) {
        return res.status(400).json({ detail: 'Valid task title, instructions, and task status are required.' });
      }

      const orgId = organization_id ? Number(organization_id) : existing.organization_id;
      const orgRes = await db.query('SELECT * FROM government_organizations WHERE id = $1', [orgId]);
      if (!orgRes.rows[0]) {
        return res.status(404).json({ detail: 'Government organization not found.' });
      }

      const clampedProgress =
        task_status === 'Completed'
          ? 100
          : Math.max(0, Math.min(100, Number(progress_percent ?? existing.progress_percent)));

      const completedAt = task_status === 'Completed' ? new Date() : null;

      const { rows } = await db.query(
        `UPDATE task_assignments
         SET organization_id = $1, task_title = $2, instructions = $3, task_status = $4,
             progress_percent = $5, due_date = $6, resolution_notes = $7,
             updated_at = CURRENT_TIMESTAMP, completed_at = $8
         WHERE id = $9
         RETURNING *`,
        [
          orgId,
          String(task_title).trim(),
          String(instructions).trim(),
          task_status,
          clampedProgress,
          due_date || null,
          resolution_notes ? String(resolution_notes).trim() : null,
          completedAt,
          taskId,
        ]
      );

      // Sync linked issue status
      const nextIssueStatus = task_status === 'Completed' ? 'Resolved' : 'In Progress';
      await db.query('UPDATE issues SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [
        nextIssueStatus,
        existing.issue_id,
      ]);

      const org = orgRes.rows[0];
      const noteText = resolution_notes && String(resolution_notes).trim()
        ? ` | Notes: ${String(resolution_notes).trim()}`
        : '';
      await db.query(
        `INSERT INTO issue_history (issue_id, actor_name, actor_role, action, details)
         VALUES ($1, $2, $3, 'TASK_UPDATED', $4)`,
        [
          existing.issue_id,
          req.user.name,
          req.user.role,
          `Task for ${org.name} updated -> ${task_status} (${clampedProgress}%)${noteText}`,
        ]
      );

      res.json({
        ...rows[0],
        organization_name: org.name,
        organization_code: org.code,
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/assignments/:id', requireAuth(db), requireAdmin, async (req, res, next) => {
    try {
      const taskId = Number(req.params.id);
      const existingRes = await db.query(
        `SELECT ta.*, go.name AS organization_name
         FROM task_assignments ta
         JOIN government_organizations go ON ta.organization_id = go.id
         WHERE ta.id = $1`,
        [taskId]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        return res.status(404).json({ detail: 'Task assignment not found.' });
      }

      await db.query('DELETE FROM task_assignments WHERE id = $1', [taskId]);
      await db.query(
        `INSERT INTO issue_history (issue_id, actor_name, actor_role, action, details)
         VALUES ($1, $2, $3, 'TASK_REMOVED', $4)`,
        [
          existing.issue_id,
          req.user.name,
          req.user.role,
          `Removed task assignment "${existing.task_title}" from ${existing.organization_name}.`,
        ]
      );

      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
