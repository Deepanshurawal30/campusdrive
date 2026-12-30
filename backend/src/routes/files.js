const crypto = require('crypto');
const path = require('path');
const express = require('express');
const multer = require('multer');
const config = require('../config');
const db = require('../db');
const storage = require('../storage');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// Store uploaded file ONLY in RAM (never on server disk!)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.quotaPerTenantBytes + 1024 * 1024, // allow just over quota so we return exact quota error
  },
});

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isAllowedFile(originalname, mimetype) {
  const ext = path.extname(originalname || '').toLowerCase();
  return config.allowedExtensions.includes(ext) && config.allowedMimeTypes.includes(mimetype);
}

// POST /api/files - Upload file (creates new version if name exists, deduplicates by SHA-256)
router.post('/', requireAuth, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file provided. Send multipart/form-data with field name "file".' });
    }

    const { originalname, mimetype, buffer, size } = req.file;
    const safeName = path.basename(originalname).trim();

    if (!isAllowedFile(safeName, mimetype)) {
      return res.status(400).json({
        error: `Unsupported file type (${path.extname(safeName) || mimetype}). Allowed types: PDF, PNG, JPG, and DOCX only.`,
      });
    }

    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

    // Check if an identical blob already exists for this tenant (deduplication bonus)
    const existingBlobRes = await db.query(
      'SELECT id, storage_key, size_bytes FROM tenant_blobs WHERE tenant_id = $1 AND sha256 = $2',
      [req.user.tenantId, sha256]
    );
    const isDuplicate = existingBlobRes.rows.length > 0;

    // Quota check (only adds bytes if NOT deduplicated)
    const usedBytes = await db.getTenantUsedBytes(req.user.tenantId);
    const quotaBytes = config.quotaPerTenantBytes;
    const remainingBytes = Math.max(0, quotaBytes - usedBytes);
    const additionalBytes = isDuplicate ? 0 : size;

    if (usedBytes + additionalBytes > quotaBytes) {
      return res.status(413).json({
        error: `Quota exceeded! File size is ${formatMB(size)} (${size} bytes), but only ${formatMB(remainingBytes)} (${remainingBytes} bytes) remains out of ${config.quotaPerTenantMb} MB (${formatMB(usedBytes)} currently used). Delete old files to free space.`,
        quotaBytes,
        usedBytes,
        remainingBytes,
        fileSizeBytes: size,
      });
    }

    // Upload to real cloud object storage only if not already deduplicated
    let blobId;
    if (isDuplicate) {
      blobId = existingBlobRes.rows[0].id;
    } else {
      const storageKey = `${req.user.tenantId}/blobs/${sha256}${path.extname(safeName).toLowerCase()}`;
      await storage.uploadObject(storageKey, buffer, mimetype);
      const blobRes = await db.query(
        `INSERT INTO tenant_blobs (tenant_id, sha256, size_bytes, storage_key)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [req.user.tenantId, sha256, size, storageKey]
      );
      blobId = blobRes.rows[0].id;
    }

    // Create or version file record
    const existingFileRes = await db.query(
      'SELECT id, current_version FROM files WHERE tenant_id = $1 AND name = $2',
      [req.user.tenantId, safeName]
    );

    let fileId;
    let newVersion;
    if (existingFileRes.rows.length === 0) {
      newVersion = 1;
      const insertFileRes = await db.query(
        `INSERT INTO files (tenant_id, name, mime_type, current_version, created_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [req.user.tenantId, safeName, mimetype, newVersion, req.user.id]
      );
      fileId = insertFileRes.rows[0].id;
    } else {
      fileId = existingFileRes.rows[0].id;
      newVersion = existingFileRes.rows[0].current_version + 1;
      await db.query(
        'UPDATE files SET current_version = $1, mime_type = $2, updated_at = NOW() WHERE id = $3 AND tenant_id = $4',
        [newVersion, mimetype, fileId, req.user.tenantId]
      );
    }

    await db.query(
      `INSERT INTO file_versions (tenant_id, file_id, version_number, blob_id, size_bytes, sha256, mime_type, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [req.user.tenantId, fileId, newVersion, blobId, size, sha256, mimetype, req.user.id]
    );

    // Enforce max versions kept (default: 3). Delete older versions automatically.
    const oldVersionsRes = await db.query(
      `SELECT id, version_number FROM file_versions
       WHERE file_id = $1 AND tenant_id = $2
       ORDER BY version_number DESC
       OFFSET $3`,
      [fileId, req.user.tenantId, config.maxVersionsKept]
    );
    for (const oldVer of oldVersionsRes.rows) {
      await db.query('DELETE FROM file_versions WHERE id = $1 AND tenant_id = $2', [oldVer.id, req.user.tenantId]);
    }

    // Remove orphan blobs from Postgres + Supabase Storage so quota frees immediately
    await db.cleanupOrphanBlobs(req.user.tenantId, storage);

    const updatedUsedBytes = await db.recordUsageSnapshot(req.user.tenantId);

    await db.logActivity({
      tenantId: req.user.tenantId,
      userId: req.user.id,
      userEmail: req.user.email,
      action: 'upload',
      fileName: safeName,
      details: isDuplicate
        ? `v${newVersion} (${formatMB(size)}) — deduplicated (0 extra bytes used)`
        : `v${newVersion} (${formatMB(size)})`,
    });

    return res.status(201).json({
      id: fileId,
      name: safeName,
      version: newVersion,
      sizeBytes: size,
      deduplicated: isDuplicate,
      prunedVersions: oldVersionsRes.rows.length,
      usedBytes: updatedUsedBytes,
      remainingBytes: Math.max(0, quotaBytes - updatedUsedBytes),
      quotaBytes,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/files - List files strictly for caller's tenant
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT f.id, f.name, f.mime_type, f.current_version, f.created_at, f.updated_at,
              f.ai_summary, f.ai_tags,
              fv.size_bytes, fv.sha256,
              (SELECT COUNT(*)::INT FROM file_versions WHERE file_id = f.id) AS version_count
       FROM files f
       LEFT JOIN file_versions fv
         ON fv.file_id = f.id AND fv.version_number = f.current_version
       WHERE f.tenant_id = $1
       ORDER BY f.updated_at DESC`,
      [req.user.tenantId]
    );
    return res.json({ files: rows });
  } catch (err) {
    return next(err);
  }
});

