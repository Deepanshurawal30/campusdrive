import { Router } from 'express';
import crypto from 'crypto';
import path from 'path';
import multer from 'multer';
import { SYSTEM_PARAMS } from '../config/systemParams.js';
import { requireAuth } from '../middleware/auth.js';
import { FileModel } from '../models/File.js';
import { Tenant } from '../models/Tenant.js';
import { ShareLink } from '../models/ShareLink.js';
import { uploadObject, fetchObjectStream, deleteObject } from '../services/storage.js';
import {
  formatBytes,
  recomputeTenantUsedBytes,
  isStorageKeyReferenced,
  logActivity,
} from '../services/quota.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: SYSTEM_PARAMS.QUOTA_PER_TENANT_BYTES,
  },
});

function getFileExtension(filename) {
  return path.extname(filename).replace('.', '').toLowerCase();
}

function isAllowedFile(file) {
  const ext = getFileExtension(file.originalname);
  if (!SYSTEM_PARAMS.ALLOWED_EXTENSIONS.includes(ext)) {
    return { ok: false, ext, reason: `Unsupported file type ".${ext || 'unknown'}". Allowed types: ${SYSTEM_PARAMS.ALLOWED_EXTENSIONS.join(', ').toUpperCase()}.` };
  }
  const allowedMimes = SYSTEM_PARAMS.ALLOWED_MIME_TYPES[ext] || [];
  if (!allowedMimes.includes(file.mimetype)) {
    return { ok: false, ext, reason: `Invalid MIME type "${file.mimetype}" for .${ext} file.` };
  }
  return { ok: true, ext };
}

router.get('/', requireAuth, async (req, res) => {
  try {
    const files = await FileModel.find({ tenantId: req.user.tenantId })
      .sort({ updatedAt: -1 })
      .lean();
    return res.json({ files });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to list files' });
  }
});

router.post('/', requireAuth, (req, res) => {
  upload.single('file')(req, res, async (multerErr) => {
    if (multerErr) {
      if (multerErr.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          error: `File exceeds the ${SYSTEM_PARAMS.QUOTA_PER_TENANT_MB} MB per-tenant quota.`,
        });
      }
      return res.status(400).json({ error: multerErr.message || 'File upload error' });
    }

    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No file provided' });
      }

      const check = isAllowedFile(req.file);
      if (!check.ok) {
        return res.status(400).json({ error: check.reason });
      }

      const tenant = await Tenant.findById(req.user.tenantId);
      if (!tenant) {
        return res.status(404).json({ error: 'Tenant not found' });
      }

      const contentHash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');

      // Bonus: Content-hash deduplication within tenant
      const duplicateMatch = await FileModel.findOne({
        tenantId: tenant._id,
        'versions.contentHash': contentHash,
      }).lean();

      let existingStoredVersion = null;
      if (duplicateMatch) {
        existingStoredVersion = duplicateMatch.versions.find((v) => v.contentHash === contentHash);
      }

      const additionalBytes = existingStoredVersion ? 0 : req.file.size;
      const remainingBytes = Math.max(0, SYSTEM_PARAMS.QUOTA_PER_TENANT_BYTES - tenant.usedBytes);

      if (tenant.usedBytes + additionalBytes > SYSTEM_PARAMS.QUOTA_PER_TENANT_BYTES) {
        return res.status(413).json({
          error: `Quota exceeded: "${req.file.originalname}" is ${formatBytes(req.file.size)}, but only ${formatBytes(remainingBytes)} of ${SYSTEM_PARAMS.QUOTA_PER_TENANT_MB} MB remains (used: ${formatBytes(tenant.usedBytes)}).`,
          quotaBytes: SYSTEM_PARAMS.QUOTA_PER_TENANT_BYTES,
          usedBytes: tenant.usedBytes,
          remainingBytes,
          fileSizeBytes: req.file.size,
        });
      }

      let storageKey;
      let storageUrl;
      const deduplicated = Boolean(existingStoredVersion);

      if (deduplicated) {
        storageKey = existingStoredVersion.storageKey;
        storageUrl = existingStoredVersion.storageUrl;
      } else {
        const uploaded = await uploadObject({
          buffer: req.file.buffer,
          tenantId: tenant._id.toString(),
          fileName: req.file.originalname,
          extension: check.ext,
          mimeType: req.file.mimetype,
          contentHash,
        });
        storageKey = uploaded.storageKey;
        storageUrl = uploaded.storageUrl;
      }

      let fileDoc = await FileModel.findOne({
        tenantId: tenant._id,
        name: req.file.originalname,
      });

      const prunedKeys = [];

      if (fileDoc) {
        const nextVersion = fileDoc.currentVersionNumber + 1;
        fileDoc.versions.push({
          versionNumber: nextVersion,
          sizeBytes: req.file.size,
          contentHash,
          storageKey,
          storageUrl,
          uploadedBy: req.user.id,
          uploadedByName: req.user.name,
        });
        fileDoc.currentVersionNumber = nextVersion;

        while (fileDoc.versions.length > SYSTEM_PARAMS.VERSIONS_KEPT) {
          const removed = fileDoc.versions.shift();
          if (removed?.storageKey) {
            prunedKeys.push(removed.storageKey);
          }
        }
        await fileDoc.save();
      } else {
        fileDoc = await FileModel.create({
          tenantId: tenant._id,
          name: req.file.originalname,
          extension: check.ext,
          mimeType: req.file.mimetype,
          currentVersionNumber: 1,
          versions: [
            {
              versionNumber: 1,
              sizeBytes: req.file.size,
              contentHash,
              storageKey,
              storageUrl,
              uploadedBy: req.user.id,
              uploadedByName: req.user.name,
            },
          ],
        });
      }

      for (const key of prunedKeys) {
        const stillUsed = await isStorageKeyReferenced(tenant._id, key);
        if (!stillUsed) {
          await deleteObject(key).catch(() => {});
        }
      }

      const usedBytesAfter = await recomputeTenantUsedBytes(tenant._id);

      await logActivity({
        tenantId: tenant._id,
        userId: req.user.id,
        userName: req.user.name,
        action: 'UPLOAD',
        fileName: fileDoc.name,
        details: `Uploaded v${fileDoc.currentVersionNumber} (${formatBytes(req.file.size)})${deduplicated ? ' [deduplicated]' : ''}`,
        usedBytesAfter,
      });

      return res.status(201).json({
        file: fileDoc,
        deduplicated,
        usedBytes: usedBytesAfter,
        remainingBytes: Math.max(0, SYSTEM_PARAMS.QUOTA_PER_TENANT_BYTES - usedBytesAfter),
      });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Upload failed' });
    }
  });
});

