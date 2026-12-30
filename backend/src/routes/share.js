import { Router } from 'express';
import { ShareLink } from '../models/ShareLink.js';
import { FileModel } from '../models/File.js';
import { fetchObjectStream } from '../services/storage.js';

const router = Router();

router.get('/:token', async (req, res) => {
  try {
    const link = await ShareLink.findOne({ token: req.params.token }).lean();
    if (!link) {
      return res.status(404).json({ error: 'Share link not found' });
    }

    if (new Date() > new Date(link.expiresAt)) {
      return res.status(410).json({
        error: 'This share link has expired. Ask the file owner for a new link.',
        expiredAt: link.expiresAt,
      });
    }

    const fileDoc = await FileModel.findOne({ _id: link.fileId, tenantId: link.tenantId }).lean();
    if (!fileDoc) {
      return res.status(404).json({ error: 'Shared file no longer exists' });
    }

    const version =
      fileDoc.versions.find((v) => v.versionNumber === link.versionNumber) ||
      fileDoc.versions[fileDoc.versions.length - 1];

    if (!version) {
      return res.status(404).json({ error: 'File version not found' });
    }

    const upstream = await fetchObjectStream({
      storageKey: version.storageKey,
      storageUrl: version.storageUrl,
    });
    const arrayBuf = await upstream.arrayBuffer();

    res.setHeader('Content-Type', fileDoc.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(fileDoc.name)}"`
    );
    return res.send(Buffer.from(arrayBuf));
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to serve shared file' });
  }
});

export default router;
