import { Router } from 'express';

export function createUploadsRouter(db) {
  const router = Router();

  router.get('/uploads/:id', async (req, res, next) => {
    try {
      const { rows } = await db.query(
        'SELECT file_name, content_type, data FROM uploaded_images WHERE id = $1',
        [req.params.id]
      );
      if (!rows[0]) {
        return res.status(404).json({ detail: 'Image not found.' });
      }
      const img = rows[0];
      res.setHeader('Content-Type', img.content_type);
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.setHeader('Content-Disposition', `inline; filename="${img.file_name.replace(/"/g, '')}"`);
      res.send(Buffer.from(img.data));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