router.get('/:id/download', requireAuth, async (req, res) => {
  try {
    const fileDoc = await FileModel.findOne({ _id: req.params.id, tenantId: req.user.tenantId });
    if (!fileDoc) {
      return res.status(404).json({ error: 'File not found in your tenant' });
    }

    const targetVersionNum = req.query.version
      ? Number(req.query.version)
      : fileDoc.currentVersionNumber;
    const version = fileDoc.versions.find((v) => v.versionNumber === targetVersionNum);
    if (!version) {
      return res.status(404).json({ error: `Version ${targetVersionNum} not found` });
    }

    const upstream = await fetchObjectStream({
      storageKey: version.storageKey,
      storageUrl: version.storageUrl,
    });
    const arrayBuf = await upstream.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);

    const isPreview = req.query.preview === '1';
    if (!isPreview) {
      const tenant = await Tenant.findById(req.user.tenantId).select('usedBytes').lean();
      await logActivity({
        tenantId: req.user.tenantId,
        userId: req.user.id,
        userName: req.user.name,
        action: 'DOWNLOAD',
        fileName: fileDoc.name,
        details: `Downloaded v${version.versionNumber}`,
        usedBytesAfter: tenant?.usedBytes ?? 0,
      });
    }

    res.setHeader('Content-Type', fileDoc.mimeType);
    res.setHeader(
      'Content-Disposition',
      `${isPreview ? 'inline' : 'attachment'}; filename="${encodeURIComponent(fileDoc.name)}"`
    );
    return res.send(buffer);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Download failed' });
  }
});