// GET /api/files/:id/download - Download current (or ?version=N) file
router.get('/:id/download', requireAuth, async (req, res, next) => {
  try {
    const fileId = req.params.id;
    const requestedVersion = req.query.version ? Number(req.query.version) : null;

    const { rows } = await db.query(
      `SELECT f.id, f.name, f.current_version, fv.version_number, fv.mime_type, b.storage_key
       FROM files f
       JOIN file_versions fv ON fv.file_id = f.id
       JOIN tenant_blobs b ON b.id = fv.blob_id
       WHERE f.id = $1
         AND f.tenant_id = $2
         AND fv.version_number = COALESCE($3, f.current_version)`,
      [fileId, req.user.tenantId, requestedVersion]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'File not found in your tenant workspace.' });
    }

    const file = rows[0];
    const buffer = await storage.downloadObject(file.storage_key);

    await db.logActivity({
      tenantId: req.user.tenantId,
      userId: req.user.id,
      userEmail: req.user.email,
      action: 'download',
      fileName: file.name,
      details: `Downloaded v${file.version_number}`,
    });

    res.setHeader('Content-Type', file.mime_type);
    res.setHeader('Content-Disposition', `attachment; filename="${file.name}"`);
    return res.send(buffer);
  } catch (err) {
    return next(err);
  }
});

