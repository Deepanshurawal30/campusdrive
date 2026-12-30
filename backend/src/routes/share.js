const express = require('express');
const db = require('../db');
const storage = require('../storage');

const router = express.Router();

// GET /s/:token - Public expiring share link download
router.get('/:token', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT s.id, s.tenant_id, s.file_id, s.version_number, s.expires_at,
              f.name, fv.mime_type, b.storage_key
       FROM share_links s
       JOIN files f ON f.id = s.file_id
       JOIN file_versions fv ON fv.file_id = s.file_id AND fv.version_number = s.version_number
       JOIN tenant_blobs b ON b.id = fv.blob_id
       WHERE s.token = $1`,
      [req.params.token]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Share link not found or the file has been deleted.' });
    }

    const link = rows[0];
    if (new Date(link.expires_at).getTime() <= Date.now()) {
      return res.status(410).json({
        error: `This share link expired at ${new Date(link.expires_at).toISOString()}. Ask the owner to generate a new link.`,
      });
    }

    const buffer = await storage.downloadObject(link.storage_key);

    await db.logActivity({
      tenantId: link.tenant_id,
      userEmail: 'public-share-link',
      action: 'download',
      fileName: link.name,
      details: `Downloaded v${link.version_number} via share link`,
    });

    res.setHeader('Content-Type', link.mime_type);
    res.setHeader('Content-Disposition', `attachment; filename="${link.name}"`);
    return res.send(buffer);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
