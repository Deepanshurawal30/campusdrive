const express = require('express');
const config = require('../config');
const db = require('../db');
const { requireAuth, requireSameTenantParam } = require('../middleware/auth');

const router = express.Router();

// GET /api/tenants/:id/usage - Used and remaining space for caller's tenant
router.get('/:id/usage', requireAuth, requireSameTenantParam('id'), async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    const usedBytes = await db.getTenantUsedBytes(tenantId);
    const quotaBytes = config.quotaPerTenantBytes;
    const remainingBytes = Math.max(0, quotaBytes - usedBytes);

    const countsRes = await db.query(
      `SELECT
         (SELECT COUNT(*)::INT FROM files WHERE tenant_id = $1) AS file_count,
         (SELECT COUNT(*)::INT FROM file_versions WHERE tenant_id = $1) AS version_count,
         (SELECT COALESCE(SUM(size_bytes), 0)::BIGINT FROM file_versions WHERE tenant_id = $1) AS logical_bytes`,
      [tenantId]
    );
    const logicalBytes = Number(countsRes.rows[0].logical_bytes);
    const savedByDedupBytes = Math.max(0, logicalBytes - usedBytes);

    return res.json({
      tenantId,
      quotaBytes,
      quotaMb: config.quotaPerTenantMb,
      usedBytes,
      usedMb: Number((usedBytes / (1024 * 1024)).toFixed(2)),
      remainingBytes,
      remainingMb: Number((remainingBytes / (1024 * 1024)).toFixed(2)),
      percentUsed: Number(((usedBytes / quotaBytes) * 100).toFixed(1)),
      fileCount: countsRes.rows[0].file_count,
      versionCount: countsRes.rows[0].version_count,
      logicalBytes,
      savedByDedupBytes,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/tenants/:id/activity - Tenant activity log
router.get('/:id/activity', requireAuth, requireSameTenantParam('id'), async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT id, user_email, action, file_name, details, created_at
       FROM activity_logs
       WHERE tenant_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      [req.user.tenantId]
    );
    return res.json({ logs: rows });
  } catch (err) {
    return next(err);
  }
});

// GET /api/tenants/:id/usage-history - Time-series snapshots for usage chart bonus
router.get('/:id/usage-history', requireAuth, requireSameTenantParam('id'), async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT used_bytes, recorded_at
       FROM usage_snapshots
       WHERE tenant_id = $1
       ORDER BY recorded_at ASC
       LIMIT 50`,
      [req.user.tenantId]
    );
    return res.json({
      quotaBytes: config.quotaPerTenantBytes,
      snapshots: rows.map((r) => ({
        usedBytes: Number(r.used_bytes),
        usedMb: Number((Number(r.used_bytes) / (1024 * 1024)).toFixed(2)),
        recordedAt: r.recorded_at,
      })),
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