// GET /api/files/:id/preview - Signed URL for in-browser PDF/image preview (bonus feature)
router.get('/:id/preview', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT f.id, f.name, fv.mime_type, b.storage_key
       FROM files f
       JOIN file_versions fv ON fv.file_id = f.id AND fv.version_number = f.current_version
       JOIN tenant_blobs b ON b.id = fv.blob_id
       WHERE f.id = $1 AND f.tenant_id = $2`,
      [req.params.id, req.user.tenantId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'File not found in your tenant workspace.' });
    }

    const file = rows[0];
    const signedUrl = await storage.createSignedUrl(file.storage_key, 300);
    return res.json({ name: file.name, mimeType: file.mime_type, url: signedUrl });
  } catch (err) {
    return next(err);
  }
});

// GET /api/files/:id/versions - List up to 3 kept versions
router.get('/:id/versions', requireAuth, async (req, res, next) => {
  try {
    const fileRes = await db.query(
      'SELECT id, name, current_version FROM files WHERE id = $1 AND tenant_id = $2',
      [req.params.id, req.user.tenantId]
    );
    if (fileRes.rows.length === 0) {
      return res.status(404).json({ error: 'File not found in your tenant workspace.' });
    }

    const { rows } = await db.query(
      `SELECT fv.id, fv.version_number, fv.size_bytes, fv.sha256, fv.mime_type, fv.created_at,
              u.email AS uploaded_by_email
       FROM file_versions fv
       LEFT JOIN users u ON u.id = fv.uploaded_by
       WHERE fv.file_id = $1 AND fv.tenant_id = $2
       ORDER BY fv.version_number DESC`,
      [req.params.id, req.user.tenantId]
    );

    return res.json({ file: fileRes.rows[0], versions: rows });
  } catch (err) {
    return next(err);
  }
});

// POST /api/files/:id/restore/:version - Restore an older version as the active current version
router.post('/:id/restore/:version', requireAuth, async (req, res, next) => {
  try {
    const fileId = req.params.id;
    const versionNumber = Number(req.params.version);

    const { rows } = await db.query(
      `SELECT f.id, f.name, f.current_version, fv.blob_id, fv.size_bytes, fv.sha256, fv.mime_type
       FROM files f
       JOIN file_versions fv ON fv.file_id = f.id
       WHERE f.id = $1 AND f.tenant_id = $2 AND fv.version_number = $3`,
      [fileId, req.user.tenantId, versionNumber]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Version not found in your tenant workspace.' });
    }

    const target = rows[0];
    await db.query(
      'UPDATE files SET current_version = $1, mime_type = $2, updated_at = NOW() WHERE id = $3 AND tenant_id = $4',
      [versionNumber, target.mime_type, fileId, req.user.tenantId]
    );

    await db.logActivity({
      tenantId: req.user.tenantId,
      userId: req.user.id,
      userEmail: req.user.email,
      action: 'restore',
      fileName: target.name,
      details: `Restored v${versionNumber} as current version`,
    });

    return res.json({
      message: `Restored "${target.name}" to version ${versionNumber}.`,
      fileId,
      currentVersion: versionNumber,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/files/:id/share - Create expiring share link (10 minutes)
router.post('/:id/share', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      'SELECT id, name, current_version FROM files WHERE id = $1 AND tenant_id = $2',
      [req.params.id, req.user.tenantId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'File not found in your tenant workspace.' });
    }

    const file = rows[0];
    const token = crypto.randomBytes(20).toString('hex');
    const expiresAt = new Date(Date.now() + config.shareLinkExpiryMinutes * 60 * 1000);

    await db.query(
      `INSERT INTO share_links (tenant_id, file_id, version_number, token, created_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [req.user.tenantId, file.id, file.current_version, token, req.user.id, expiresAt]
    );

    await db.logActivity({
      tenantId: req.user.tenantId,
      userId: req.user.id,
      userEmail: req.user.email,
      action: 'share',
      fileName: file.name,
      details: `Created share link (expires in ${config.shareLinkExpiryMinutes} min)`,
    });

    const baseUrl = `${req.protocol}://${req.get('host')}`;
    return res.status(201).json({
      token,
      url: `${baseUrl}/s/${token}`,
      expiresAt: expiresAt.toISOString(),
      expiryMinutes: config.shareLinkExpiryMinutes,
    });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/files/:id - Delete file & free quota immediately
router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      'SELECT id, name FROM files WHERE id = $1 AND tenant_id = $2',
      [req.params.id, req.user.tenantId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'File not found in your tenant workspace.' });
    }

    const file = rows[0];
    await db.query('DELETE FROM files WHERE id = $1 AND tenant_id = $2', [file.id, req.user.tenantId]);
    await db.cleanupOrphanBlobs(req.user.tenantId, storage);

    const updatedUsedBytes = await db.recordUsageSnapshot(req.user.tenantId);

    await db.logActivity({
      tenantId: req.user.tenantId,
      userId: req.user.id,
      userEmail: req.user.email,
      action: 'delete',
      fileName: file.name,
      details: 'Deleted file and all versions; freed unused storage immediately',
    });

    return res.json({
      message: `Deleted "${file.name}".`,
      usedBytes: updatedUsedBytes,
      remainingBytes: Math.max(0, config.quotaPerTenantBytes - updatedUsedBytes),
      quotaBytes: config.quotaPerTenantBytes,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
