import { Router } from 'express';
import { Tenant } from '../models/Tenant.js';
import { FileModel } from '../models/File.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { User } from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { SYSTEM_PARAMS } from '../config/systemParams.js';

const router = Router();

function assertTenantAccess(req, res) {
  if (req.user.tenantId !== req.params.id) {
    res.status(403).json({ error: 'Forbidden: cross-tenant access is denied' });
    return false;
  }
  return true;
}

router.get('/:id/usage', requireAuth, async (req, res) => {
  try {
    if (!assertTenantAccess(req, res)) return;

    const tenant = await Tenant.findById(req.params.id).lean();
    if (!tenant) {
      return res.status(404).json({ error: 'Tenant not found' });
    }

    const files = await FileModel.find({ tenantId: tenant._id }).select('versions').lean();
    let logicalTotalBytes = 0;
    let totalVersions = 0;
    for (const f of files) {
      for (const v of f.versions) {
        logicalTotalBytes += v.sizeBytes;
        totalVersions += 1;
      }
    }

    const quotaBytes = SYSTEM_PARAMS.QUOTA_PER_TENANT_BYTES;
    const usedBytes = tenant.usedBytes;
    const remainingBytes = Math.max(0, quotaBytes - usedBytes);
    const deduplicatedSavedBytes = Math.max(0, logicalTotalBytes - usedBytes);

    const recentUsageEvents = await ActivityLog.find({ tenantId: tenant._id })
      .sort({ createdAt: 1 })
      .limit(30)
      .select('action usedBytesAfter createdAt fileName')
      .lean();

    return res.json({
      tenantId: tenant._id.toString(),
      name: tenant.name,
      inviteCode: tenant.inviteCode,
      quotaBytes,
      usedBytes,
      remainingBytes,
      quotaMB: Number((quotaBytes / (1024 * 1024)).toFixed(2)),
      usedMB: Number((usedBytes / (1024 * 1024)).toFixed(2)),
      remainingMB: Number((remainingBytes / (1024 * 1024)).toFixed(2)),
      percentUsed: Number(((usedBytes / quotaBytes) * 100).toFixed(1)),
      fileCount: files.length,
      totalVersions,
      deduplicatedSavedBytes,
      usageHistory: recentUsageEvents.map((e) => ({
        time: e.createdAt,
        usedBytes: e.usedBytesAfter,
        usedMB: Number((e.usedBytesAfter / (1024 * 1024)).toFixed(3)),
        action: e.action,
        fileName: e.fileName,
      })),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to load usage' });
  }
});

router.get('/:id/activity', requireAuth, async (req, res) => {
  try {
    if (!assertTenantAccess(req, res)) return;

    const logs = await ActivityLog.find({ tenantId: req.params.id })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return res.json({ logs });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to load activity log' });
  }
});

router.get('/:id/members', requireAuth, async (req, res) => {
  try {
    if (!assertTenantAccess(req, res)) return;

    const members = await User.find({ tenantId: req.params.id })
      .select('name email role createdAt')
      .sort({ createdAt: 1 })
      .lean();

    return res.json({ members });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to load members' });
  }
});

export default router;