router.post('/:id/restore', requireAuth, async (req, res) => {
  try {
    const { versionNumber } = req.body;
    const fileDoc = await FileModel.findOne({ _id: req.params.id, tenantId: req.user.tenantId });
    if (!fileDoc) {
      return res.status(404).json({ error: 'File not found in your tenant' });
    }

    const target = fileDoc.versions.find((v) => v.versionNumber === Number(versionNumber));
    if (!target) {
      return res.status(404).json({ error: `Version ${versionNumber} not found` });
    }

    const nextVersion = fileDoc.currentVersionNumber + 1;
    fileDoc.versions.push({
      versionNumber: nextVersion,
      sizeBytes: target.sizeBytes,
      contentHash: target.contentHash,
      storageKey: target.storageKey,
      storageUrl: target.storageUrl,
      uploadedBy: req.user.id,
      uploadedByName: req.user.name,
    });
    fileDoc.currentVersionNumber = nextVersion;

    const prunedKeys = [];
    while (fileDoc.versions.length > SYSTEM_PARAMS.VERSIONS_KEPT) {
      const removed = fileDoc.versions.shift();
      if (removed?.storageKey) prunedKeys.push(removed.storageKey);
    }

    await fileDoc.save();

    for (const key of prunedKeys) {
      const stillUsed = await isStorageKeyReferenced(req.user.tenantId, key);
      if (!stillUsed) {
        await deleteObject(key).catch(() => {});
      }
    }

    const usedBytesAfter = await recomputeTenantUsedBytes(req.user.tenantId);

    await logActivity({
      tenantId: req.user.tenantId,
      userId: req.user.id,
      userName: req.user.name,
      action: 'RESTORE',
      fileName: fileDoc.name,
      details: `Restored v${target.versionNumber} as v${nextVersion}`,
      usedBytesAfter,
    });

    return res.json({ file: fileDoc, usedBytes: usedBytesAfter });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Restore failed' });
  }
});

router.post('/:id/share', requireAuth, async (req, res) => {
  try {
    const fileDoc = await FileModel.findOne({ _id: req.params.id, tenantId: req.user.tenantId });
    if (!fileDoc) {
      return res.status(404).json({ error: 'File not found in your tenant' });
    }

    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + SYSTEM_PARAMS.SHARE_LINK_EXPIRY_MS);

    await ShareLink.create({
      token,
      tenantId: req.user.tenantId,
      fileId: fileDoc._id,
      versionNumber: fileDoc.currentVersionNumber,
      createdBy: req.user.id,
      expiresAt,
    });

    const tenant = await Tenant.findById(req.user.tenantId).select('usedBytes').lean();
    await logActivity({
      tenantId: req.user.tenantId,
      userId: req.user.id,
      userName: req.user.name,
      action: 'SHARE',
      fileName: fileDoc.name,
      details: `Created ${SYSTEM_PARAMS.SHARE_LINK_EXPIRY_MINUTES}-min share link (v${fileDoc.currentVersionNumber})`,
      usedBytesAfter: tenant?.usedBytes ?? 0,
    });

    const baseUrl = `${req.protocol}://${req.get('host')}`;
    return res.status(201).json({
      token,
      sharePath: `/s/${token}`,
      shareUrl: `${baseUrl}/s/${token}`,
      expiresAt,
      expiresInMinutes: SYSTEM_PARAMS.SHARE_LINK_EXPIRY_MINUTES,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to create share link' });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const fileDoc = await FileModel.findOne({ _id: req.params.id, tenantId: req.user.tenantId });
    if (!fileDoc) {
      return res.status(404).json({ error: 'File not found in your tenant' });
    }

    const keysToCheck = fileDoc.versions.map((v) => v.storageKey);
    const fileName = fileDoc.name;

    await ShareLink.deleteMany({ fileId: fileDoc._id });
    await FileModel.deleteOne({ _id: fileDoc._id });

    for (const key of keysToCheck) {
      const stillUsed = await isStorageKeyReferenced(req.user.tenantId, key);
      if (!stillUsed) {
        await deleteObject(key).catch(() => {});
      }
    }

    const usedBytesAfter = await recomputeTenantUsedBytes(req.user.tenantId);

    await logActivity({
      tenantId: req.user.tenantId,
      userId: req.user.id,
      userName: req.user.name,
      action: 'DELETE',
      fileName,
      details: 'Deleted file and freed storage quota',
      usedBytesAfter,
    });

    return res.json({
      deleted: true,
      usedBytes: usedBytesAfter,
      remainingBytes: Math.max(0, SYSTEM_PARAMS.QUOTA_PER_TENANT_BYTES - usedBytesAfter),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Delete failed' });
  }
});

export default router;
